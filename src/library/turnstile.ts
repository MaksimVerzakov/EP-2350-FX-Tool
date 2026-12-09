/**
 * Server-side Cloudflare Turnstile Siteverify helper.
 * Fails closed if TURNSTILE_SECRET_KEY is not configured, unless ALLOW_UNVERIFIED_UPLOADS="true".
 */

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export interface TurnstileVerifyParams {
  secret?: string;
  allowUnverified?: boolean;
  token?: string;
  remoteIp?: string | null;
  fetchImpl?: typeof fetch;
}

export interface TurnstileVerifyResult {
  ok: boolean;
  skipped?: boolean;
  error?: string;
  errorCodes?: string[];
}

export async function verifyTurnstileToken({
  secret,
  allowUnverified = false,
  token,
  remoteIp,
  fetchImpl = fetch
}: TurnstileVerifyParams): Promise<TurnstileVerifyResult> {
  if (!secret) {
    if (allowUnverified) {
      return { ok: true, skipped: true };
    }
    return {
      ok: false,
      error: 'Upload verification is not configured on the server.'
    };
  }

  const trimmed = typeof token === 'string' ? token.trim() : '';
  if (!trimmed) {
    return {
      ok: false,
      error: 'Human verification token is required.'
    };
  }

  const form = new URLSearchParams();
  form.set('secret', secret);
  form.set('response', trimmed);
  if (remoteIp) {
    form.set('remoteip', remoteIp);
  }

  try {
    const response = await fetchImpl(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString()
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `Turnstile verification request failed (HTTP ${response.status}).`
      };
    }

    const data = (await response.json()) as {
      success?: boolean;
      'error-codes'?: string[];
    };

    if (!data.success) {
      return {
        ok: false,
        error: 'Human verification failed. Please retry the challenge.',
        errorCodes: Array.isArray(data['error-codes']) ? data['error-codes'] : []
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: `Turnstile verification error: ${err instanceof Error ? err.message : String(err)}`
    };
  }
}
