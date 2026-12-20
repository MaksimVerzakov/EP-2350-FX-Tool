import assert from 'node:assert';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { bundleTs } from '../scripts/bundle-ts.mjs';
import { createSqliteD1 } from '../scripts/sqlite-d1.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const createMigratedD1 = () => createSqliteD1();

console.log('=== RUNNING EP-2350 AUTH CORE & EMAIL ADAPTER TEST SUITE ===\n');

const cacheDir = path.join(ROOT_DIR, 'node_modules/.cache/ep2350-auth-test');
const [
  { outFile: authOut },
  { outFile: emailOut },
  { outFile: turnstileOut },
  { outFile: authClientOut },
  { outFile: usernamesOut }
] = await Promise.all([
  bundleTs({ rootDir: ROOT_DIR, entry: 'src/library/auth.ts', outFile: path.join(cacheDir, 'auth.mjs'), platform: 'node' }),
  bundleTs({ rootDir: ROOT_DIR, entry: 'src/library/email.ts', outFile: path.join(cacheDir, 'email.mjs'), platform: 'node' }),
  bundleTs({
    rootDir: ROOT_DIR,
    entry: 'src/library/turnstile.ts',
    outFile: path.join(cacheDir, 'turnstile.mjs'),
    platform: 'node'
  }),
  bundleTs({
    rootDir: ROOT_DIR,
    entry: 'src/utils/authClient.ts',
    outFile: path.join(cacheDir, 'authClient.mjs'),
    platform: 'node'
  }),
  bundleTs({
    rootDir: ROOT_DIR,
    entry: 'src/library/usernames.ts',
    outFile: path.join(cacheDir, 'usernames.mjs'),
    platform: 'node'
  })
]);

const auth = await import(`${pathToFileURL(authOut).href}?t=${Date.now()}`);
const emailMod = await import(`${pathToFileURL(emailOut).href}?t=${Date.now()}`);
const turnstileMod = await import(`${pathToFileURL(turnstileOut).href}?t=${Date.now()}`);
const authClient = await import(`${pathToFileURL(authClientOut).href}?t=${Date.now()}`);
const usernames = await import(`${pathToFileURL(usernamesOut).href}?t=${Date.now()}`);

// 1. Secret resolution, email & OTP normalization, constant-time compare
{
  assert.strictEqual(auth.resolveAuthSecret({}), null, 'Must fail closed when AUTH_SECRET is missing');
  assert.strictEqual(auth.resolveAuthSecret({ AUTH_SECRET: '  super-secret  ' }), 'super-secret');
  assert.ok(auth.resolveAuthSecret({ ALLOW_DEV_AUTH: 'true' }), 'Dev fallback allowed only with ALLOW_DEV_AUTH=true');

  assert.strictEqual(auth.normalizeEmail('  User@Example.COM '), 'user@example.com');
  assert.strictEqual(auth.normalizeEmail('bad\r\n@example.com'), null);
  assert.strictEqual(auth.normalizeEmail('not-an-email'), null);
  assert.strictEqual(auth.normalizeEmail('a@b'), null);
  assert.strictEqual(auth.normalizeEmail(`${'a'.repeat(65)}@example.com`), null);

  assert.strictEqual(auth.normalizeOtpCode('123456'), '123456');
  assert.strictEqual(auth.normalizeOtpCode(' 123 456 '), '123456');
  assert.strictEqual(auth.normalizeOtpCode('123-456'), '123456');
  assert.strictEqual(auth.normalizeOtpCode('12345'), null);
  assert.strictEqual(auth.normalizeOtpCode('12345a'), null);

  for (let i = 0; i < 50; i++) {
    const code = auth.generateOtpCode();
    assert.match(code, /^\d{6}$/, 'Generated OTP must always be 6 digits');
  }

  // Reddit-style auto-generated usernames (Adjective-Noun-####)
  const generatedNames = new Set();
  for (let i = 0; i < 50; i++) {
    const handle = usernames.generateRedditUsername();
    assert.match(handle, usernames.REDDIT_USERNAME_PATTERN, `Handle must match Adjective-Noun-####: ${handle}`);
    assert.ok(handle.length <= 40, `Handle must stay compact: ${handle}`);
    generatedNames.add(handle);
  }
  assert.ok(generatedNames.size >= 45, 'Generated Reddit-style usernames must have high entropy');

  assert.strictEqual(auth.timingSafeEqualStrings('abcdef', 'abcdef'), true);
  assert.strictEqual(auth.timingSafeEqualStrings('abcdef', 'abcdeg'), false);
  assert.strictEqual(auth.timingSafeEqualStrings('abc', 'abcd'), false);
  console.log('✓ 1. Secret resolution, normalization, OTP generation & constant-time compare verified');
}

