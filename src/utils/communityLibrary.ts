import type { PackConfig } from '../types/config';
import { decodeHashPayload } from './presetUrl';

/** Talks to the community pack library API (`/api` on ep2350.fans). It sends CORS headers for any origin. */

export type CommunitySort = 'popular' | 'newest';

/** One entry of GET /api/presets, as the library returns it. */
export interface CommunityEntry {
  id: string;
  type: 'pack' | 'preset';
  title: string;
  description: string;
  authorName: string;
  useCount: number;
  createdAt: number;
  /** `#pack=...`: the whole pack, so no second request is needed to show or open it. */
  shareHash: string;
}

/** A library entry with its pack decoded. */
export interface CommunityPack {
  id: string;
  title: string;
  description: string;
  authorName: string;
  useCount: number;
  createdAt: number;
  pack: PackConfig;
}

export interface CommunityPage {
  items: CommunityPack[];
  total: number;
}

export interface CommunityQuery {
  q?: string;
  sort?: CommunitySort;
  limit?: number;
  offset?: number;
}

/** The official TE packs are seeded into the library too; the app already lists them. */
export const isSeededOfficialPack = (id: string) => id.startsWith('te-');

export function decodeCommunityEntry(entry: CommunityEntry): CommunityPack | null {
  if (entry.type !== 'pack') return null;
  const decoded = decodeHashPayload(entry.shareHash);
  if (!decoded || decoded.type !== 'pack') return null;
  return {
    id: entry.id,
    title: entry.title,
    description: entry.description,
    authorName: entry.authorName,
    useCount: entry.useCount,
    createdAt: entry.createdAt,
    pack: decoded.pack
  };
}

export async function fetchCommunityPacks(
  baseUrl: string,
  query: CommunityQuery,
  signal?: AbortSignal
): Promise<CommunityPage> {
  const params = new URLSearchParams();
  if (query.q?.trim()) params.set('q', query.q.trim());
  if (query.sort) params.set('sort', query.sort);
  params.set('limit', String(query.limit ?? 24));
  if (query.offset) params.set('offset', String(query.offset));
  const res = await fetch(`${baseUrl}/api/presets?${params}`, { signal });
  if (!res.ok) throw new Error(`The library did not answer (HTTP ${res.status}).`);
  const body = (await res.json()) as { items?: CommunityEntry[]; total?: number };
  const entries = Array.isArray(body.items) ? body.items : [];
  const seeded = entries.filter((e) => isSeededOfficialPack(e.id)).length;
  return {
    items: entries
      .filter((e) => !isSeededOfficialPack(e.id))
      .map(decodeCommunityEntry)
      .filter((p): p is CommunityPack => p !== null),
    total: Math.max(0, (body.total ?? entries.length) - seeded)
  };
}

/** One community pack by id (GET /api/presets/:id), decoded. */
export async function fetchCommunityPack(baseUrl: string, id: string, signal?: AbortSignal): Promise<CommunityPack> {
  const res = await fetch(`${baseUrl}/api/presets/${encodeURIComponent(id)}`, { signal });
  if (res.status === 404) throw new Error('This pack is not in the library.');
  if (!res.ok) throw new Error(`The library did not answer (HTTP ${res.status}).`);
  const pack = decodeCommunityEntry((await res.json()) as CommunityEntry);
  if (!pack) throw new Error('This library entry is not a pack.');
  return pack;
}

/** Counts one use of a library pack. Never throws. */
export function recordCommunityUse(baseUrl: string, id: string): void {
  void fetch(`${baseUrl}/api/presets/${encodeURIComponent(id)}/use`, { method: 'POST', keepalive: true }).catch(
    () => undefined
  );
}

export interface LibrarySubmitConfig {
  turnstileSiteKey: string | null;
  requiresTurnstile: boolean;
  /** Whether POST /api/presets itself still requires a Turnstile token (false once auth is enforced). */
  requiresTurnstileForSubmit: boolean;
  authConfigured: boolean;
}

export async function fetchLibrarySubmitConfig(baseUrl: string, signal?: AbortSignal): Promise<LibrarySubmitConfig> {
  const res = await fetch(`${baseUrl}/api/config`, { signal });
  if (!res.ok) throw new Error(`The library did not answer (HTTP ${res.status}).`);
  const body = (await res.json()) as Partial<LibrarySubmitConfig>;
  const requiresTurnstile = !!body.requiresTurnstile;
  return {
    turnstileSiteKey: body.turnstileSiteKey ?? null,
    requiresTurnstile,
    requiresTurnstileForSubmit:
      typeof body.requiresTurnstileForSubmit === 'boolean' ? body.requiresTurnstileForSubmit : requiresTurnstile,
    authConfigured: body.authConfigured !== false
  };
}

export interface SubmitPackRequest {
  title: string;
  description?: string;
  configJson: string;
  turnstileToken?: string;
}

export type SubmitPackResult =
  | { ok: true; id: string; title: string }
  | { ok: false; kind: 'exists'; error: string; existingId: string; existingTitle?: string }
  | { ok: false; kind: 'unauthorized'; error: string }
  | { ok: false; kind: 'error'; error: string; details: string[] };

