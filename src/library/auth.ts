import type { D1Database, LibraryWorkerEnv } from './d1Types';
import { generateRedditUsername } from './usernames';

/**
 * Passwordless email OTP & opaque session authentication core for the community pack library.
 * Uses only Web Crypto APIs so it runs identically in Cloudflare Workers and Node 22+.
 */

export const SESSION_COOKIE_NAME = 'ep2350_session';
export const OTP_LENGTH = 6;
export const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds between requests per email
export const OTP_RATE_WINDOW_MS = 60 * 60 * 1000; // 1 hour sliding window
export const OTP_MAX_PER_EMAIL_HOUR = 5;
export const OTP_MAX_PER_IP_HOUR = 10;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const SESSION_TOUCH_INTERVAL_MS = 60 * 60 * 1000; // Throttle last_seen_at writes to 1/hour

const DEV_FALLBACK_AUTH_SECRET = 'ep2350-local-dev-auth-secret-do-not-use-in-prod';
const MAX_EMAIL_LEN = 254;
const EMAIL_REGEX = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
}

export interface OtpRateLimitResult {
  allowed: boolean;
  reason?: 'cooldown' | 'email_hourly' | 'ip_hourly';
  retryAfterSeconds?: number;
}

export interface IssuedOtpChallenge {
  otpId: string;
  code: string;
  expiresAt: number;
}

export type VerifyOtpResult =
  | {
      ok: true;
      user: AuthUser;
      sessionToken: string;
      expiresAt: number;
    }
  | {
      ok: false;
      reason: 'invalid_format' | 'invalid_or_expired' | 'too_many_attempts';
      error: string;
    };

const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Resolves the server HMAC secret for auth hashing.
 * Fails closed (returns null) unless AUTH_SECRET is set or ALLOW_DEV_AUTH="true".
 */
export function resolveAuthSecret(env: LibraryWorkerEnv): string | null {
  const configured = typeof env.AUTH_SECRET === 'string' ? env.AUTH_SECRET.trim() : '';
  if (configured.length > 0) return configured;
  if (env.ALLOW_DEV_AUTH === 'true') return DEV_FALLBACK_AUTH_SECRET;
  return null;
}

/**
 * Normalizes and validates an email address.
 * Rejects control characters, whitespace, overly long inputs, and malformed addresses.
 */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > MAX_EMAIL_LEN) return null;
  if (/[\r\n\s]/.test(trimmed)) return null;
  if (!EMAIL_REGEX.test(trimmed)) return null;
  const [localPart] = trimmed.split('@');
  if (!localPart || localPart.length > 64) return null;
  return trimmed;
}

/**
 * Normalizes a user-entered 6-digit OTP code (allowing spaces or hyphens when pasted).
 */
export function normalizeOtpCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/[\s-]+/g, '').trim();
  if (!/^\d{6}$/.test(digits)) return null;
  return digits;
}

/**
 * Generates an unbiased cryptographically random 6-digit numeric OTP using rejection sampling.
 */
export function generateOtpCode(): string {
  const range = 1_000_000;
  const limit = Math.floor(0x1_0000_0000 / range) * range;
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) {
      return String(buf[0] % range).padStart(OTP_LENGTH, '0');
    }
  }
}

export function generateOpaqueToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export function generateUserId(): string {
  return `usr_${generateOpaqueToken(12)}`;
}

export function generateOtpId(): string {
  return `otp_${generateOpaqueToken(12)}`;
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return bytesToHex(new Uint8Array(sig));
}

export function hashOtpCode(secret: string, otpId: string, email: string, code: string): Promise<string> {
  return hmacSha256Hex(secret, `otp:${otpId}:${email}:${code}`);
}

export function hashSessionToken(secret: string, token: string): Promise<string> {
  return hmacSha256Hex(secret, `session:${token}`);
}

export function hashIpAddress(secret: string, ip: string): Promise<string> {
  return hmacSha256Hex(secret, `ip:${ip}`);
}

/**
 * Constant-time string comparison over UTF-8 bytes to prevent timing side channels.
 */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (!name) continue;
    cookies[name] = value;
  }
  return cookies;
}