// 2. Cookie & same-origin helpers
{
  const secureCookie = auth.buildSessionCookie('tok_1234567890abcdef', { secure: true, maxAgeSeconds: 3600 });
  assert.ok(secureCookie.includes('ep2350_session=tok_1234567890abcdef'));
  assert.ok(secureCookie.includes('HttpOnly'));
  assert.ok(secureCookie.includes('SameSite=Lax'));
  assert.ok(secureCookie.includes('Path=/api'));
  assert.ok(secureCookie.includes('Max-Age=3600'));
  assert.ok(secureCookie.includes('Secure'));

  const devCookie = auth.buildSessionCookie('tok_1234567890abcdef', { secure: false });
  assert.ok(!devCookie.includes('Secure'), 'Local HTTP cookie must omit Secure');

  const cleared = auth.buildClearSessionCookie({ secure: true });
  assert.ok(cleared.includes('Max-Age=0'));
  assert.ok(cleared.includes('Secure'));

  const reqWithCookie = new Request('https://ep2350.fans/api/auth/me', {
    headers: { Cookie: 'foo=bar; ep2350_session=tok_1234567890abcdef; baz=1' }
  });
  assert.strictEqual(auth.extractSessionToken(reqWithCookie), 'tok_1234567890abcdef');
  assert.strictEqual(auth.isSecureRequest(reqWithCookie), true);
  assert.strictEqual(auth.isSecureRequest(new Request('http://localhost:3001/api/auth/me')), false);

  assert.strictEqual(
    auth.isAllowedSameOrigin(new Request('https://ep2350.fans/api/presets', { headers: { Origin: 'https://ep2350.fans' } })),
    true
  );
  assert.strictEqual(
    auth.isAllowedSameOrigin(new Request('https://ep2350.fans/api/presets', { headers: { Origin: 'https://evil.example' } })),
    false
  );
  assert.strictEqual(
    auth.isAllowedSameOrigin(new Request('https://ep2350.fans/api/presets', { headers: { 'Sec-Fetch-Site': 'cross-site' } })),
    false,
    'Sec-Fetch-Site: cross-site must be rejected even without Origin header'
  );
  assert.strictEqual(
    auth.isAllowedSameOrigin(new Request('https://ep2350.fans/api/presets', { headers: { 'Sec-Fetch-Site': 'same-origin' } })),
    true
  );
  assert.strictEqual(auth.isAllowedSameOrigin(new Request('https://ep2350.fans/api/presets')), true);
  console.log('✓ 2. Session cookies & same-origin CSRF checks verified');
}

