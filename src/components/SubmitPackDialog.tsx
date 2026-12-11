import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import {
  communityEntryUrl,
  fetchLibrarySubmitConfig,
  submitCommunityPack,
  type LibrarySubmitConfig
} from '../utils/communityLibrary';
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
  const [description, setDescription] = useState('');
  const [config, setConfig] = useState<LibrarySubmitConfig | null>(null);
  const [configError, setConfigError] = useState('');
  const [token, setToken] = useState('');
  const [resetSignal, setResetSignal] = useState(0);
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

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
      onSubmitted(result.title, communityEntryUrl(apiBase, result.id));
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
      <p className="font-mono text-te-sm uppercase leading-relaxed" data-testid="submit-source">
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
        onChange={(e) => setAuthor(e.target.value)}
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
