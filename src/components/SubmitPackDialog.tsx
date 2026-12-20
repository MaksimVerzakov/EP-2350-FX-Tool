import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import {
  communityEntryUrl,
  fetchLibrarySubmitConfig,
  submitCommunityPack,
  type LibrarySubmitConfig
} from '../utils/communityLibrary';
import { fetchAuthMe, isCrossOriginApi, logoutAuth, type AuthUser } from '../utils/authClient';
import { LINK, TEXT_MESSAGE, TEXT_META } from '../theme/recipes';
import { AuthOtpDialog } from './AuthOtpDialog';
import { TurnstileWidget } from './TurnstileWidget';
import { Button, Dialog, TextArea, TextField } from './ui';

interface SubmitPackDialogProps {
  /** Where the community pack API lives: '' for this site's own /api. */
  apiBase: string;
  packName: string;
  presetCount: number;
  /** The pack exactly as the mic would load it. */
  configJson: string;
  /** The pack points at WAVs of its own; only config.json goes to the library. */
  hasOwnSamples: boolean;
  onClose: () => void;
  /** Called once the pack is in the library. */
  onSubmitted: (title: string, url: string) => void;
}

type Outcome =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'exists'; title: string; url: string }
  | { kind: 'error'; error: string; details: string[] };

type AuthState = 'loading' | 'signed_out' | 'signed_in';

/** Title-case a pack name for the library ("DUB ECHO" → "Dub Echo"). */
const toTitle = (name: string) => name.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()).trim();