// 3. OTP lifecycle, attempt lockout, single-use replay protection, user upsert & sessions
{
  const { db, sqlite } = createMigratedD1();
  const secret = 'test-auth-secret-32-bytes-minimum';
  const ipHash = await auth.hashIpAddress(secret, '203.0.113.42');
  const t0 = 1_700_000_000_000;

  // Issue challenge #1 and confirm code is hashed, not stored plaintext
  const otp1 = await auth.issueOtpChallenge(db, secret, 'alice@example.com', ipHash, t0);
  const storedOtp1 = sqlite.prepare('SELECT * FROM auth_otps WHERE id = ?').get(otp1.otpId);
  assert.ok(storedOtp1, 'OTP row must be persisted');
  assert.notStrictEqual(storedOtp1.code_hash, otp1.code, 'Plaintext OTP must never be stored');

  // Issuing challenge #2 invalidates challenge #1
  const otp2 = await auth.issueOtpChallenge(db, secret, 'alice@example.com', ipHash, t0 + 70_000);
  const oldRowAfterReissue = sqlite.prepare('SELECT consumed_at FROM auth_otps WHERE id = ?').get(otp1.otpId);
  assert.ok(oldRowAfterReissue.consumed_at !== null, 'Previous OTP must be invalidated when a new one is issued');

  // Wrong code increments attempts; 5 wrong guesses lock out the OTP even if real code follows
  const wrongCode = otp2.code === '000000' ? '999999' : '000000';
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await auth.verifyOtpChallenge(db, secret, 'alice@example.com', wrongCode, t0 + 75_000);
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.reason, 'invalid_or_expired');
  }
  const fifth = await auth.verifyOtpChallenge(db, secret, 'alice@example.com', wrongCode, t0 + 76_000);
  assert.strictEqual(fifth.ok, false);
  assert.strictEqual(fifth.reason, 'too_many_attempts');

  const afterLockout = await auth.verifyOtpChallenge(db, secret, 'alice@example.com', otp2.code, t0 + 77_000);
  assert.strictEqual(afterLockout.ok, false, 'Real code must fail after 5 wrong attempts');

  // 4 wrong attempts followed by the valid code on the 5th attempt must still succeed
  const otpFifth = await auth.issueOtpChallenge(db, secret, 'fifth@example.com', ipHash, t0 + 80_000);
  const wrongFifth = otpFifth.code === '111111' ? '222222' : '111111';
  for (let attempt = 1; attempt <= 4; attempt++) {
    const r = await auth.verifyOtpChallenge(db, secret, 'fifth@example.com', wrongFifth, t0 + 81_000);
    assert.strictEqual(r.ok, false);
  }
  const fifthOk = await auth.verifyOtpChallenge(db, secret, 'fifth@example.com', otpFifth.code, t0 + 82_000);
  assert.strictEqual(fifthOk.ok, true, '5th attempt with the correct code must still succeed');
  await auth.revokeSession(db, secret, fifthOk.sessionToken);

  // Expired OTP is rejected
  const otpExpired = await auth.issueOtpChallenge(db, secret, 'bob@example.com', ipHash, t0);
  const expiredRes = await auth.verifyOtpChallenge(db, secret, 'bob@example.com', otpExpired.code, t0 + auth.OTP_TTL_MS + 1);
  assert.strictEqual(expiredRes.ok, false);
  assert.strictEqual(expiredRes.reason, 'invalid_or_expired');

  // Valid OTP verifies once, creates user with Reddit-style displayName + hashed session, and blocks replay
  const otp3 = await auth.issueOtpChallenge(db, secret, 'alice@example.com', ipHash, t0 + 140_000);
  const spaced = `${otp3.code.slice(0, 3)} ${otp3.code.slice(3)}`;
  const verified = await auth.verifyOtpChallenge(db, secret, 'ALICE@example.com', spaced, t0 + 145_000);
  assert.strictEqual(verified.ok, true);
  assert.ok(verified.user.id.startsWith('usr_'));
  assert.strictEqual(verified.user.email, 'alice@example.com');
  assert.match(
    verified.user.displayName,
    usernames.REDDIT_USERNAME_PATTERN,
    'New user must receive a Reddit-style auto-generated displayName'
  );
  assert.ok(verified.sessionToken.length >= 32);

  const sessionRow = sqlite.prepare('SELECT token_hash, user_id FROM sessions WHERE user_id = ?').get(verified.user.id);
  assert.ok(sessionRow, 'Session row must exist');
  assert.notStrictEqual(sessionRow.token_hash, verified.sessionToken, 'Plaintext session token must never be stored');

  const replay = await auth.verifyOtpChallenge(db, secret, 'alice@example.com', otp3.code, t0 + 146_000);
  assert.strictEqual(replay.ok, false, 'Replaying a consumed OTP must fail');

  // Second login reuses same user ID and keeps the assigned displayName
  const otp4 = await auth.issueOtpChallenge(db, secret, 'alice@example.com', ipHash, t0 + 210_000);
  const verified2 = await auth.verifyOtpChallenge(db, secret, 'alice@example.com', otp4.code, t0 + 215_000);
  assert.strictEqual(verified2.ok, true);
  assert.strictEqual(verified2.user.id, verified.user.id, 'Returning email must keep the same user id');
  assert.strictEqual(verified2.user.displayName, verified.user.displayName, 'Returning email must keep its generated displayName');

  // Legacy user with empty display_name is lazily backfilled on session lookup
  sqlite.prepare("UPDATE users SET display_name = '' WHERE id = ?").run(verified.user.id);
  const backfilledUser = await auth.getSessionUser(db, secret, verified.sessionToken, t0 + 148_000);
  assert.ok(backfilledUser);
  assert.match(
    backfilledUser.displayName,
    usernames.REDDIT_USERNAME_PATTERN,
    'Empty legacy display_name must be lazily backfilled with a Reddit-style handle'
  );
  const dbDisplayName = sqlite.prepare('SELECT display_name FROM users WHERE id = ?').get(verified.user.id).display_name;
  assert.strictEqual(dbDisplayName, backfilledUser.displayName, 'Backfilled displayName must persist in users table');
  verified.user.displayName = backfilledUser.displayName;

  // Session lookup, throttled last_seen_at update, expiry & revocation
  const activeUser = await auth.getSessionUser(db, secret, verified.sessionToken, t0 + 150_000);
  assert.deepStrictEqual(activeUser, verified.user);

  const touchedUser = await auth.getSessionUser(db, secret, verified.sessionToken, t0 + 150_000 + 2 * 60 * 60 * 1000);
  assert.deepStrictEqual(touchedUser, verified.user);
  const touchedRow = sqlite.prepare('SELECT last_seen_at FROM sessions WHERE token_hash = ?').get(sessionRow.token_hash);
  assert.strictEqual(touchedRow.last_seen_at, t0 + 150_000 + 2 * 60 * 60 * 1000);

  await auth.revokeSession(db, secret, verified.sessionToken);
  assert.strictEqual(await auth.getSessionUser(db, secret, verified.sessionToken, t0 + 150_000), null);

  // Expired second session is rejected and cleaned up
  const expiredSession = await auth.getSessionUser(db, secret, verified2.sessionToken, verified2.expiresAt + 1);
  assert.strictEqual(expiredSession, null);
  assert.strictEqual(sqlite.prepare('SELECT COUNT(*) AS c FROM sessions').get().c, 0);

  sqlite.close();
  console.log('✓ 3. OTP lifecycle, attempt lockout, single-use replay & session lifecycle verified');
}

