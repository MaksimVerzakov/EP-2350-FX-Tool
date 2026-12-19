import React, { useEffect, useRef, useState } from 'react';
import { requestAuthCode, verifyAuthCode, type AuthUser } from '../utils/authClient';
import { TEXT_MESSAGE } from '../theme/recipes';
import { TurnstileWidget } from './TurnstileWidget';
import { Button, Dialog, TextField } from './ui';

interface AuthOtpDialogProps {
  apiBase: string;
  turnstileSiteKey: string | null;
  requiresTurnstile: boolean;
  /** Optional message shown above the email input (e.g. session expired). */
  notice?: string;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

/**
 * Two-step passwordless email OTP sign-in dialog shown inside the pack submission flow.
 * Step 1: Enter email (+ Turnstile) -> sends a 6-digit one-time code.
 * Step 2: Enter the 6-digit code -> sets the HttpOnly session cookie and continues to submit.
 */
export const AuthOtpDialog: React.FC<AuthOtpDialogProps> = ({
  apiBase,
  turnstileSiteKey,
  requiresTurnstile,
  notice,
  onClose,
  onAuthenticated
}) => {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [expiresMinutes, setExpiresMinutes] = useState(10);
  const [cooldown, setCooldown] = useState(0);
  const [token, setToken] = useState('');
  const [resetSignal, setResetSignal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (step === 'email') emailRef.current?.focus();
    else codeRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const needsToken = requiresTurnstile && !!turnstileSiteKey;
  const trimmedEmail = email.trim();
  const codeDigits = code.replace(/[\s-]+/g, '').trim();

  const canSendCode = trimmedEmail.length > 0 && (!needsToken || token.length > 0) && !busy;
  const canVerify = /^\d{6}$/.test(codeDigits) && !busy;

  const sendCode = async () => {
    setBusy(true);
    setError('');
    const result = await requestAuthCode(apiBase, {
      email: trimmedEmail,
      turnstileToken: token || undefined
    });
    setBusy(false);

    // Turnstile tokens are single-use: reset after every attempt.
    setToken('');
    setResetSignal((n) => n + 1);

    if (result.ok) {
      setExpiresMinutes(result.expiresMinutes);
      setCooldown(result.cooldownSeconds);
      setCode('');
      setStep('code');
      return;
    }

    if (result.retryAfterSeconds) {
      setCooldown(result.retryAfterSeconds);
    }
    setError(result.error);
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSendCode) return;
    await sendCode();
  };

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canVerify) return;
    setBusy(true);
    setError('');
    const result = await verifyAuthCode(apiBase, {
      email: trimmedEmail,
      code: codeDigits
    });
    setBusy(false);

    if (result.ok) {
      onAuthenticated(result.user);
      return;
    }
    setError(result.error);
  };

  const handleResend = async () => {
    if (cooldown > 0 || busy) return;
    // When Turnstile is active, return to step 1 so the user completes a fresh single-use check.
    if (needsToken) {
      setError('');
      setStep('email');
      return;
    }
    await sendCode();
  };

  const handleChangeEmail = () => {
    setError('');
    setCode('');
    setStep('email');
  };

  if (step === 'code') {
    return (
      <Dialog
        title="ENTER SIGN-IN CODE"
        titleId="submit-pack-title"
        testId="submit-pack-dialog"
        width="max-w-[480px]"
        onClose={onClose}
        closeButton
        onSubmit={handleCodeSubmit}
      >
        <p className={TEXT_MESSAGE} data-testid="auth-step-code">
          We sent a 6-digit code to <strong className="normal-case">{trimmedEmail}</strong>. Enter it below (expires in{' '}
          {expiresMinutes} minutes).
        </p>

        <TextField
          ref={codeRef}
          label="6-digit code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000 000"
          maxLength={7}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="font-mono tracking-widest"
          required
        />

        {error && (
          <p role="alert" className={`${TEXT_MESSAGE} text-te-accent-deep`}>
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button onClick={handleChangeEmail} disabled={busy} className="h-[30px] px-3">
            Change email
          </Button>
          <Button onClick={() => void handleResend()} disabled={cooldown > 0 || busy} className="h-[30px] px-3">
            {cooldown > 0 ? `Resend (${cooldown}s)` : 'Resend code'}
          </Button>
          <div className="flex items-center gap-2 ml-auto">
            <Button onClick={onClose} className="h-[30px] px-4">
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!canVerify} className="h-[30px] px-4">
              {busy ? 'Verifying…' : 'Verify'}
            </Button>
          </div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      title="SIGN IN TO SUBMIT"
      titleId="submit-pack-title"
      testId="submit-pack-dialog"
      width="max-w-[480px]"
      onClose={onClose}
      closeButton
      onSubmit={handleEmailSubmit}
    >
      <p className={TEXT_MESSAGE} data-testid="auth-step-email">
        Sign in with your email to submit packs to the community library. We will send a one-time 6-digit code — no
        password needed.
      </p>

      {notice && !error && (
        <p role="alert" className={`${TEXT_MESSAGE} text-te-accent-deep`}>
          {notice}
        </p>
      )}

      <TextField
        ref={emailRef}
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        maxLength={254}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
      />

      {needsToken && (
        <TurnstileWidget
          siteKey={turnstileSiteKey!}
          resetSignal={resetSignal}
          onToken={setToken}
        />
      )}

      {error && (
        <p role="alert" className={`${TEXT_MESSAGE} text-te-accent-deep`}>
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button onClick={onClose} className="h-[30px] px-4">
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={!canSendCode} className="h-[30px] px-4">
          {busy ? 'Sending…' : 'Send code'}
        </Button>
      </div>
    </Dialog>
  );
};