/** Shares the open pack with the community packs without leaving the editor. */
export const SubmitPackDialog: React.FC<SubmitPackDialogProps> = ({
  apiBase,
  packName,
  presetCount,
  configJson,
  hasOwnSamples,
  onClose,
  onSubmitted
}) => {
  const [title, setTitle] = useState(() => toTitle(packName));
  const [author, setAuthor] = useState('');
  const [authorTouched, setAuthorTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [config, setConfig] = useState<LibrarySubmitConfig | null>(null);
  const [configError, setConfigError] = useState('');
  const [authState, setAuthState] = useState<AuthState>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authNotice, setAuthNotice] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [token, setToken] = useState('');
  const [resetSignal, setResetSignal] = useState(0);
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });
  const titleRef = useRef<HTMLInputElement>(null);

  const crossOrigin = isCrossOriginApi(apiBase);

  useEffect(() => {
    if (crossOrigin) {
      setAuthState('signed_out');
      return;
    }
    const ctrl = new AbortController();
    Promise.all([
      fetchLibrarySubmitConfig(apiBase, ctrl.signal),
      fetchAuthMe(apiBase, ctrl.signal).catch(() => null)
    ])
      .then(([cfg, me]) => {
        if (ctrl.signal.aborted) return;
        setConfig(cfg);
        if (me) {
          setUser(me);
          setAuthState('signed_in');
          if (!authorTouched && me.displayName) setAuthor(me.displayName);
        } else {
          setAuthState('signed_out');
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          setConfigError('Could not reach the library. Check your connection and try again later.');
          setAuthState('signed_out');
        }
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase, crossOrigin]);

  useEffect(() => {
    if (authState === 'signed_in') {
      titleRef.current?.focus();
    }
  }, [authState]);

  const handleAuthenticated = (signedInUser: AuthUser) => {
    setUser(signedInUser);
    setAuthNotice('');
    setAuthState('signed_in');
    setOutcome({ kind: 'idle' });
    if (!authorTouched && signedInUser.displayName) {
      setAuthor(signedInUser.displayName);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    await logoutAuth(apiBase);
    setSigningOut(false);
    setUser(null);
    setAuthNotice('');
    setOutcome({ kind: 'idle' });
    setAuthState('signed_out');
  };

  if (crossOrigin) {
    const targetUrl = `${apiBase.replace(/\/+$/, '')}/editor`;
    return (
      <Dialog
        title="SIGN IN TO SUBMIT"
        titleId="submit-pack-title"
        testId="submit-pack-dialog"
        width="max-w-[480px]"
        onClose={onClose}
        closeButton
      >
        <p className={TEXT_MESSAGE}>
          Signing in to submit packs is available directly on{' '}
          <a href={targetUrl} target="_blank" rel="noopener noreferrer" className={`${LINK} font-bold inline-flex items-center gap-1`}>
            ep2350.fans <ExternalLink className="w-3 h-3" />
          </a>
          .
        </p>
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose} className="h-[30px] px-4">
            Close
          </Button>
        </div>
      </Dialog>
    );
  }

  if (authState === 'loading') {
    return (
      <Dialog
        title="SUBMIT TO LIBRARY"
        titleId="submit-pack-title"
        testId="submit-pack-dialog"
        width="max-w-[480px]"
        onClose={onClose}
        closeButton
      >
        <p className={TEXT_META}>Checking sign-in…</p>
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose} className="h-[30px] px-4">
            Cancel
          </Button>
        </div>
      </Dialog>
    );
  }

  if (configError) {
    return (
      <Dialog
        title="SUBMIT TO LIBRARY"
        titleId="submit-pack-title"
        testId="submit-pack-dialog"
        width="max-w-[480px]"
        onClose={onClose}
        closeButton
      >
        <p role="alert" className={`${TEXT_MESSAGE} text-te-accent-deep`}>
          {configError}
        </p>
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose} className="h-[30px] px-4">
            Close
          </Button>
        </div>
      </Dialog>
    );
  }

  if (config && !config.authConfigured) {
    return (
      <Dialog
        title="SUBMIT TO LIBRARY"
        titleId="submit-pack-title"
        testId="submit-pack-dialog"
        width="max-w-[480px]"
        onClose={onClose}
        closeButton
      >
        <p role="alert" data-testid="auth-unconfigured" className={`${TEXT_MESSAGE} text-te-accent-deep`}>
          Pack submissions are temporarily unavailable because sign-in is not configured on the server. Please try again
          later.
        </p>
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose} className="h-[30px] px-4">
            Close
          </Button>
        </div>
      </Dialog>
    );
  }

  if (authState === 'signed_out' || !user) {
    return (
      <AuthOtpDialog
        apiBase={apiBase}
        turnstileSiteKey={config?.turnstileSiteKey ?? null}
        requiresTurnstile={!!config?.requiresTurnstile}
        notice={authNotice}
        onClose={onClose}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const needsToken = !!config?.requiresTurnstileForSubmit && !!config.turnstileSiteKey;
  const canSubmit =
    !!config && title.trim().length > 0 && (!needsToken || token.length > 0) && outcome.kind !== 'sending';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setOutcome({ kind: 'sending' });
    const result = await submitCommunityPack(apiBase, {
      title: title.trim(),
      description: description.trim() || undefined,
      authorName: author.trim() || undefined,
      configJson,
      turnstileToken: token || undefined
    });
    if (result.ok) {
      onSubmitted(result.title, communityEntryUrl(apiBase, result.id));
      return;
    }
    if (result.kind === 'unauthorized') {
      setUser(null);
      setAuthNotice('Your session expired. Sign in again to submit.');
      setOutcome({ kind: 'idle' });
      setAuthState('signed_out');
      return;
    }
    // A Turnstile token works once: get a fresh one for the next try
    setToken('');
    setResetSignal((n) => n + 1);
    if (result.kind === 'exists') {
      setOutcome({
        kind: 'exists',
        title: result.existingTitle || 'this pack',
        url: communityEntryUrl(apiBase, result.existingId)
      });
    } else {
      setOutcome({ kind: 'error', error: result.error, details: result.details });
    }
  };

  return (
    <Dialog
      title="SUBMIT TO LIBRARY"
      titleId="submit-pack-title"
      testId="submit-pack-dialog"
      width="max-w-[480px]"
      onClose={onClose}
      closeButton
      onSubmit={handleSubmit}
    >
      <div
        data-testid="auth-signed-in-bar"
        className="flex items-center justify-between gap-2 px-2.5 py-2 border border-te-rule bg-te-surface"
      >
        <span className={`${TEXT_META} truncate`}>
          Signed in as <strong className="text-te-ink normal-case">{user.email}</strong>
        </span>
        <Button onClick={() => void handleSignOut()} disabled={signingOut} className="h-[30px] px-3 shrink-0">
          {signingOut ? 'Signing out…' : 'Sign out'}
        </Button>
      </div>

      <p className={TEXT_MESSAGE} data-testid="submit-source">
        Shares <strong>{packName || 'this pack'}</strong> ({presetCount} presets) as one config.json in the
        community library, where anyone can find it and load it.
      </p>
      {hasOwnSamples && (
        <p className="font-mono text-te-xs uppercase leading-relaxed text-te-muted">
          Your own WAVs are not uploaded: others get the presets with their own sounds.
        </p>
      )}

      <TextField
        label="Name"
        ref={titleRef}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={80}
        required
      />
      <TextField
        label="Author"
        value={author}
        onChange={(e) => {
          setAuthorTouched(true);
          setAuthor(e.target.value);
        }}
        maxLength={40}
        placeholder="Anonymous"
      />
      <TextArea
        label="Description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        maxLength={500}
        rows={3}
        placeholder="What does it sound like? What do the handle and shake do?"
      />

      {needsToken && (
        <TurnstileWidget
          siteKey={config!.turnstileSiteKey!}
          resetSignal={resetSignal}
          onToken={setToken}
        />
      )}

      {outcome.kind === 'exists' && (
        <p role="alert" className={TEXT_MESSAGE}>
          This exact pack is already in the library as{' '}
          <a
            href={outcome.url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold underline underline-offset-2 hover:text-te-accent inline-flex items-center gap-1"
          >
            {outcome.title} <ExternalLink className="w-3 h-3" />
          </a>
          .
        </p>
      )}
      {outcome.kind === 'error' && (
        <div role="alert" className={`${TEXT_MESSAGE} text-te-accent-deep`}>
          <p>{outcome.error}</p>
          {outcome.details.length > 0 && (
            <ul className="list-disc pl-4">
              {outcome.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button onClick={onClose} className="h-[30px] px-4">
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={!canSubmit} className="h-[30px] px-4">
          {outcome.kind === 'sending' ? 'Submitting…' : 'Submit'}
        </Button>
      </div>
    </Dialog>
  );
};