// 4. Rate limits (cooldown, email hourly, IP hourly) & pruning preserves rate window
{
  const { db, sqlite } = createMigratedD1();
  const secret = 'test-auth-secret-rate-limits';
  const ipHash = await auth.hashIpAddress(secret, '198.51.100.7');
  const t0 = 1_700_100_000_000;

  // First request allowed
  assert.strictEqual((await auth.checkOtpRateLimits(db, 'rate@example.com', ipHash, t0)).allowed, true);
  await auth.issueOtpChallenge(db, secret, 'rate@example.com', ipHash, t0);

  // 10 seconds later -> cooldown blocked
  const cool = await auth.checkOtpRateLimits(db, 'rate@example.com', ipHash, t0 + 10_000);
  assert.strictEqual(cool.allowed, false);
  assert.strictEqual(cool.reason, 'cooldown');
  assert.strictEqual(cool.retryAfterSeconds, 50);

  // Fill up to 5 requests in an hour for the same email (spaced 70s apart)
  for (let i = 1; i < auth.OTP_MAX_PER_EMAIL_HOUR; i++) {
    const ti = t0 + i * 70_000;
    assert.strictEqual((await auth.checkOtpRateLimits(db, 'rate@example.com', ipHash, ti)).allowed, true);
    await auth.issueOtpChallenge(db, secret, 'rate@example.com', ipHash, ti);
  }
  const sixthEmail = await auth.checkOtpRateLimits(db, 'rate@example.com', ipHash, t0 + 5 * 70_000);
  assert.strictEqual(sixthEmail.allowed, false);
  assert.strictEqual(sixthEmail.reason, 'email_hourly');

  // Fill up to 10 requests in an hour from the same IP across distinct emails
  for (let i = auth.OTP_MAX_PER_EMAIL_HOUR; i < auth.OTP_MAX_PER_IP_HOUR; i++) {
    const ti = t0 + i * 70_000;
    const addr = `other${i}@example.com`;
    assert.strictEqual((await auth.checkOtpRateLimits(db, addr, ipHash, ti)).allowed, true);
    await auth.issueOtpChallenge(db, secret, addr, ipHash, ti);
  }
  const eleventhIp = await auth.checkOtpRateLimits(db, 'fresh@example.com', ipHash, t0 + 11 * 70_000);
  assert.strictEqual(eleventhIp.allowed, false);
  assert.strictEqual(eleventhIp.reason, 'ip_hourly');

  // Pruning at t0 + 20m must NOT erase recent rows inside the 1-hour rate window
  await auth.pruneExpiredAuthRows(db, t0 + 20 * 60 * 1000);
  const stillBlocked = await auth.checkOtpRateLimits(db, 'fresh@example.com', ipHash, t0 + 20 * 60 * 1000);
  assert.strictEqual(stillBlocked.allowed, false, 'Pruning must not reset active 1-hour rate limits');

  // Pruning after >1 hour removes expired rows and restores rate limit allowance
  const afterWindow = t0 + 2 * 60 * 60 * 1000;
  await auth.pruneExpiredAuthRows(db, afterWindow);
  assert.strictEqual(sqlite.prepare('SELECT COUNT(*) AS c FROM auth_otps').get().c, 0);
  assert.strictEqual((await auth.checkOtpRateLimits(db, 'rate@example.com', ipHash, afterWindow)).allowed, true);

  sqlite.close();
  console.log('✓ 4. Cooldown, hourly email/IP rate limits & safe pruning verified');
}

