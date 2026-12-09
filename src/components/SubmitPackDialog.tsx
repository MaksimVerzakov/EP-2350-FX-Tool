import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import {
  communityEntryUrl,
  fetchLibrarySubmitConfig,
  submitCommunityPack,
  type LibrarySubmitConfig
} from '../utils/communityLibrary';
import { TurnstileWidget } from './TurnstileWidget';

interface SubmitPackDialogProps {
  libraryUrl: string;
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

const FIELD =
  'w-full px-2.5 bg-te-surface border border-te-edge text-te-ink text-te-md focus:outline-none focus:ring-2 focus:ring-te-accent/60';
const LABEL = 'flex flex-col gap-1 font-mono text-te-xs font-bold uppercase tracking-wider text-te-ink';

/** Title-case a pack name for the library ("DUB ECHO" → "Dub Echo"). */
const toTitle = (name: string) => name.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()).trim();

/** Shares the open pack in the community Presets Library without leaving the editor. */
export const SubmitPackDialog: React.FC<SubmitPackDialogProps> = ({
  libraryUrl,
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
  const [description, setDescription] = useState('');
  const [config, setConfig] = useState<LibrarySubmitConfig | null>(null);
  const [configError, setConfigError] = useState('');
  const [token, setToken] = useState('');
  const [resetSignal, setResetSignal] = useState(0);
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchLibrarySubmitConfig(apiBase, ctrl.signal)
      .then(setConfig)
      .catch(() => {
        if (!ctrl.signal.aborted) setConfigError('Could not reach the library. Check your connection and try again later.');
      });
    return () => ctrl.abort();
  }, [apiBase]);

  const needsToken = !!config?.requiresTurnstile && !!config.turnstileSiteKey;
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
      onSubmitted(result.title, communityEntryUrl(libraryUrl, result.id));
      return;
    }
    // A Turnstile token works once: get a fresh one for the next try
    setToken('');
    setResetSignal((n) => n + 1);
    if (result.kind === 'exists') {
      setOutcome({
        kind: 'exists',
        title: result.existingTitle || 'this pack',
        url: communityEntryUrl(libraryUrl, result.existingId)
      });
    } else {
      setOutcome({ kind: 'error', error: result.error, details: result.details });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="submit-pack-title"
      data-testid="submit-pack-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-te-edge/15 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-[480px] pr-[5px] pb-[5px]">
        <div
          aria-hidden="true"
          className="absolute top-0 right-0 bottom-[5px] w-[5px] origin-top-left skew-y-[45deg] flex flex-col border-t border-r border-b border-te-edge"
        >
          <div className="h-[24px] bg-te-accent-deep border-b border-te-edge" />
          <div className="flex-1 bg-te-bevel" />
        </div>
        <div
          aria-hidden="true"
          className="absolute left-0 right-[5px] bottom-0 h-[5px] origin-top-left skew-x-[45deg] border-l border-b border-r border-te-edge bg-te-bevel"
        />

        <form onSubmit={handleSubmit} className="relative z-10 border border-te-edge bg-te-surface text-te-ink">
          <div className="h-[24px] bg-te-accent border-b border-te-edge flex items-center justify-center relative px-6">
            <span className="w-[11px] h-[11px] rounded-full border border-te-edge/55 absolute left-[7px] top-[6px] pointer-events-none" />
            <span id="submit-pack-title" className="font-te-medium text-te-sm tracking-wider uppercase text-white leading-none">
              SUBMIT TO LIBRARY
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute right-[5px] top-[2px] w-[18px] h-[18px] flex items-center justify-center text-white text-te-lg leading-none cursor-pointer"
            >
              ×
            </button>
          </div>

          <div className="px-5 py-4 bg-te-field flex flex-col gap-3">
            <p className="font-mono text-te-sm uppercase leading-relaxed" data-testid="submit-source">
              Shares <strong>{packName || 'this pack'}</strong> ({presetCount} presets) as one config.json in the
              community library, where anyone can find it and load it.
            </p>
            {hasOwnSamples && (
              <p className="font-mono text-te-xs uppercase leading-relaxed text-te-muted">
                Your own WAVs are not uploaded: others get the presets with their own sounds.
              </p>
            )}

            <label className={LABEL}>
              Name
              <input
                ref={titleRef}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={80}
                required
                className={`${FIELD} h-[32px]`}
              />
            </label>
            <label className={LABEL}>
              Author
              <input
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                maxLength={40}
                placeholder="Anonymous"
                className={`${FIELD} h-[32px] placeholder:text-te-muted`}
              />
            </label>
            <label className={LABEL}>
              Description
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={500}
                rows={3}
                placeholder="What does it sound like? What do the handle and shake do?"
                className={`${FIELD} py-2 resize-none placeholder:text-te-muted`}
              />
            </label>

            {configError && (
              <p role="alert" className="font-mono text-te-sm uppercase text-te-accent-deep">
                {configError}
              </p>
            )}
            {needsToken && (
              <TurnstileWidget
                siteKey={config!.turnstileSiteKey!}
                resetSignal={resetSignal}
                onToken={setToken}
              />
            )}

            {outcome.kind === 'exists' && (
              <p role="alert" className="font-mono text-te-sm uppercase leading-relaxed">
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
              <div role="alert" className="font-mono text-te-sm uppercase leading-relaxed text-te-accent-deep">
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
              <button
                type="button"
                onClick={onClose}
                className="h-[30px] px-4 border border-te-edge bg-te-surface text-te-ink font-mono text-te-sm font-bold uppercase tracking-wider hover:bg-te-face cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className="h-[30px] px-4 border border-te-edge bg-te-ink text-white font-mono text-te-sm font-bold uppercase tracking-wider hover:bg-te-ink-hover cursor-pointer disabled:cursor-not-allowed disabled:bg-te-face disabled:text-te-muted disabled:border-te-line-strong"
              >
                {outcome.kind === 'sending' ? 'Submitting…' : 'Submit'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
