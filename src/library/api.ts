import type { D1Database, LibraryWorkerEnv } from './d1Types';
import {
  type AuthUser,
  OTP_COOLDOWN_MS,
  OTP_TTL_MINUTES,
  buildClearSessionCookie,
  buildSessionCookie,
  checkOtpRateLimits,
  extractSessionToken,
  getSessionUser,
  hashIpAddress,
  isAllowedSameOrigin,
  isSecureRequest,
  issueOtpChallenge,
  normalizeEmail,
  pruneExpiredAuthRows,
  resolveAuthSecret,
  revokeSession,
  verifyOtpChallenge
} from './auth';
import { type DevEmailSink, sendOtpEmail } from './email';
import {
  type LibraryEntryType,
  buildFxToolLink,
  generatePresetId,
  parseAndValidateSubmission,
  sha256Hex
} from './presetMetadata';
import { verifyTurnstileToken } from './turnstile';

const DEFAULT_FX_TOOL_URL = 'https://ep2350.fans';
const MAX_UPLOAD_BODY_BYTES = 64 * 1024; // 64 KB cap (a full 4-preset pack is ~3 KB)
const MAX_AUTH_BODY_BYTES = 8 * 1024; // 8 KB cap for auth payloads
const MAX_SUBMISSIONS_PER_USER_DAY = 10;
const SUBMISSION_RATE_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_TITLE_LEN = 80;
const MAX_DESCRIPTION_LEN = 500;
const MAX_OWNED_LIST = 100;
const VALID_EFFECTS = new Set([
  'DELAY',
  'DIST',
  'EQUALISER',
  'HARMONY',
  'LOWPASS',
  'HIGHPASS',
  'SAMPLE',
  'REVERB',
  'RING',
  'SSB',
  'BALANCE'
]);

interface PresetRow {
  id: string;
  type: LibraryEntryType;
  title: string;
  description: string;
  author_name: string;
  config_json: string;
  content_hash: string;
  effects_json: string;
  has_handle: number;
  has_shake: number;
  has_lfo: number;
  use_count: number;
  created_at: number;
}

export interface LibraryApiOptions {
  fetchImpl?: typeof fetch;
  now?: () => Date;
  log?: (entry: Record<string, unknown>) => void;
  devEmailSink?: DevEmailSink;
}

function corsHeaders(extra: Record<string, string> = {}): Headers {
  const headers = new Headers({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json; charset=utf-8',
    ...extra
  });
  return headers;
}

function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders(extraHeaders)
  });
}

function authJsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
  setCookie?: string
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  if (setCookie) {
    headers.append('Set-Cookie', setCookie);
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function extractClientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

function isAuthConfigured(env: LibraryWorkerEnv, options: LibraryApiOptions): boolean {
  const hasSecret = resolveAuthSecret(env) !== null;
  const hasEmail = Boolean(
    options.devEmailSink ||
    (typeof env.RESEND_API_KEY === 'string' && env.RESEND_API_KEY.trim().length > 0) ||
    env.ALLOW_DEV_AUTH === 'true'
  );
  return hasSecret && hasEmail;
}

async function resolveRequestUser(
  request: Request,
  env: LibraryWorkerEnv,
  db: D1Database,
  nowMs: number
): Promise<AuthUser | null> {
  const token = extractSessionToken(request);
  if (!token) return null;
  const secret = resolveAuthSecret(env);
  if (!secret) return null;
  return getSessionUser(db, secret, token, nowMs);
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function safeParseJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function formatPresetSummary(row: PresetRow, fxToolBaseUrl: string) {
  let configObject: Record<string, unknown> = {};
  try {
    configObject = JSON.parse(row.config_json) as Record<string, unknown>;
  } catch {
    configObject = {};
  }
  const links = buildFxToolLink(row.type, configObject, fxToolBaseUrl);
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    description: row.description,
    authorName: row.author_name,
    effects: safeParseJsonArray(row.effects_json),
    hasHandle: row.has_handle === 1,
    hasShake: row.has_shake === 1,
    hasLfo: row.has_lfo === 1,
    useCount: row.use_count,
    createdAt: row.created_at,
    shareHash: links.shareHash,
    fxToolUrl: links.fxToolUrl
  };
}

function formatPresetDetail(row: PresetRow, fxToolBaseUrl: string) {
  const summary = formatPresetSummary(row, fxToolBaseUrl);
  let config: Record<string, unknown> = {};
  try {
    config = JSON.parse(row.config_json) as Record<string, unknown>;
  } catch {
    config = {};
  }
  return {
    ...summary,
    config,
    configJson: row.config_json
  };
}

async function readBoundedJsonBody(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  const contentType = (request.headers.get('content-type') || '').trim().toLowerCase();
  if (!contentType.startsWith('application/json')) {
    return { ok: false, status: 415, error: 'Content-Type must be application/json.' };
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return { ok: false, status: 413, error: `Payload exceeds maximum size of ${maxBytes} bytes.` };
    }
  }

  const reader = request.body?.getReader();
  if (!reader) {
    return { ok: false, status: 400, error: 'Request body is required.' };
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel();
      return { ok: false, status: 413, error: `Payload exceeds maximum size of ${maxBytes} bytes.` };
    }
    chunks.push(value);
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const rawText = new TextDecoder().decode(combined);
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'Request body must be a JSON object.' };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: 'Request body is not valid JSON.' };
  }
}