// 5. Resend email adapter behavior (fail-closed, success, 429, 500, dev sink)
{
  const unconfigured = await emailMod.sendOtpEmail({
    to: 'user@example.com',
    code: '482910',
    env: {}
  });
  assert.strictEqual(unconfigured.ok, false);
  assert.strictEqual(unconfigured.unconfigured, true);

  let sentPayload = null;
  let sentAuthHeader = null;
  const sent = await emailMod.sendOtpEmail({
    to: 'user@example.com',
    code: '482910',
    env: { RESEND_API_KEY: 're_test_123', AUTH_EMAIL_FROM: 'EP-2350 <login@ep2350.fans>' },
    fetchImpl: async (url, init) => {
      assert.strictEqual(url, emailMod.RESEND_API_URL);
      sentAuthHeader = init.headers.Authorization;
      sentPayload = JSON.parse(init.body);
      return new Response(JSON.stringify({ id: 'em_001' }), { status: 200 });
    }
  });
  assert.strictEqual(sent.ok, true);
  assert.strictEqual(sent.id, 'em_001');
  assert.strictEqual(sentAuthHeader, 'Bearer re_test_123');
  assert.deepStrictEqual(sentPayload.to, ['user@example.com']);
  assert.ok(sentPayload.text.includes('482910'));
  assert.ok(sentPayload.html.includes('482 910'));

  const limited = await emailMod.sendOtpEmail({
    to: 'user@example.com',
    code: '482910',
    env: { RESEND_API_KEY: 're_test_123' },
    fetchImpl: async () => new Response('Too many requests', { status: 429 })
  });
  assert.strictEqual(limited.ok, false);
  assert.strictEqual(limited.rateLimited, true);

  const serverErr = await emailMod.sendOtpEmail({
    to: 'user@example.com',
    code: '482910',
    env: { RESEND_API_KEY: 're_secret_never_leak' },
    fetchImpl: async () => new Response('Internal error', { status: 500 })
  });
  assert.strictEqual(serverErr.ok, false);
  assert.ok(!serverErr.error.includes('re_secret_never_leak'));

  const captured = [];
  const viaSink = await emailMod.sendOtpEmail({
    to: 'dev@example.com',
    code: '112233',
    env: {},
    devEmailSink: (msg) => {
      captured.push(msg);
    }
  });
  assert.strictEqual(viaSink.ok, true);
  assert.strictEqual(captured.length, 1);
  assert.strictEqual(captured[0].code, '112233');

  console.log('✓ 5. Resend email adapter (fail-closed, delivery, 429/500 & dev sink) verified');
}

// 6. Cloudflare Turnstile Siteverify helper (fail-closed, allowUnverified, siteverify errors, network errors)
{
  const noSecretFail = await turnstileMod.verifyTurnstileToken({ secret: undefined, allowUnverified: false });
  assert.strictEqual(noSecretFail.ok, false, 'Missing secret must fail closed when allowUnverified=false');

  const noSecretSkip = await turnstileMod.verifyTurnstileToken({ secret: undefined, allowUnverified: true });
  assert.strictEqual(noSecretSkip.ok, true);
  assert.strictEqual(noSecretSkip.skipped, true);

  let fetchCalled = false;
  const blankTok = await turnstileMod.verifyTurnstileToken({
    secret: 'ts_sec',
    token: '   ',
    fetchImpl: async () => {
      fetchCalled = true;
      return new Response('{}');
    }
  });
  assert.strictEqual(blankTok.ok, false);
  assert.strictEqual(fetchCalled, false, 'Blank token must be rejected without calling siteverify');

  let capturedForm = '';
  const okRes = await turnstileMod.verifyTurnstileToken({
    secret: 'ts_sec',
    token: 'tok_abc',
    remoteIp: '203.0.113.5',
    fetchImpl: async (_url, init) => {
      capturedForm = String(init.body);
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }
  });
  assert.strictEqual(okRes.ok, true);
  assert.ok(capturedForm.includes('secret=ts_sec'));
  assert.ok(capturedForm.includes('response=tok_abc'));
  assert.ok(capturedForm.includes('remoteip=203.0.113.5'));

  const rejected = await turnstileMod.verifyTurnstileToken({
    secret: 'ts_sec',
    token: 'tok_bad',
    fetchImpl: async () =>
      new Response(JSON.stringify({ success: false, 'error-codes': ['timeout-or-duplicate'] }), { status: 200 })
  });
  assert.strictEqual(rejected.ok, false);
  assert.deepStrictEqual(rejected.errorCodes, ['timeout-or-duplicate']);

  const httpErr = await turnstileMod.verifyTurnstileToken({
    secret: 'ts_sec',
    token: 'tok_500',
    fetchImpl: async () => new Response('Server error', { status: 500 })
  });
  assert.strictEqual(httpErr.ok, false);
  assert.match(httpErr.error, /HTTP 500/);

  const netErr = await turnstileMod.verifyTurnstileToken({
    secret: 'ts_sec',
    token: 'tok_net',
    fetchImpl: async () => {
      throw new Error('ECONNRESET');
    }
  });
  assert.strictEqual(netErr.ok, false);
  assert.match(netErr.error, /ECONNRESET/);

  console.log('✓ 6. Turnstile Siteverify helper (fail-closed, error-codes, HTTP 500 & network error) verified');
}

