import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { PackConfig } from '../types/config';
import { serializeToConfigJson } from '../utils/serializer';
import { customSampleSlots } from '../utils/samples';
import {
  communityEntryUrl,
  updateCommunityPack,
  type CommunityPack
} from '../utils/communityLibrary';
import { FIELD, FIELD_LABEL, TEXT_MESSAGE } from '../theme/recipes';
import { Button, Dialog, TextArea, TextField } from './ui';

export interface LocalPackOption {
  id: string;
  pack: PackConfig;
}

interface EditCommunityPackDialogProps {
  apiBase: string;
  entry: CommunityPack;
  /** Packs in YOUR PACKS that can optionally replace this published pack's presets. */
  localPacks: LocalPackOption[];
  onClose: () => void;
  onSaved: (updated: CommunityPack) => void;
  onUnauthorized: () => void;
}

type Outcome =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'exists'; title: string; url: string }
  | { kind: 'error'; error: string; details: string[] };

/** Edit the title, description, or presets of a published community pack owned by the signed-in user. */
export const EditCommunityPackDialog: React.FC<EditCommunityPackDialogProps> = ({
  apiBase,
  entry,
  localPacks,
  onClose,
  onSaved,
  onUnauthorized
}) => {
  const [title, setTitle] = useState(entry.title);
  const [description, setDescription] = useState(entry.description);
  const [selectedLocalId, setSelectedLocalId] = useState('');
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  const chosenLocal = selectedLocalId ? localPacks.find((p) => p.id === selectedLocalId) : undefined;
  const chosenHasOwnSamples = chosenLocal ? customSampleSlots(chosenLocal.pack).length > 0 : false;
  const canSave = title.trim().length > 0 && outcome.kind !== 'saving';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setOutcome({ kind: 'saving' });

    const result = await updateCommunityPack(apiBase, entry.id, {
      title: title.trim(),
      description: description.trim(),
      ...(chosenLocal ? { configJson: serializeToConfigJson(chosenLocal.pack) } : {})
    });

    if (result.ok) {
      onSaved(result.pack);
      return;
    }
    if (result.kind === 'unauthorized') {
      onUnauthorized();
      return;
    }
    if (result.kind === 'exists') {
      setOutcome({
        kind: 'exists',
        title: result.existingTitle || 'another pack',
        url: communityEntryUrl(apiBase, result.existingId)
      });
      return;
    }
    setOutcome({
      kind: 'error',
      error: result.error,
      details: result.kind === 'error' ? result.details : []
    });
  };

  return (
    <Dialog
      title="EDIT PUBLISHED PACK"
      titleId="edit-community-pack-title"
      testId="edit-community-pack-dialog"
      width="max-w-[480px]"
      onClose={onClose}
      closeButton
      onSubmit={handleSubmit}
    >
      <p className={TEXT_MESSAGE}>
        Updates <strong>{entry.title}</strong> in the community library. Published as{' '}
        <strong className="normal-case">{entry.authorName}</strong>.
      </p>

      <TextField
        label="Name"
        ref={titleRef}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={80}
        required
      />

      <TextArea
        label="Description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        maxLength={500}
        rows={3}
        placeholder="What does it sound like? What do the handle and shake do?"
      />

      {localPacks.length > 0 && (
        <label className={FIELD_LABEL}>
          Presets (optional)
          <select
            aria-label="Presets"
            value={selectedLocalId}
            onChange={(e) => setSelectedLocalId(e.target.value)}
            className={`${FIELD} h-[32px]`}
          >
            <option value="">Keep current published presets ({entry.pack.presets.length})</option>
            {localPacks.map((opt) => (
              <option key={opt.id} value={opt.id}>
                Replace with &ldquo;{opt.pack.name || 'UNTITLED PACK'}&rdquo; ({opt.pack.presets.length} presets)
              </option>
            ))}
          </select>
        </label>
      )}

      {chosenHasOwnSamples && (
        <p className="font-mono text-te-xs uppercase leading-relaxed text-te-muted">
          Your own WAVs are not uploaded: others get the presets with their own sounds.
        </p>
      )}

      {outcome.kind === 'exists' && (
        <p role="alert" className={TEXT_MESSAGE}>
          Another pack with these exact presets is already in the library as{' '}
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
        <Button type="submit" variant="primary" disabled={!canSave} className="h-[30px] px-4">
          {outcome.kind === 'saving' ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </Dialog>
  );
};