export function extractSessionToken(request: Request): string | null {
  const cookies = parseCookies(request.headers.get('Cookie'));
  const raw = cookies[SESSION_COOKIE_NAME];
  if (!raw || raw.length < 16 || raw.length > 256) return null;
  return raw;
}

export function isSecureRequest(request: Request): boolean {
  try {
    const url = new URL(request.url);
    return url.protocol === 'https:';
  } catch {
    return true;
  }
}

export function buildSessionCookie(token: string, options: { secure: boolean; maxAgeSeconds?: number }): string {
  const maxAge = options.maxAgeSeconds ?? SESSION_TTL_SECONDS;
  const parts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api',
    `Max-Age=${maxAge}`
  ];
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookie(options: { secure: boolean }): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api',
    'Max-Age=0'
  ];
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

/**
 * CSRF guard for cookie-authenticated mutating endpoints.
 * Rejects Fetch Metadata `Sec-Fetch-Site: cross-site` and any mismatched `Origin` header.
 */
export function isAllowedSameOrigin(request: Request): boolean {
  const fetchSite = (request.headers.get('Sec-Fetch-Site') || '').trim().toLowerCase();
  if (fetchSite === 'cross-site') return false;

  const originHeader = request.headers.get('Origin');
  if (!originHeader) return true;
  try {
    return originHeader === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/**
 * Removes expired sessions and old OTP rows while retaining the last hour of OTP rows
 * so hourly rate-limit checks cannot be bypassed by pruning.
 */
export async function pruneExpiredAuthRows(db: D1Database, nowMs: number): Promise<void> {
  const otpCutoff = nowMs - OTP_RATE_WINDOW_MS;
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(nowMs),
    db.prepare('DELETE FROM auth_otps WHERE created_at < ? AND expires_at <= ?').bind(otpCutoff, nowMs)
  ]);
}

/**
 * Checks per-email cooldown (60s), per-email hourly cap (5/hr), and per-IP hourly cap (10/hr).
 */
export async function checkOtpRateLimits(
  db: D1Database,
  email: string,
  ipHash: string,
  nowMs: number
): Promise<OtpRateLimitResult> {
  const latest = await db
    .prepare('SELECT created_at FROM auth_otps WHERE email = ? ORDER BY created_at DESC LIMIT 1')
    .bind(email)
    .first<{ created_at: number }>();

  if (latest) {
    const elapsed = nowMs - Number(latest.created_at);
    if (elapsed < OTP_COOLDOWN_MS) {
      return {
        allowed: false,
        reason: 'cooldown',
        retryAfterSeconds: Math.max(1, Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000))
      };
    }
  }

  const windowStart = nowMs - OTP_RATE_WINDOW_MS;

  const emailCountRow = await db
    .prepare('SELECT COUNT(*) AS total FROM auth_otps WHERE email = ? AND created_at >= ?')
    .bind(email, windowStart)
    .first<{ total: number }>();

  if (Number(emailCountRow?.total ?? 0) >= OTP_MAX_PER_EMAIL_HOUR) {
    return {
      allowed: false,
      reason: 'email_hourly',
      retryAfterSeconds: 60
    };
  }

  const ipCountRow = await db
    .prepare('SELECT COUNT(*) AS total FROM auth_otps WHERE request_ip_hash = ? AND created_at >= ?')
    .bind(ipHash, windowStart)
    .first<{ total: number }>();

  if (Number(ipCountRow?.total ?? 0) >= OTP_MAX_PER_IP_HOUR) {
    return {
      allowed: false,
      reason: 'ip_hourly',
      retryAfterSeconds: 60
    };
  }

  return { allowed: true };
}

/**
 * Invalidates any active OTPs for the email and creates a fresh single-use OTP challenge.
 */
export async function issueOtpChallenge(
  db: D1Database,
  secret: string,
  email: string,
  ipHash: string,
  nowMs: number
): Promise<IssuedOtpChallenge> {
  const otpId = generateOtpId();
  const code = generateOtpCode();
  const codeHash = await hashOtpCode(secret, otpId, email, code);
  const expiresAt = nowMs + OTP_TTL_MS;

  await db.batch([
    db
      .prepare('UPDATE auth_otps SET consumed_at = ? WHERE email = ? AND consumed_at IS NULL')
      .bind(nowMs, email),
    db
      .prepare(
        `INSERT INTO auth_otps (id, email, code_hash, attempts, expires_at, consumed_at, created_at, request_ip_hash)
         VALUES (?, ?, ?, 0, ?, NULL, ?, ?)`
      )
      .bind(otpId, email, codeHash, expiresAt, nowMs, ipHash)
  ]);

  return { otpId, code, expiresAt };
}

