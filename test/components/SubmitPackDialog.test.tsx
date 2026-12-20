import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SubmitPackDialog } from '../../src/components/SubmitPackDialog';

const baseProps = {
  apiBase: '',
  packName: 'DUB ECHO PACK',
  presetCount: 4,
  configJson: JSON.stringify({ name: 'DUB ECHO PACK', presets: [] }),
  hasOwnSamples: false,
  onClose: vi.fn(),
  onSubmitted: vi.fn()
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('SubmitPackDialog', () => {
  it('shows the ep2350.fans redirect dialog on cross-origin hosts (e.g. GitHub Pages) without calling /api', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(<SubmitPackDialog {...baseProps} apiBase="https://ep2350.fans" />);

    expect(screen.getByText(/signing in to submit packs is available directly on/i)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /ep2350\.fans/i });
    expect(link).toHaveAttribute('href', 'https://ep2350.fans/editor');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shows an error alert when /api/config cannot be reached', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network down'));

    render(<SubmitPackDialog {...baseProps} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/could not reach the library/i);
    expect(screen.queryByTestId('auth-step-email')).not.toBeInTheDocument();
  });

  it('shows an unavailable alert when authConfigured is false', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/config')) {
        return new Response(
          JSON.stringify({
            turnstileSiteKey: null,
            requiresTurnstile: false,
            requiresTurnstileForSubmit: false,
            authConfigured: false
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ authenticated: false, user: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    });

    render(<SubmitPackDialog {...baseProps} />);

    const alert = await screen.findByTestId('auth-unconfigured');
    expect(alert).toHaveTextContent(/sign-in is not configured/i);
    expect(screen.queryByTestId('auth-step-email')).not.toBeInTheDocument();
  });

  it('validates 6-digit OTP formatting (spaces/hyphens allowed, fewer than 6 digits disabled)', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/config')) {
        return new Response(
          JSON.stringify({
            turnstileSiteKey: null,
            requiresTurnstile: false,
            requiresTurnstileForSubmit: false,
            authConfigured: true
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/api/auth/me')) {
        return new Response(JSON.stringify({ authenticated: false, user: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      if (url.endsWith('/api/auth/request-code')) {
        return new Response(JSON.stringify({ ok: true, cooldownSeconds: 60, expiresMinutes: 10 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response(JSON.stringify({ ok: false, error: 'unexpected' }), { status: 404 });
    });

    render(<SubmitPackDialog {...baseProps} />);

    const emailInput = await screen.findByLabelText('Email');
    await user.type(emailInput, 'tester@example.com');
    await user.click(screen.getByRole('button', { name: 'Send code' }));

    const codeInput = await screen.findByLabelText('6-digit code');
    const verifyBtn = screen.getByRole('button', { name: 'Verify' });
    expect(verifyBtn).toBeDisabled();

    await user.type(codeInput, '12345');
    expect(verifyBtn).toBeDisabled();

    await user.clear(codeInput);
    await user.type(codeInput, '123-456');
    expect(verifyBtn).toBeEnabled();
  });

  it('shows the auto-generated username in the signed-in bar without a manual Author input', async () => {
    const user = userEvent.setup();
    const submittedPayloads: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/config')) {
        return new Response(
          JSON.stringify({
            turnstileSiteKey: null,
            requiresTurnstile: false,
            requiresTurnstileForSubmit: false,
            authConfigured: true
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/api/auth/me')) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: { id: 'usr_1', email: 'maker@example.com', displayName: 'Warm-Tape-4821' }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/api/presets') && init?.method === 'POST') {
        submittedPayloads.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ id: 'pack-123', title: 'Dub Echo Pack' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 404 });
    });

    const onSubmitted = vi.fn();
    render(<SubmitPackDialog {...baseProps} onSubmitted={onSubmitted} />);

    const usernameEl = await screen.findByTestId('auth-username');
    expect(usernameEl).toHaveTextContent(/posting as\s+warm-tape-4821/i);
    expect(screen.getByTestId('auth-signed-in-bar')).toHaveTextContent('maker@example.com');
    expect(screen.queryByLabelText(/author/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(onSubmitted).toHaveBeenCalledWith('Dub Echo Pack', '/packs/pack-123');
    expect(submittedPayloads).toHaveLength(1);
    expect(submittedPayloads[0]).not.toHaveProperty('authorName');
  });
});
