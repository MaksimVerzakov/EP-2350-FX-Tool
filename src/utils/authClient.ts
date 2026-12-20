/** Client for passwordless email OTP authentication (`/api/auth/*`). */

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
}

export type RequestCodeResult =
  | { ok: true; cooldownSeconds: number; expiresMinutes: number }
  | { ok: false; error: string; retryAfterSeconds?: number };

export type VerifyCodeResult =
  | { ok: true; user: AuthUser }
  | { ok: false; error: string };

const SIGNED_IN_HINT_KEY = 'ep2350_signed_in_hint';

/**
 * Lightweight browser-only UI hint indicating this browser recently signed in.
 * Never trusted for authorization (the server always verifies the HttpOnly session cookie);
 * only used so anonymous Library browsing makes zero /api/presets/mine requests.
 */
export function hasSignedInHint(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(SIGNED_IN_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function markSignedInHint(): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(SIGNED_IN_HINT_KEY, '1');
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearSignedInHint(): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.removeItem(SIGNED_IN_HINT_KEY);
  } catch {
    // Ignore storage errors
  }
}

/** True when apiBase points at a different origin (e.g. GitHub Pages calling ep2350.fans). */
export function isCrossOriginApi(apiBase: string): boolean {
  if (!apiBase || typeof window === 'undefined') return false;
  try {
    return new URL(apiBase, window.location.origin).origin !== window.location.origin;
  } catch {
    return false;
  }
}

export async function fetchAuthMe(baseUrl: string, signal?: AbortSignal): Promise<AuthUser | null> {
  const res = await fetch(`${baseUrl}/api/auth/me`, {
    credentials: 'same-origin',
    signal
  });
  if (!res.ok) throw new Error(`Could not check sign-in status (HTTP ${res.status}).`);
  const body = (await res.json()) as { authenticated?: boolean; user?: AuthUser | null };
  if (body.authenticated && body.user && typeof body.user.id === 'string' && typeof body.user.email === 'string') {
    markSignedInHint();
    return {
      id: body.user.id,
      email: body.user.email,
      displayName: typeof body.user.displayName === 'string' ? body.user.displayName : ''
    };
  }
  clearSignedInHint();
  return null;
}

export async function requestAuthCode(
  baseUrl: string,
  payload: { email: string; turnstileToken?: string }
): Promise<RequestCodeResult> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/auth/request-code`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch {
    return { ok: false, error: 'Could not reach the library. Check your connection.' };
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.ok && body.ok === true) {
    return {
      ok: true,
      cooldownSeconds: typeof body.cooldownSeconds === 'number' ? body.cooldownSeconds : 60,
      expiresMinutes: typeof body.expiresMinutes === 'number' ? body.expiresMinutes : 10
    };
  }
  const error = typeof body.error === 'string' ? body.error : `Could not send sign-in code (HTTP ${res.status}).`;
  const retryAfterSeconds = typeof body.retryAfterSeconds === 'number' ? body.retryAfterSeconds : undefined;
  return { ok: false, error, retryAfterSeconds };
}

export async function verifyAuthCode(
  baseUrl: string,
  payload: { email: string; code: string }
): Promise<VerifyCodeResult> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/auth/verify-code`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch {
    return { ok: false, error: 'Could not reach the library. Check your connection.' };
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.ok && body.ok === true && body.user && typeof body.user === 'object') {
    const raw = body.user as Record<string, unknown>;
    if (typeof raw.id === 'string' && typeof raw.email === 'string') {
      markSignedInHint();
      return {
        ok: true,
        user: {
          id: raw.id,
          email: raw.email,
          displayName: typeof raw.displayName === 'string' ? raw.displayName : ''
        }
      };
    }
  }
  const error = typeof body.error === 'string' ? body.error : `Verification failed (HTTP ${res.status}).`;
  return { ok: false, error };
}

export async function logoutAuth(baseUrl: string): Promise<void> {
  clearSignedInHint();
  await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    credentials: 'same-origin'
  }).catch(() => undefined);
}