interface OtpRow {
  id: string;
  email: string;
  code_hash: string;
  attempts: number;
  expires_at: number;
  consumed_at: number | null;
}

interface UserRow {
  id: string;
  email: string;
  display_name: string;
}

/**
 * Allocates a Reddit-style handle (`Adjective-Noun-####`), retrying a few times if already taken.
 */
async function allocateUniqueUsername(db: D1Database): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateRedditUsername();
    const existing = await db
      .prepare('SELECT 1 AS taken FROM users WHERE display_name = ? LIMIT 1')
      .bind(candidate)
      .first<{ taken: number }>();
    if (!existing) return candidate;
  }
  return generateRedditUsername();
}

/**
 * Ensures an existing user row has a non-empty auto-generated username (backfilling legacy rows).
 */
async function ensureUserDisplayName(db: D1Database, userId: string, currentName: string): Promise<string> {
  const trimmed = (currentName || '').trim();
  if (trimmed.length > 0) return trimmed;
  const generated = await allocateUniqueUsername(db);
  await db
    .prepare("UPDATE users SET display_name = ? WHERE id = ? AND TRIM(display_name) = ''")
    .bind(generated, userId)
    .run();
  const latest = await db
    .prepare('SELECT display_name FROM users WHERE id = ?')
    .bind(userId)
    .first<{ display_name: string }>();
  return (latest?.display_name || '').trim() || generated;
}

/**
 * Verifies the latest active OTP for an email, enforces max attempts,
 * upserts the user record, and mints a fresh 30-day session.
 */
