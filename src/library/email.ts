import type { LibraryWorkerEnv } from './d1Types';
import { OTP_TTL_MINUTES } from './auth';
import { COLOR_TOKENS } from '../theme/tokens';

/**
 * Zero-dependency transactional email sender using the Resend HTTP API
 * (free tier: 3,000 emails/month, 100/day, works on Cloudflare Workers Free).
 */

export const RESEND_API_URL = 'https://api.resend.com/emails';
export const DEFAULT_AUTH_EMAIL_FROM = 'EP-2350 FX Tool <login@ep2350.fans>';

export interface OutgoingOtpEmail {
  to: string;
  from: string;
  subject: string;
  code: string;
  text: string;
  html: string;
}

export type DevEmailSink = (message: OutgoingOtpEmail) => void | Promise<void>;

export interface SendOtpEmailParams {
  to: string;
  code: string;
  env: LibraryWorkerEnv;
  expiresMinutes?: number;
  fetchImpl?: typeof fetch;
  devEmailSink?: DevEmailSink;
  log?: (entry: Record<string, unknown>) => void;
}

export type SendOtpEmailResult =
  | { ok: true; id?: string }
  | { ok: false; unconfigured?: boolean; rateLimited?: boolean; error: string };

export function buildOtpEmailMessage(to: string, code: string, from: string, expiresMinutes = OTP_TTL_MINUTES): OutgoingOtpEmail {
  const spacedCode = `${code.slice(0, 3)} ${code.slice(3)}`;
  const subject = `${code} is your EP-2350 FX Tool sign-in code`;
  const text = [
    `Your EP-2350 FX Tool sign-in code is: ${code}`,
    '',
    `This one-time code expires in ${expiresMinutes} minutes.`,
    '',
    "If you didn't request this code, you can safely ignore this email."
  ].join('\n');

  const edge = COLOR_TOKENS.edge.fx;
  const surface = COLOR_TOKENS.surface.fx;
  const muted = COLOR_TOKENS.muted.fx;
  const field = COLOR_TOKENS.field.fx;

  const html = [
    `<div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; max-width: 440px; padding: 20px; border: 1px solid ${edge}; background: ${surface}; color: ${edge};">`,
    `<p style="margin: 0 0 12px; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: ${muted};">EP-2350 FX TOOL · SIGN-IN CODE</p>`,
    `<p style="margin: 0 0 16px; font-size: 28px; font-weight: 700; letter-spacing: 0.18em; padding: 12px 16px; border: 1px solid ${edge}; background: ${field}; text-align: center;">${spacedCode}</p>`,
    `<p style="margin: 0 0 8px; font-size: 13px; line-height: 1.5; font-family: -apple-system, BlinkMacSystemFont, sans-serif;">Enter this one-time code to sign in and submit packs to the community library. It expires in ${expiresMinutes} minutes.</p>`,
    `<p style="margin: 0; font-size: 12px; color: ${muted}; font-family: -apple-system, BlinkMacSystemFont, sans-serif;">If you did not request this code, you can ignore this email.</p>`,
    '</div>'
  ].join('');

  return { to, from, subject, code, text, html };
}

export async function sendOtpEmail({
  to,
  code,
  env,
  expiresMinutes = OTP_TTL_MINUTES,
  fetchImpl = fetch,
  devEmailSink,
  log
}: SendOtpEmailParams): Promise<SendOtpEmailResult> {
  if (/[\r\n]/.test(to)) {
    return { ok: false, error: 'Invalid recipient email address.' };
  }

  const from = (env.AUTH_EMAIL_FROM || DEFAULT_AUTH_EMAIL_FROM).trim();
  const message = buildOtpEmailMessage(to, code, from, expiresMinutes);

  if (devEmailSink) {
    await devEmailSink(message);
    return { ok: true, id: 'dev' };
  }

  const apiKey = typeof env.RESEND_API_KEY === 'string' ? env.RESEND_API_KEY.trim() : '';
  if (!apiKey) {
    if (env.ALLOW_DEV_AUTH === 'true') {
      log?.({ event: 'auth_dev_otp', email: to, code });
      return { ok: true, id: 'dev-log' };
    }
    return {
      ok: false,
      unconfigured: true,
      error: 'Email delivery is not configured on the server.'
    };
  }

  try {
    const response = await fetchImpl(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: message.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html
      })
    });

    if (response.status === 429) {
      return {
        ok: false,
        rateLimited: true,
        error: 'Email sending limit reached. Please try again later.'
      };
    }

    if (!response.ok) {
      log?.({ event: 'email_send_failed', provider: 'resend', status: response.status });
      return {
        ok: false,
        error: 'Could not send sign-in code right now. Please try again.'
      };
    }

    const data = (await response.json().catch(() => ({}))) as { id?: string };
    return { ok: true, id: typeof data.id === 'string' ? data.id : undefined };
  } catch (err) {
    log?.({
      event: 'email_send_error',
      provider: 'resend',
      error: err instanceof Error ? err.message : String(err)
    });
    return {
      ok: false,
      error: 'Could not send sign-in code right now. Please try again.'
    };
  }
}