// 7. Browser auth client helpers (isCrossOriginApi, fetchAuthMe, requestAuthCode, verifyAuthCode, logoutAuth)
{
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;
  try {
    globalThis.window = { location: { origin: 'https://maksimverzakov.github.io' } };
    assert.strictEqual(authClient.isCrossOriginApi(''), false);
    assert.strictEqual(authClient.isCrossOriginApi('https://maksimverzakov.github.io'), false);
    assert.strictEqual(authClient.isCrossOriginApi('https://ep2350.fans'), true);

    // fetchAuthMe: signed in, signed out, and HTTP 500 throw
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ authenticated: true, user: { id: 'usr_1', email: 'a@b.com', displayName: 'A' } }), {
        status: 200
      });
    assert.deepStrictEqual(await authClient.fetchAuthMe(''), { id: 'usr_1', email: 'a@b.com', displayName: 'A' });

    globalThis.fetch = async () => new Response(JSON.stringify({ authenticated: false, user: null }), { status: 200 });
    assert.strictEqual(await authClient.fetchAuthMe(''), null);

    globalThis.fetch = async () => new Response('down', { status: 500 });
    await assert.rejects(() => authClient.fetchAuthMe(''), /HTTP 500/);

    // requestAuthCode: 429 retryAfterSeconds, non-JSON 502 fallback, and network error
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: 'Slow down', retryAfterSeconds: 30 }), { status: 429 });
    assert.deepStrictEqual(await authClient.requestAuthCode('', { email: 'a@b.com' }), {
      ok: false,
      error: 'Slow down',
      retryAfterSeconds: 30
    });

    globalThis.fetch = async () => new Response('<html>502 Bad Gateway</html>', { status: 502 });
    const req502 = await authClient.requestAuthCode('', { email: 'a@b.com' });
    assert.strictEqual(req502.ok, false);
    assert.match(req502.error, /HTTP 502/);

    globalThis.fetch = async () => {
      throw new Error('offline');
    };
    const reqNet = await authClient.requestAuthCode('', { email: 'a@b.com' });
    assert.strictEqual(reqNet.ok, false);
    assert.match(reqNet.error, /Could not reach/);

    // verifyAuthCode: non-JSON 503 fallback & network error
    globalThis.fetch = async () => new Response('Service Unavailable', { status: 503 });
    const ver503 = await authClient.verifyAuthCode('', { email: 'a@b.com', code: '123456' });
    assert.strictEqual(ver503.ok, false);
    assert.match(ver503.error, /HTTP 503/);

    globalThis.fetch = async () => {
      throw new Error('offline');
    };
    const verNet = await authClient.verifyAuthCode('', { email: 'a@b.com', code: '123456' });
    assert.strictEqual(verNet.ok, false);
    assert.match(verNet.error, /Could not reach/);

    // logoutAuth never throws on network failure
    await authClient.logoutAuth('');
  } finally {
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
  }
  console.log('✓ 7. Browser authClient helpers (cross-origin check, error fallbacks & network resilience) verified');
}

console.log('\n✅ ALL AUTH CORE & EMAIL ADAPTER TESTS PASSED!');
