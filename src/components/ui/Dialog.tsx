import React, { useEffect } from 'react';
import { DIALOG_BACKDROP, DIALOG_BODY, DIALOG_TITLE, DIALOG_TITLE_BAR } from '../../theme/recipes';
import { Plate } from './Plate';

type DialogProps = {
  /** Text in the orange title strip. */
  title: React.ReactNode;
  /** id of the title, for aria-labelledby. */
  titleId: string;
  /** `alertdialog` for questions that need an answer (no backdrop click to close). */
  role?: 'dialog' | 'alertdialog';
  /** id of the element that describes the dialog, for aria-describedby. */
  describedBy?: string;
  testId?: string;
  /** Tailwind max-width class: max-w-[420px] (default) or max-w-[480px] for forms. */
  width?: string;
  /** Escape calls it. With `closeButton`, so do the × and a click on the backdrop. */
  onClose?: () => void;
  closeButton?: boolean;
  /** Render the face as a form (a dialog that submits). */
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
  /** Extra or replacement classes for the body (default DIALOG_BODY). */
  bodyClassName?: string;
  children: React.ReactNode;
};

const SCREW = 'w-[11px] h-[11px] rounded-full border border-te-edge/55 absolute top-[6px] pointer-events-none';

/**
 * A modal on the dimmed page: a 5px extruded panel with an orange title strip and its screw heads,
 * and a te-field body. Focus the first control from the caller (a ref and useEffect).
 */
export const Dialog: React.FC<DialogProps> = ({
  title,
  titleId,
  role = 'dialog',
  describedBy,
  testId,
  width = 'max-w-[420px]',
  onClose,
  closeButton,
  onSubmit,
  bodyClassName = DIALOG_BODY,
  children
}) => {
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role={role}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={describedBy}
      data-testid={testId}
      className={DIALOG_BACKDROP}
      onMouseDown={
        closeButton && onClose
          ? (e) => {
              if (e.target === e.currentTarget) onClose();
            }
          : undefined
      }
    >
      <Plate className={width} onSubmit={onSubmit}>
        <div className={DIALOG_TITLE_BAR}>
          <span className={`${SCREW} left-[7px]`} />
          <span id={titleId} className={DIALOG_TITLE}>
            {title}
          </span>
          {closeButton && onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute right-[5px] top-[2px] w-[18px] h-[18px] flex items-center justify-center text-white text-te-lg leading-none cursor-pointer"
            >
              ×
            </button>
          ) : (
            <span className={`${SCREW} right-[7px]`} />
          )}
        </div>
        <div className={bodyClassName}>{children}</div>
      </Plate>
    </div>
  );
};
