import React, { useEffect, useRef } from 'react';
import { Button, Dialog } from './ui';

interface PackConflictDialogProps {
  /** Name shared by the incoming pack and the existing YOUR PACKS entry. */
  packName: string;
  /** Name the copy will get if the user picks SAVE AS COPY. */
  copyName: string;
  onReplace: () => void;
  onSaveAsCopy: () => void;
  onCancel: () => void;
}

/**
 * Asked when a pack from a link has the same name as one in YOUR PACKS but different contents
 * (e.g. an AI assistant re-sent a fixed version): replace the stored pack or keep both.
 */
export const PackConflictDialog: React.FC<PackConflictDialogProps> = ({
  packName,
  copyName,
  onReplace,
  onSaveAsCopy,
  onCancel
}) => {
  const replaceRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    replaceRef.current?.focus();
  }, []);

  return (
    <Dialog
      role="alertdialog"
      title="PACK ALREADY IN YOUR PACKS"
      titleId="pack-conflict-title"
      describedBy="pack-conflict-body"
      testId="pack-conflict-dialog"
      onClose={onCancel}
      bodyClassName="px-6 py-5 bg-te-field flex flex-col gap-4"
    >
      <p id="pack-conflict-body" className="font-mono text-te-sm uppercase leading-relaxed">
        YOU ALREADY HAVE A PACK NAMED <strong>{packName}</strong>. THE ONE FROM THIS LINK IS DIFFERENT.
      </p>
      <div className="flex flex-col sm:flex-row gap-2">
        <Button ref={replaceRef} variant="accent" onClick={onReplace} className="flex-1 h-[30px] px-3">
          REPLACE
        </Button>
        <Button
          variant="primary"
          onClick={onSaveAsCopy}
          className="flex-1 h-[30px] px-3"
          title={`Keep both. The new one is saved as ${copyName}`}
        >
          SAVE AS COPY
        </Button>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-te-xs uppercase text-te-muted truncate">COPY WILL BE NAMED {copyName}</span>
        <button
          type="button"
          onClick={onCancel}
          className="font-mono text-te-xs font-bold uppercase tracking-wider text-te-muted hover:text-te-accent cursor-pointer shrink-0"
        >
          CANCEL
        </button>
      </div>
    </Dialog>
  );
};
