import React, { useEffect, useRef } from 'react';
import { TEXT_MESSAGE } from '../theme/recipes';
import { Button, Dialog } from './ui';

type DeletePackDialogProps = {
  packName: string;
  /** A published pack disappears for everyone; a local one only from this browser. */
  published: boolean;
  /** The delete request is running: the dialog can't be closed or submitted again. */
  deleting?: boolean;
  /** Why the last attempt failed. */
  error?: string;
  onDelete: () => void;
  onCancel: () => void;
};

/** Asks before a pack is deleted. Focus starts on CANCEL, so a stray Enter keeps the pack. */
export const DeletePackDialog: React.FC<DeletePackDialogProps> = ({
  packName,
  published,
  deleting = false,
  error,
  onDelete,
  onCancel
}) => {
  const cancelRef = useRef<HTMLButtonElement>(null);

  // On open, and again when a failed delete re-enables the buttons
  useEffect(() => {
    if (!deleting) cancelRef.current?.focus();
  }, [deleting]);

  return (
    <Dialog
      role="alertdialog"
      title="DELETE PACK?"
      titleId="delete-pack-title"
      describedBy="delete-pack-body"
      testId="delete-pack-dialog"
      onClose={deleting ? undefined : onCancel}
    >
      <p id="delete-pack-body" className={`${TEXT_MESSAGE} break-words`}>
        <strong>{packName}</strong> will be removed from{' '}
        {published ? 'the community library for everyone' : 'this browser'}. This can&apos;t be undone.
      </p>
      {error && (
        <p role="alert" className={`${TEXT_MESSAGE} text-te-accent-deep`}>
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <Button ref={cancelRef} onClick={onCancel} disabled={deleting} className="h-[30px] px-4">
          Cancel
        </Button>
        <Button variant="accent" onClick={onDelete} disabled={deleting} className="h-[30px] px-4">
          {deleting ? 'Deleting…' : 'Delete'}
        </Button>
      </div>
    </Dialog>
  );
};