export async function verifyOtpChallenge(
  db: D1Database,
  secret: string,
  rawEmail: string,
  rawCode: string,
  nowMs: number
): Promise<VerifyOtpResult> {
  const email = normalizeEmail(rawEmail);
  const code = normalizeOtpCode(rawCode);
  if (!email || !code) {
    return {
      ok: false,
      reason: 'invalid_format',
      error: 'Enter a valid email address and 6-digit code.'
    };
  }

  const row = await db
    .prepare(
      `SELECT id, email, code_hash, attempts, expires_at, consumed_at
       FROM auth_otps
       WHERE email = ? AND consumed_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`
    )
    .bind(email)
    .first<OtpRow>();

  if (!row || Number(row.expires_at) <= nowMs) {
    return {
      ok: false,
      reason: 'invalid_or_expired',
      error: 'Invalid or expired code. Request a new code and try again.'
    };
  }

  // Atomically claim one attempt slot before comparing hashes so concurrent bursts
  // can never execute more than OTP_MAX_ATTEMPTS checks against a single challenge.
  const claimResult = await db
    .prepare(
      `UPDATE auth_otps
       SET attempts = attempts + 1
       WHERE id = ? AND consumed_at IS NULL AND expires_at > ? AND attempts < ?`
    )
    .bind(row.id, nowMs, OTP_MAX_ATTEMPTS)
    .run();

  if ((claimResult.meta?.changes ?? 0) === 0) {
    const latest = await db
      .prepare('SELECT attempts, expires_at, consumed_at FROM auth_otps WHERE id = ?')
      .bind(row.id)
      .first<{ attempts: number; expires_at: number; consumed_at: number | null }>();
    if (latest && Number(latest.attempts) >= OTP_MAX_ATTEMPTS && Number(latest.expires_at) > nowMs) {
      await db
        .prepare('UPDATE auth_otps SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL')
        .bind(nowMs, row.id)
        .run();
      return {
        ok: false,
        reason: 'too_many_attempts',
        error: 'Too many failed attempts. Request a new code.'
      };
    }
    return {
      ok: false,
      reason: 'invalid_or_expired',
      error: 'Invalid or expired code. Request a new code and try again.'
    };
  }

  const expectedHash = await hashOtpCode(secret, row.id, email, code);
  const matches = timingSafeEqualStrings(expectedHash, row.code_hash);

  if (!matches) {
    const updatedAttempts = await db
      .prepare('SELECT attempts FROM auth_otps WHERE id = ?')
      .bind(row.id)
      .first<{ attempts: number }>();
    const exhausted = Number(updatedAttempts?.attempts ?? Number(row.attempts) + 1) >= OTP_MAX_ATTEMPTS;
    if (exhausted) {
      await db
        .prepare('UPDATE auth_otps SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL')
        .bind(nowMs, row.id)
        .run();
      return {
        ok: false,
        reason: 'too_many_attempts',
        error: 'Too many failed attempts. Request a new code.'
      };
    }

    return {
      ok: false,
      reason: 'invalid_or_expired',
      error: 'Invalid or expired code. Request a new code and try again.'
    };
  }

  // Atomically consume the OTP so concurrent verification requests cannot replay it.
  const consumeResult = await db
    .prepare('UPDATE auth_otps SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL')
    .bind(nowMs, row.id)
    .run();

  if ((consumeResult.meta?.changes ?? 0) === 0) {
    return {
      ok: false,
      reason: 'invalid_or_expired',
      error: 'Invalid or expired code. Request a new code and try again.'
    };
  }

  // Upsert user by email.
  let userRow = await db
    .prepare('SELECT id, email, display_name FROM users WHERE email = ?')
    .bind(email)
    .first<UserRow>();

  if (userRow) {
    await db
      .prepare('UPDATE users SET last_login_at = ? WHERE id = ?')
      .bind(nowMs, userRow.id)
      .run();
  } else {
    const userId = generateUserId();
    const generatedName = await allocateUniqueUsername(db);
    await db
      .prepare(
        `INSERT OR IGNORE INTO users (id, email, display_name, created_at, last_login_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .bind(userId, email, generatedName, nowMs, nowMs)
      .run();
    userRow = await db
      .prepare('SELECT id, email, display_name FROM users WHERE email = ?')
      .bind(email)
      .first<UserRow>();
  }

  if (!userRow) {
    throw new Error('Failed to load user after OTP verification.');
  }

  const displayName = await ensureUserDisplayName(db, userRow.id, userRow.display_name);

  const sessionToken = generateOpaqueToken(32);
  const tokenHash = await hashSessionToken(secret, sessionToken);
  const sessionExpiresAt = nowMs + SESSION_TTL_MS;

  await db
    .prepare(
      `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(tokenHash, userRow.id, nowMs, sessionExpiresAt, nowMs)
    .run();

  return {
    ok: true,
    user: {
      id: userRow.id,
      email: userRow.email,
      displayName
    },
    sessionToken,
    expiresAt: sessionExpiresAt
  };
}

interface SessionUserRow {
  user_id: string;
  email: string;
  display_name: string;
  expires_at: number;
  last_seen_at: number;
}

/**
 * Resolves the authenticated user for an opaque session token, or null if invalid/expired.
 */
export async function getSessionUser(
  db: D1Database,
  secret: string,
  sessionToken: string,
  nowMs: number
): Promise<AuthUser | null> {
  if (!sessionToken) return null;
  const tokenHash = await hashSessionToken(secret, sessionToken);
  const row = await db
    .prepare(
      `SELECT s.user_id, u.email, u.display_name, s.expires_at, s.last_seen_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .bind(tokenHash)
    .first<SessionUserRow>();

  if (!row) return null;

  if (Number(row.expires_at) <= nowMs) {
    await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }

  if (nowMs - Number(row.last_seen_at) >= SESSION_TOUCH_INTERVAL_MS) {
    await db
      .prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?')
      .bind(nowMs, tokenHash)
      .run();
  }

  const displayName = await ensureUserDisplayName(db, row.user_id, row.display_name);

  return {
    id: row.user_id,
    email: row.email,
    displayName
  };
}

/**
 * Deletes an active session row (used on logout).
 */
export async function revokeSession(db: D1Database, secret: string, sessionToken: string): Promise<void> {
  if (!sessionToken) return;
  const tokenHash = await hashSessionToken(secret, sessionToken);
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
}
