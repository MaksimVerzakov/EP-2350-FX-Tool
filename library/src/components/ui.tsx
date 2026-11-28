import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { themeColor } from '../../../src/theme/tokens';

/**
 * Small building blocks shared by the library's board, cards and modals. Class strings copy the
 * FX tool's components (PresetLedger, McpPanel, AudioPlayerCompact) so both apps look the same.
 */

/** Effect-card face: white, 1px ink border, 3px 45° bevel. */
export const CARD = 'te-card-3d w-full border border-te-ink bg-te-surface p-3 flex flex-col gap-2 rounded-none';
/** Divider under a card's header row. */
export const CARD_HEADER = 'flex items-center justify-between gap-2 border-b border-te-rule pb-1.5';
/** Small field label, like TGT: / PRM: on the modulation cards. */
export const LABEL = 'block font-mono text-te-xs font-bold tracking-wider uppercase text-te-muted';
/** Inset text field, like the MCP panel's code boxes. */
export const FIELD =
  'lib-selectable w-full px-2 font-mono text-te-sm text-te-ink bg-te-field border border-te-ink/25 placeholder:text-te-muted focus:outline-none focus:border-te-accent';
/** Dark 3D action button (PLAY). */
export const BTN_DARK =
  'te-btn-3d te-btn-3d--pressable te-btn-3d--dark h-[26px] px-3.5 flex items-center justify-center gap-1.5 font-mono text-te-xs font-bold tracking-widest uppercase cursor-pointer bg-te-ink hover:bg-te-ink-hover text-white no-underline disabled:opacity-40 disabled:pointer-events-none';
/** Orange 3D action button, for the one primary action of a dialog. */
export const BTN_ACCENT =
  'te-btn-3d te-btn-3d--pressable te-btn-3d--orange h-[26px] px-3.5 flex items-center justify-center gap-1.5 font-mono text-te-xs font-bold tracking-widest uppercase cursor-pointer bg-te-accent hover:bg-te-accent-hover text-white no-underline disabled:opacity-40 disabled:pointer-events-none';
/** Light 3D button. */
export const BTN_LIGHT =
  'te-btn-3d te-btn-3d--pressable h-[26px] px-3.5 flex items-center justify-center gap-1.5 font-mono text-te-xs font-bold tracking-widest uppercase cursor-pointer bg-te-control text-te-ink hover:brightness-105 disabled:opacity-40 disabled:pointer-events-none';
/** Outlined chip (effect names), like the MIX badge. */
export const CHIP = 'text-te-xs font-mono font-bold border border-te-ink text-te-ink px-1.5 py-0.5 rounded-[1px] uppercase tracking-tight';
/** Orange chip (modulation sources), like the HNDL badge. */
export const CHIP_ACCENT = 'text-te-xs font-mono font-bold bg-te-accent text-white px-1.5 py-0.5 rounded-[1px] uppercase tracking-tight';

/** Status LED: lit orange when on. */
export const Led: React.FC<{ on: boolean }> = ({ on }) => (
  <span
    aria-hidden="true"
    className={`w-1.5 h-1.5 rounded-full border shrink-0 ${on ? 'bg-te-accent border-te-edge' : 'bg-transparent border-te-muted'}`}
  />
);

/** Orange board header bar with the 45° binder edge on the right (FX chain / MCP header). */
export const BoardHeader: React.FC<{ isTing: boolean; className?: string; children: React.ReactNode }> = ({
  isTing,
  className = '',
  children
}) => (
  <div className={`relative bg-te-header border-b border-te-ink text-white px-4 py-2 border-t border-white/25 ${className}`}>
    <div className="absolute -right-[12px] top-0 bottom-0 w-[12px] overflow-hidden pointer-events-none hidden sm:block" aria-hidden="true">
      <svg className="w-full h-full" viewBox="0 0 12 40" preserveAspectRatio="none">
        <polygon points="0,0 12,12 12,40 0,40" fill={themeColor('header-deep', isTing)} stroke={themeColor('ink-deep', isTing)} strokeWidth="1" />
      </svg>
    </div>
    {children}
  </div>
);

const isTingTheme = () =>
  typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'ting';

interface ModalFrameProps {
  /** Accessible name of the dialog. */
  label: string;
  /** Text in the orange header bar. */
  title: React.ReactNode;
  onClose: () => void;
  /** Buttons in the strip at the bottom. */
  footer?: React.ReactNode;
  /** Render the panel as a <form> (submit dialog). */
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
  maxWidthClass?: string;
  children: React.ReactNode;
}

/**
 * Dialog drawn as an FX tool board: beveled ledger card, orange header bar with a close key,
 * canvas body and a strip footer. Closes on Escape and on a click outside the board.
 */
export const ModalFrame: React.FC<ModalFrameProps> = ({
  label,
  title,
  onClose,
  footer,
  onSubmit,
  maxWidthClass = 'max-w-2xl',
  children
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isTing = isTingTheme();
  const Panel = (onSubmit ? 'form' : 'div') as 'div';
  const panelProps = onSubmit ? ({ onSubmit } as Record<string, unknown>) : {};

  return (
    <div
      className="lib-root fixed inset-0 z-50 flex items-center justify-center bg-te-ink-deep/55 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`te-bevel-frame w-full ${maxWidthClass}`}>
        <Panel
          {...panelProps}
          className="te-ledger-card w-full max-h-[calc(100vh-48px)] flex flex-col overflow-hidden relative z-10"
        >
          <BoardHeader isTing={isTing} className="flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0 flex-1">{title}</div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="te-btn-3d te-btn-3d--pressable shrink-0 w-[22px] h-[22px] mr-[3px] mb-[3px] flex items-center justify-center cursor-pointer bg-te-control text-te-ink hover:brightness-105"
            >
              <X className="w-3 h-3" />
            </button>
          </BoardHeader>

          <div className="flex-1 min-h-0 overflow-y-auto bg-te-canvas p-3 flex flex-col gap-3">{children}</div>

          {footer && (
            <div className="shrink-0 bg-te-strip border-t border-te-ink px-3 pt-2.5 pb-3 flex flex-wrap items-center justify-end gap-[10px]">
              {footer}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
};