export async function submitCommunityPack(baseUrl: string, payload: SubmitPackRequest): Promise<SubmitPackResult> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/presets`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch {
    return { ok: false, kind: 'error', error: 'Could not reach the library. Check your connection.', details: [] };
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const error = typeof body.error === 'string' ? body.error : `Upload failed (HTTP ${res.status}).`;
  if (res.status === 201 && typeof body.id === 'string') {
    return { ok: true, id: body.id, title: typeof body.title === 'string' ? body.title : payload.title };
  }
  if (res.status === 401) {
    return { ok: false, kind: 'unauthorized', error };
  }
  if (res.status === 409 && typeof body.existingId === 'string') {
    return {
      ok: false,
      kind: 'exists',
      error,
      existingId: body.existingId,
      existingTitle: typeof body.existingTitle === 'string' ? body.existingTitle : undefined
    };
  }
  const details = Array.isArray(body.errors)
    ? (body.errors as Array<{ message?: string; fix?: string }>).map((e) => [e.message, e.fix].filter(Boolean).join(' '))
    : [];
  return { ok: false, kind: 'error', error, details };
}

export type MyCommunityPacksResult =
  | { ok: true; items: CommunityPack[] }
  | { ok: false; kind: 'unauthorized' }
  | { ok: false; kind: 'error'; error: string };

/** Lists the signed-in user's own published packs (GET /api/presets/mine). */
export async function fetchMyCommunityPacks(
  baseUrl: string,
  signal?: AbortSignal
): Promise<MyCommunityPacksResult> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/presets/mine`, {
      credentials: 'same-origin',
      signal
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    return { ok: false, kind: 'error', error: 'Could not reach the library. Check your connection.' };
  }
  if (res.status === 401) {
    return { ok: false, kind: 'unauthorized' };
  }
  const body = (await res.json().catch(() => ({}))) as { items?: CommunityEntry[]; error?: string };
  if (!res.ok) {
    return { ok: false, kind: 'error', error: body.error || `Could not load your packs (HTTP ${res.status}).` };
  }
  const entries = Array.isArray(body.items) ? body.items : [];
  return {
    ok: true,
    items: entries.map(decodeCommunityEntry).filter((p): p is CommunityPack => p !== null)
  };
}

export interface UpdatePackRequest {
  title: string;
  description: string;
  configJson?: string;
}

export type UpdatePackResult =
  | { ok: true; pack: CommunityPack }
  | { ok: false; kind: 'unauthorized'; error: string }
  | { ok: false; kind: 'forbidden'; error: string }
  | { ok: false; kind: 'exists'; error: string; existingId: string; existingTitle?: string }
  | { ok: false; kind: 'error'; error: string; details: string[] };

/** Updates a published pack owned by the signed-in user (PUT /api/presets/:id). */
export async function updateCommunityPack(
  baseUrl: string,
  id: string,
  payload: UpdatePackRequest
): Promise<UpdatePackResult> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/presets/${encodeURIComponent(id)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch {
    return { ok: false, kind: 'error', error: 'Could not reach the library. Check your connection.', details: [] };
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const error = typeof body.error === 'string' ? body.error : `Update failed (HTTP ${res.status}).`;
  if (res.ok) {
    const decoded = decodeCommunityEntry(body as unknown as CommunityEntry);
    if (decoded) return { ok: true, pack: decoded };
    return { ok: false, kind: 'error', error: 'Unexpected response from library.', details: [] };
  }
  if (res.status === 401) {
    return { ok: false, kind: 'unauthorized', error };
  }
  if (res.status === 403) {
    return { ok: false, kind: 'forbidden', error };
  }
  if (res.status === 409 && typeof body.existingId === 'string') {
    return {
      ok: false,
      kind: 'exists',
      error,
      existingId: body.existingId,
      existingTitle: typeof body.existingTitle === 'string' ? body.existingTitle : undefined
    };
  }
  const details = Array.isArray(body.errors)
    ? (body.errors as Array<{ message?: string; fix?: string }>).map((e) => [e.message, e.fix].filter(Boolean).join(' '))
    : [];
  return { ok: false, kind: 'error', error, details };
}

export type DeletePackResult =
  | { ok: true; id: string }
  | { ok: false; kind: 'unauthorized'; error: string }
  | { ok: false; kind: 'forbidden'; error: string }
  | { ok: false; kind: 'error'; error: string };

/** Deletes a published pack owned by the signed-in user (DELETE /api/presets/:id). */
export async function deleteCommunityPack(baseUrl: string, id: string): Promise<DeletePackResult> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/presets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin'
    });
  } catch {
    return { ok: false, kind: 'error', error: 'Could not reach the library. Check your connection.' };
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const error = typeof body.error === 'string' ? body.error : `Delete failed (HTTP ${res.status}).`;
  if (res.ok) {
    return { ok: true, id };
  }
  if (res.status === 401) {
    return { ok: false, kind: 'unauthorized', error };
  }
  if (res.status === 403) {
    return { ok: false, kind: 'forbidden', error };
  }
  return { ok: false, kind: 'error', error };
}

/** A community pack's own page on ep2350.fans (`/packs/<id>`). */
export const communityEntryUrl = (baseUrl: string, id: string) => `${baseUrl}/packs/${encodeURIComponent(id)}`;
