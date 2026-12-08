import React, { useEffect, useRef, useState } from 'react';
import { Check, Download } from 'lucide-react';

type SaveState = 'idle' | 'saving' | 'saved';

interface PackHeaderProps {
  packName: string;
  onUpdatePackName: (name: string) => void;
  onDownload: () => void;
  /** Opens the Presets Library submit form pre-filled with this pack. */
  onSubmitToLibrary: () => void;
  isDeviceConnected: boolean;
  /** The open pack differs from what the mic has. */
  hasUnsavedDeviceChanges: boolean;
  /** Resolves true when the pack was written to the mic. */
  onSaveToMic: () => Promise<boolean>;
}

/** Top row of the editor card: the pack's name and what you can do with the whole pack. */
export const PackHeader: React.FC<PackHeaderProps> = ({
  packName,
  onUpdatePackName,
  onDownload,
  onSubmitToLibrary,
  isDeviceConnected,
  hasUnsavedDeviceChanges,
  onSaveToMic
}) => {
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (savedTimer.current) clearTimeout(savedTimer.current);
  }, []);

  useEffect(() => {
    if (!isDeviceConnected) setSaveState('idle');
  }, [isDeviceConnected]);

  const canSave = isDeviceConnected && hasUnsavedDeviceChanges && saveState === 'idle';

  const handleSave = async () => {
    if (!canSave) return;
    setSaveState('saving');
    const ok = await onSaveToMic().catch(() => false);
    if (!ok) {
      setSaveState('idle');
      return;
    }
    setSaveState('saved');
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaveState('idle'), 1600);
  };

  const saveTitle = !isDeviceConnected
    ? 'Connect the mic to save this pack to it'
    : saveState === 'saved'
    ? 'Saved to the mic'
    : hasUnsavedDeviceChanges
    ? 'Save this pack to the mic (writes config.json and reloads the active preset)'
    : 'Nothing to save: the mic already has this pack';

  return (
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2" data-testid="pack-header">
      <input
        type="text"
        value={packName}
        onChange={(e) => onUpdatePackName(e.target.value.toUpperCase())}
        placeholder="PACK NAME"
        aria-label="Pack name"
        maxLength={40}
        className="h-[28px] w-full sm:w-[240px] px-2.5 bg-te-field border border-te-edge text-te-ink font-mono text-te-md font-bold tracking-wider uppercase placeholder:text-te-ink/45 focus:outline-none focus:ring-2 focus:ring-white/60"
      />
      <div className="flex items-center gap-1.5 sm:ml-auto">
        <button
          type="button"
          onClick={onDownload}
          aria-label="Download config.json"
          title="Download config.json (a zip when the pack has your own samples)"
          className="w-[28px] h-[28px] shrink-0 flex items-center justify-center border border-te-edge bg-te-surface text-te-ink hover:bg-te-face cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onSubmitToLibrary}
          title="Share this whole pack (one config.json) in the community library"
          className="h-[28px] flex-1 sm:flex-none px-2 sm:px-3 whitespace-nowrap border border-te-edge bg-te-surface text-te-ink font-mono text-te-sm font-bold uppercase tracking-wider hover:bg-te-face cursor-pointer"
        >
          Submit to library
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave}
          aria-label="Save to the mic"
          title={saveTitle}
          className="h-[28px] flex-1 sm:flex-none px-2 sm:px-3 whitespace-nowrap flex items-center justify-center gap-1.5 border border-te-edge bg-te-ink text-white font-mono text-te-sm font-bold uppercase tracking-wider hover:bg-te-ink-hover cursor-pointer disabled:cursor-not-allowed disabled:bg-te-face disabled:text-te-muted disabled:border-te-line-strong"
        >
          {saveState === 'saved' && <Check className="w-3.5 h-3.5 text-te-accent" strokeWidth={3} data-testid="saved-indicator" />}
          <span className={saveState === 'saving' ? 'animate-pulse' : ''}>Save to mic</span>
        </button>
      </div>
    </div>
  );
};