async function handleListPresets(url: URL, db: D1Database, fxToolBaseUrl: string): Promise<Response> {
  const q = sanitizeText(url.searchParams.get('q'), 80);
  const typeParam = url.searchParams.get('type');
  const effectParam = (url.searchParams.get('effect') || '').trim().toUpperCase();
  const modParam = (url.searchParams.get('mod') || '').trim().toLowerCase();
  const sortParam = url.searchParams.get('sort') === 'newest' ? 'newest' : 'popular';

  const rawLimit = Number(url.searchParams.get('limit') ?? 24);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(50, Math.trunc(rawLimit))) : 24;
  const rawOffset = Number(url.searchParams.get('offset') ?? 0);
  const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.trunc(rawOffset)) : 0;

  const whereClauses: string[] = [];
  const params: unknown[] = [];

  if (typeParam === 'preset' || typeParam === 'pack') {
    whereClauses.push('type = ?');
    params.push(typeParam);
  }

  if (effectParam && VALID_EFFECTS.has(effectParam)) {
    // effects_json is a normalized JSON string array, e.g. ["DELAY","REVERB"]
    whereClauses.push('effects_json LIKE ?');
    params.push(`%"${effectParam}"%`);
  }

  if (modParam === 'handle') {
    whereClauses.push('has_handle = 1');
  } else if (modParam === 'shake') {
    whereClauses.push('has_shake = 1');
  } else if (modParam === 'lfo') {
    whereClauses.push('has_lfo = 1');
  }

  if (q) {
    const escaped = q.toLowerCase().replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const likePattern = `%${escaped}%`;
    // Effect names are searchable too, so typing "reverb" finds every patch that uses a reverb.
    whereClauses.push(
      "(LOWER(title) LIKE ? ESCAPE '\\' OR LOWER(description) LIKE ? ESCAPE '\\' OR LOWER(author_name) LIKE ? ESCAPE '\\' OR LOWER(effects_json) LIKE ? ESCAPE '\\')"
    );
    params.push(likePattern, likePattern, likePattern, likePattern);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const orderSql =
    sortParam === 'newest'
      ? 'ORDER BY created_at DESC, use_count DESC'
      : 'ORDER BY use_count DESC, created_at DESC';

  const countRow = await db
    .prepare(`SELECT COUNT(*) AS total FROM presets ${whereSql}`)
    .bind(...params)
    .first<{ total: number }>();

  const rowsResult = await db
    .prepare(
      `SELECT id, type, title, description, author_name, config_json, content_hash, effects_json,
              has_handle, has_shake, has_lfo, use_count, created_at
       FROM presets
       ${whereSql}
       ${orderSql}
       LIMIT ? OFFSET ?`
    )
    .bind(...params, limit, offset)
    .all<PresetRow>();

  const items = (rowsResult.results || []).map((row) => formatPresetSummary(row, fxToolBaseUrl));
  const total = Number(countRow?.total ?? items.length);

  // Size of the whole library, regardless of filters (shown in the header).
  const libraryTotal =
    whereClauses.length === 0
      ? total
      : Number((await db.prepare('SELECT COUNT(*) AS total FROM presets').first<{ total: number }>())?.total ?? total);

  return jsonResponse(
    {
      items,
      total,
      libraryTotal,
      limit,
      offset,
      sort: sortParam
    },
    200,
    { 'Cache-Control': 'public, max-age=30' }
  );
}

async function handleGetPreset(id: string, db: D1Database, fxToolBaseUrl: string): Promise<Response> {
  const row = await db
    .prepare(
      `SELECT id, type, title, description, author_name, config_json, content_hash, effects_json,
              has_handle, has_shake, has_lfo, use_count, created_at
       FROM presets
       WHERE id = ?`
    )
    .bind(id)
    .first<PresetRow>();

  if (!row) {
    return jsonResponse({ error: 'Preset not found.' }, 404);
  }

  return jsonResponse(formatPresetDetail(row, fxToolBaseUrl), 200, {
    'Cache-Control': 'public, max-age=30'
  });
}

async function handleCreatePreset(
  request: Request,
  env: LibraryWorkerEnv,
  db: D1Database,
  fxToolBaseUrl: string,
  options: LibraryApiOptions
): Promise<Response> {
  if (!isAllowedSameOrigin(request)) {
    return authJsonResponse({ error: 'Cross-origin authenticated requests are not allowed.' }, 403);
  }

  const secret = resolveAuthSecret(env);
  if (!secret) {
    return authJsonResponse({ error: 'Authentication is not configured on the server.' }, 503);
  }

  const createdAt = (options.now ? options.now() : new Date()).getTime();
  const sessionUser = await resolveRequestUser(request, env, db, createdAt);
  if (!sessionUser) {
    return authJsonResponse(
      { error: 'Sign in with your email to submit a pack to the community library.' },
      401
    );
  }

  const parsedBody = await readBoundedJsonBody(request, MAX_UPLOAD_BODY_BYTES);
  if (!parsedBody.ok) {
    return authJsonResponse({ error: parsedBody.error }, parsedBody.status);
  }
  const body = parsedBody.data;

  const recentRow = await db
    .prepare('SELECT COUNT(*) AS total FROM presets WHERE user_id = ? AND created_at >= ?')
    .bind(sessionUser.id, createdAt - SUBMISSION_RATE_WINDOW_MS)
    .first<{ total: number }>();

  if (Number(recentRow?.total ?? 0) >= MAX_SUBMISSIONS_PER_USER_DAY) {
    return authJsonResponse(
      { error: `Daily submission limit reached (${MAX_SUBMISSIONS_PER_USER_DAY} packs per 24 hours). Please try again tomorrow.` },
      429
    );
  }

  const submission = await parseAndValidateSubmission(
    {
      shareUrl: body.shareUrl,
      configJson: body.configJson,
      preset: body.preset
    },
    fxToolBaseUrl
  );

  if (!submission.ok) {
    return authJsonResponse(
      {
        error: submission.error,
        errors: submission.errors || [],
        warnings: submission.warnings || []
      },
      400
    );
  }

  const title = sanitizeText(body.title, MAX_TITLE_LEN) || submission.suggestedTitle;
  if (!title) {
    return authJsonResponse({ error: 'A pack title is required.' }, 400);
  }
  const description = sanitizeText(body.description, MAX_DESCRIPTION_LEN);
  // Always credit the server-assigned Reddit-style username; ignore any client-supplied authorName.
  const authorName = sessionUser.displayName;

  const existing = await db
    .prepare('SELECT id, title FROM presets WHERE content_hash = ?')
    .bind(submission.contentHash)
    .first<{ id: string; title: string }>();

  if (existing) {
    return authJsonResponse(
      {
        error: 'This pack is already in the library.',
        existingId: existing.id,
        existingTitle: existing.title
      },
      409
    );
  }

  const id = generatePresetId();
  const effectsJson = JSON.stringify(submission.effects);

  await db
    .prepare(
      `INSERT INTO presets (
        id, type, title, description, author_name, config_json, content_hash,
        effects_json, has_handle, has_shake, has_lfo, use_count, created_at, user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    )
    .bind(
      id,
      submission.type,
      title,
      description,
      authorName,
      submission.configJson,
      submission.contentHash,
      effectsJson,
      submission.hasHandle ? 1 : 0,
      submission.hasShake ? 1 : 0,
      submission.hasLfo ? 1 : 0,
      createdAt,
      sessionUser.id
    )
    .run();

  options.log?.({
    event: 'preset_created',
    id,
    userId: sessionUser.id,
    type: submission.type,
    effects: submission.effects
  });

  return authJsonResponse(
    {
      id,
      type: submission.type,
      title,
      description,
      authorName,
      effects: submission.effects,
      hasHandle: submission.hasHandle,
      hasShake: submission.hasShake,
      hasLfo: submission.hasLfo,
      useCount: 0,
      createdAt,
      config: submission.configObject,
      configJson: submission.configJson,
      shareHash: submission.shareHash,
      fxToolUrl: submission.fxToolUrl,
      warnings: submission.warnings
    },
    201
  );
}

interface OwnedPresetRow extends PresetRow {
  user_id: string | null;
}

async function handleListMyPresets(
  request: Request,
  env: LibraryWorkerEnv,
  db: D1Database,
  fxToolBaseUrl: string,
  options: LibraryApiOptions
): Promise<Response> {
  const secret = resolveAuthSecret(env);
  if (!secret) {
    return authJsonResponse({ error: 'Authentication is not configured on the server.' }, 503);
  }

  const nowMs = (options.now ? options.now() : new Date()).getTime();
  const sessionUser = await resolveRequestUser(request, env, db, nowMs);
  if (!sessionUser) {
    return authJsonResponse({ error: 'Sign in with your email to view your submitted packs.' }, 401);
  }

  const rowsResult = await db
    .prepare(
      `SELECT id, type, title, description, author_name, config_json, content_hash, effects_json,
              has_handle, has_shake, has_lfo, use_count, created_at
       FROM presets
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .bind(sessionUser.id, MAX_OWNED_LIST)
    .all<PresetRow>();

  const items = (rowsResult.results || []).map((row) => formatPresetSummary(row, fxToolBaseUrl));
  return authJsonResponse({ items, total: items.length }, 200);
}

async function handleUpdatePreset(
  id: string,
  request: Request,
  env: LibraryWorkerEnv,
  db: D1Database,
  fxToolBaseUrl: string,
  options: LibraryApiOptions
): Promise<Response> {
  if (!isAllowedSameOrigin(request)) {
    return authJsonResponse({ error: 'Cross-origin authenticated requests are not allowed.' }, 403);
  }

  const secret = resolveAuthSecret(env);
  if (!secret) {
    return authJsonResponse({ error: 'Authentication is not configured on the server.' }, 503);
  }

  const nowMs = (options.now ? options.now() : new Date()).getTime();
  const sessionUser = await resolveRequestUser(request, env, db, nowMs);
  if (!sessionUser) {
    return authJsonResponse({ error: 'Sign in with your email to edit your pack.' }, 401);
  }

  const parsedBody = await readBoundedJsonBody(request, MAX_UPLOAD_BODY_BYTES);
  if (!parsedBody.ok) {
    return authJsonResponse({ error: parsedBody.error }, parsedBody.status);
  }
  const body = parsedBody.data;

  const existing = await db
    .prepare(
      `SELECT id, type, title, description, author_name, config_json, content_hash, effects_json,
              has_handle, has_shake, has_lfo, use_count, created_at, user_id
       FROM presets
       WHERE id = ?`
    )
    .bind(id)
    .first<OwnedPresetRow>();

  if (!existing) {
    return authJsonResponse({ error: 'Preset not found.' }, 404);
  }

  if (!existing.user_id || existing.user_id !== sessionUser.id) {
    return authJsonResponse({ error: 'You can only edit packs that you submitted.' }, 403);
  }

  const hasConfigUpdate =
    body.configJson !== undefined || body.shareUrl !== undefined || body.preset !== undefined;

  let nextConfigJson = existing.config_json;
  let nextContentHash = existing.content_hash;
  let nextEffectsJson = existing.effects_json;
  let nextHasHandle = existing.has_handle;
  let nextHasShake = existing.has_shake;
  let nextHasLfo = existing.has_lfo;
  let warnings: unknown[] = [];

  if (hasConfigUpdate) {
    const submission = await parseAndValidateSubmission(
      {
        shareUrl: body.shareUrl,
        configJson: body.configJson,
        preset: body.preset
      },
      fxToolBaseUrl
    );
    if (!submission.ok) {
      return authJsonResponse(
        {
          error: submission.error,
          errors: submission.errors || [],
          warnings: submission.warnings || []
        },
        400
      );
    }

    const duplicate = await db
      .prepare('SELECT id, title FROM presets WHERE content_hash = ? AND id != ?')
      .bind(submission.contentHash, id)
      .first<{ id: string; title: string }>();

    if (duplicate) {
      return authJsonResponse(
        {
          error: 'Another pack with this exact configuration is already in the library.',
          existingId: duplicate.id,
          existingTitle: duplicate.title
        },
        409
      );
    }

    nextConfigJson = submission.configJson;
    nextContentHash = submission.contentHash;
    nextEffectsJson = JSON.stringify(submission.effects);
    nextHasHandle = submission.hasHandle ? 1 : 0;
    nextHasShake = submission.hasShake ? 1 : 0;
    nextHasLfo = submission.hasLfo ? 1 : 0;
    warnings = submission.warnings;
  }

  const nextTitle =
    body.title !== undefined ? sanitizeText(body.title, MAX_TITLE_LEN) : existing.title;
  if (!nextTitle) {
    return authJsonResponse({ error: 'A pack title is required.' }, 400);
  }
  const nextDescription =
    body.description !== undefined
      ? sanitizeText(body.description, MAX_DESCRIPTION_LEN)
      : existing.description;
  const nextAuthorName = sessionUser.displayName;

  await db
    .prepare(
      `UPDATE presets
       SET title = ?, description = ?, author_name = ?, config_json = ?, content_hash = ?,
           effects_json = ?, has_handle = ?, has_shake = ?, has_lfo = ?
       WHERE id = ? AND user_id = ?`
    )
    .bind(
      nextTitle,
      nextDescription,
      nextAuthorName,
      nextConfigJson,
      nextContentHash,
      nextEffectsJson,
      nextHasHandle,
      nextHasShake,
      nextHasLfo,
      id,
      sessionUser.id
    )
    .run();

  options.log?.({
    event: 'preset_updated',
    id,
    userId: sessionUser.id,
    configUpdated: hasConfigUpdate
  });

  const updatedRow: PresetRow = {
    id: existing.id,
    type: existing.type,
    title: nextTitle,
    description: nextDescription,
    author_name: nextAuthorName,
    config_json: nextConfigJson,
    content_hash: nextContentHash,
    effects_json: nextEffectsJson,
    has_handle: nextHasHandle,
    has_shake: nextHasShake,
    has_lfo: nextHasLfo,
    use_count: existing.use_count,
    created_at: existing.created_at
  };

  return authJsonResponse({ ...formatPresetDetail(updatedRow, fxToolBaseUrl), warnings }, 200);
}

async function handleDeletePreset(
  id: string,
  request: Request,
  env: LibraryWorkerEnv,
  db: D1Database,
  options: LibraryApiOptions
): Promise<Response> {
  if (!isAllowedSameOrigin(request)) {
    return authJsonResponse({ error: 'Cross-origin authenticated requests are not allowed.' }, 403);
  }

  const secret = resolveAuthSecret(env);
  if (!secret) {
    return authJsonResponse({ error: 'Authentication is not configured on the server.' }, 503);
  }

  const nowMs = (options.now ? options.now() : new Date()).getTime();
  const sessionUser = await resolveRequestUser(request, env, db, nowMs);
  if (!sessionUser) {
    return authJsonResponse({ error: 'Sign in with your email to delete your pack.' }, 401);
  }

  const existing = await db
    .prepare('SELECT id, user_id FROM presets WHERE id = ?')
    .bind(id)
    .first<{ id: string; user_id: string | null }>();

  if (!existing) {
    return authJsonResponse({ error: 'Preset not found.' }, 404);
  }

  if (!existing.user_id || existing.user_id !== sessionUser.id) {
    return authJsonResponse({ error: 'You can only delete packs that you submitted.' }, 403);
  }

  await db
    .prepare('DELETE FROM presets WHERE id = ? AND user_id = ?')
    .bind(id, sessionUser.id)
    .run();

  options.log?.({
    event: 'preset_deleted',
    id,
    userId: sessionUser.id
  });

  return authJsonResponse({ ok: true, id }, 200);
}

async function handleRecordUse(
  id: string,
  request: Request,
  env: LibraryWorkerEnv,
  db: D1Database,
  options: LibraryApiOptions
): Promise<Response> {
  const existing = await db
    .prepare('SELECT id, use_count FROM presets WHERE id = ?')
    .bind(id)
    .first<{ id: string; use_count: number }>();

  if (!existing) {
    return jsonResponse({ error: 'Preset not found.' }, 404);
  }

  const nowDate = options.now ? options.now() : new Date();
  const day = nowDate.toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';
  const ua = request.headers.get('User-Agent') || 'unknown';
  const salt = env.USE_HASH_SALT || 'ep2350-library-default-salt';
  const visitorHash = await sha256Hex(`${ip}|${ua}|${day}|${salt}`);

  const insertResult = await db
    .prepare('INSERT OR IGNORE INTO preset_uses (preset_id, visitor_hash, day) VALUES (?, ?, ?)')
    .bind(id, visitorHash, day)
    .run();

  const counted = (insertResult.meta?.changes ?? 0) > 0;
  let useCount = existing.use_count;

  if (counted) {
    await db
      .prepare('UPDATE presets SET use_count = use_count + 1 WHERE id = ?')
      .bind(id)
      .run();
    const updated = await db
      .prepare('SELECT use_count FROM presets WHERE id = ?')
      .bind(id)
      .first<{ use_count: number }>();
    useCount = updated?.use_count ?? existing.use_count + 1;
  }

  return jsonResponse({ id, useCount, counted }, 200, {
    'Cache-Control': 'no-store'
  });
}

async function handleAuthRequestCode(
  request: Request,
  env: LibraryWorkerEnv,
  db: D1Database,
  options: LibraryApiOptions
): Promise<Response> {
  if (!isAllowedSameOrigin(request)) {
    return authJsonResponse({ error: 'Cross-origin authentication requests are not allowed.' }, 403);
  }

  const secret = resolveAuthSecret(env);
  if (!secret) {
    return authJsonResponse({ error: 'Authentication is not configured on the server.' }, 503);
  }

  const hasEmailDelivery = Boolean(
    options.devEmailSink ||
    (typeof env.RESEND_API_KEY === 'string' && env.RESEND_API_KEY.trim().length > 0) ||
    env.ALLOW_DEV_AUTH === 'true'
  );
  if (!hasEmailDelivery) {
    return authJsonResponse({ error: 'Email delivery is not configured on the server.' }, 503);
  }

  const parsedBody = await readBoundedJsonBody(request, MAX_AUTH_BODY_BYTES);
  if (!parsedBody.ok) {
    return authJsonResponse({ error: parsedBody.error }, parsedBody.status);
  }
  const body = parsedBody.data;

  const email = normalizeEmail(body.email);
  if (!email) {
    return authJsonResponse({ error: 'Please enter a valid email address.' }, 400);
  }

  const clientIp = extractClientIp(request);
  const turnstile = await verifyTurnstileToken({
    secret: env.TURNSTILE_SECRET_KEY,
    allowUnverified: env.ALLOW_UNVERIFIED_UPLOADS === 'true' || env.ALLOW_DEV_AUTH === 'true',
    token: typeof body.turnstileToken === 'string' ? body.turnstileToken : undefined,
    remoteIp: clientIp === 'unknown' ? null : clientIp,
    fetchImpl: options.fetchImpl
  });

  if (!turnstile.ok) {
    return authJsonResponse(
      { error: turnstile.error || 'Verification failed.', errorCodes: turnstile.errorCodes },
      env.TURNSTILE_SECRET_KEY ? 403 : 503
    );
  }

  const nowMs = (options.now ? options.now() : new Date()).getTime();
  await pruneExpiredAuthRows(db, nowMs);

  const ipHash = await hashIpAddress(secret, clientIp);
  const rateLimit = await checkOtpRateLimits(db, email, ipHash, nowMs);
  if (!rateLimit.allowed) {
    const retryAfter = rateLimit.retryAfterSeconds ?? 60;
    const message =
      rateLimit.reason === 'cooldown'
        ? `Please wait ${retryAfter}s before requesting another code.`
        : 'Too many sign-in attempts. Please try again later.';
    return authJsonResponse(
      { error: message, retryAfterSeconds: retryAfter },
      429,
      { 'Retry-After': String(retryAfter) }
    );
  }

  const challenge = await issueOtpChallenge(db, secret, email, ipHash, nowMs);
  const emailRes = await sendOtpEmail({
    to: email,
    code: challenge.code,
    env,
    expiresMinutes: OTP_TTL_MINUTES,
    fetchImpl: options.fetchImpl,
    devEmailSink: options.devEmailSink,
    log: options.log
  });

  if (!emailRes.ok) {
    // Remove the failed challenge row so a transient delivery error does not impose a cooldown.
    await db.prepare('DELETE FROM auth_otps WHERE id = ?').bind(challenge.otpId).run();
    const status = emailRes.unconfigured ? 503 : emailRes.rateLimited ? 429 : 502;
    return authJsonResponse({ error: emailRes.error }, status);
  }

  options.log?.({ event: 'auth_otp_sent' });

  return authJsonResponse(
    {
      ok: true,
      cooldownSeconds: Math.round(OTP_COOLDOWN_MS / 1000),
      expiresMinutes: OTP_TTL_MINUTES
    },
    200
  );
}

async function handleAuthVerifyCode(
  request: Request,
  env: LibraryWorkerEnv,
  db: D1Database,
  options: LibraryApiOptions
): Promise<Response> {
  if (!isAllowedSameOrigin(request)) {
    return authJsonResponse({ error: 'Cross-origin authentication requests are not allowed.' }, 403);
  }

  const secret = resolveAuthSecret(env);
  if (!secret) {
    return authJsonResponse({ error: 'Authentication is not configured on the server.' }, 503);
  }

  const parsedBody = await readBoundedJsonBody(request, MAX_AUTH_BODY_BYTES);
  if (!parsedBody.ok) {
    return authJsonResponse({ error: parsedBody.error }, parsedBody.status);
  }
  const body = parsedBody.data;
  const nowMs = (options.now ? options.now() : new Date()).getTime();

  const verified = await verifyOtpChallenge(
    db,
    secret,
    typeof body.email === 'string' ? body.email : '',
    typeof body.code === 'string' ? body.code : '',
    nowMs
  );

  if (!verified.ok) {
    const status =
      verified.reason === 'invalid_format' ? 400 : verified.reason === 'too_many_attempts' ? 429 : 401;
    return authJsonResponse({ error: verified.error }, status);
  }

  options.log?.({ event: 'auth_login', userId: verified.user.id });

  const cookie = buildSessionCookie(verified.sessionToken, {
    secure: isSecureRequest(request)
  });

  return authJsonResponse({ ok: true, user: verified.user }, 200, {}, cookie);
}

async function handleAuthMe(
  request: Request,
  env: LibraryWorkerEnv,
  db: D1Database,
  options: LibraryApiOptions
): Promise<Response> {
  const nowMs = (options.now ? options.now() : new Date()).getTime();
  const user = await resolveRequestUser(request, env, db, nowMs);
  if (!user) {
    return authJsonResponse({ authenticated: false, user: null }, 200);
  }
  return authJsonResponse({ authenticated: true, user }, 200);
}

async function handleAuthLogout(
  request: Request,
  env: LibraryWorkerEnv,
  db: D1Database
): Promise<Response> {
  if (!isAllowedSameOrigin(request)) {
    return authJsonResponse({ error: 'Cross-origin authentication requests are not allowed.' }, 403);
  }

  const token = extractSessionToken(request);
  const secret = resolveAuthSecret(env);
  if (token && secret) {
    await revokeSession(db, secret, token);
  }

  const clearCookie = buildClearSessionCookie({ secure: isSecureRequest(request) });
  return authJsonResponse({ ok: true }, 200, {}, clearCookie);
}

export async function handleLibraryRequest(
  request: Request,
  env: LibraryWorkerEnv = {},
  options: LibraryApiOptions = {}
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const fxToolBaseUrl = (env.FX_TOOL_URL || DEFAULT_FX_TOOL_URL).replace(/\/+$/, '');

  if (pathname === '/api/health' && request.method === 'GET') {
    return jsonResponse({ ok: true, service: 'ep-2350-presets-library' }, 200, {
      'Cache-Control': 'no-store'
    });
  }

  if (pathname === '/api/config' && request.method === 'GET') {
    return jsonResponse(
      {
        fxToolUrl: fxToolBaseUrl,
        turnstileSiteKey: env.TURNSTILE_SITE_KEY || null,
        requiresTurnstile: Boolean(env.TURNSTILE_SECRET_KEY),
        requiresTurnstileForSubmit: false,
        requiresAuth: true,
        authConfigured: isAuthConfigured(env, options)
      },
      200,
      { 'Cache-Control': 'public, max-age=300' }
    );
  }

  if (!env.DB) {
    return jsonResponse({ error: 'Database binding (DB) is not configured.' }, 503);
  }

  try {
    if (pathname === '/api/auth/request-code') {
      if (request.method === 'POST') {
        return await handleAuthRequestCode(request, env, env.DB, options);
      }
      return authJsonResponse({ error: 'Method not allowed.' }, 405);
    }

    if (pathname === '/api/auth/verify-code') {
      if (request.method === 'POST') {
        return await handleAuthVerifyCode(request, env, env.DB, options);
      }
      return authJsonResponse({ error: 'Method not allowed.' }, 405);
    }

    if (pathname === '/api/auth/me') {
      if (request.method === 'GET') {
        return await handleAuthMe(request, env, env.DB, options);
      }
      return authJsonResponse({ error: 'Method not allowed.' }, 405);
    }

    if (pathname === '/api/auth/logout') {
      if (request.method === 'POST') {
        return await handleAuthLogout(request, env, env.DB);
      }
      return authJsonResponse({ error: 'Method not allowed.' }, 405);
    }

    if (pathname === '/api/presets') {
      if (request.method === 'GET') {
        return await handleListPresets(url, env.DB, fxToolBaseUrl);
      }
      if (request.method === 'POST') {
        return await handleCreatePreset(request, env, env.DB, fxToolBaseUrl, options);
      }
      return jsonResponse({ error: 'Method not allowed.' }, 405);
    }

    if (pathname === '/api/presets/mine') {
      if (request.method === 'GET') {
        return await handleListMyPresets(request, env, env.DB, fxToolBaseUrl, options);
      }
      return authJsonResponse({ error: 'Method not allowed.' }, 405);
    }

    const useMatch = pathname.match(/^\/api\/presets\/([a-zA-Z0-9_-]+)\/use$/);
    if (useMatch) {
      if (request.method === 'POST') {
        return await handleRecordUse(useMatch[1], request, env, env.DB, options);
      }
      return jsonResponse({ error: 'Method not allowed.' }, 405);
    }

    const itemMatch = pathname.match(/^\/api\/presets\/([a-zA-Z0-9_-]+)$/);
    if (itemMatch) {
      if (request.method === 'GET') {
        return await handleGetPreset(itemMatch[1], env.DB, fxToolBaseUrl);
      }
      if (request.method === 'PUT') {
        return await handleUpdatePreset(itemMatch[1], request, env, env.DB, fxToolBaseUrl, options);
      }
      if (request.method === 'DELETE') {
        return await handleDeletePreset(itemMatch[1], request, env, env.DB, options);
      }
      return jsonResponse({ error: 'Method not allowed.' }, 405);
    }

    return jsonResponse({ error: 'API route not found.' }, 404);
  } catch (err) {
    options.log?.({
      event: 'api_error',
      path: pathname,
      method: request.method,
      error: err instanceof Error ? err.message : String(err)
    });
    return jsonResponse({ error: 'Internal server error.' }, 500);
  }
}
