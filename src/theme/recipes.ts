/**
 * Class recipes: the exact Tailwind class strings for the app's recurring parts. Import these
 * instead of writing new class strings, so new screens look like the existing ones. See DESIGN.md
 * for when to use which, and how the parts fit together.
 *
 * Each recipe sets look, not size. Add the size where it is used (`${BTN_PRIMARY} h-[30px] px-4`).
 * Only te-* colour tokens (src/theme/tokens.ts) and the text-te-* sizes (tailwind.config.js) appear here.
 */

// ── Blocks: the big outlined panels on the grid (LIBRARY, EDITOR, SAMPLES, HELP) ──────────────
/** Outer wrapper: the 5px 45° extruded frame. Holds exactly one BLOCK_CARD. */
export const BLOCK = 'te-bevel-frame w-full';
/** The block's face, inside BLOCK. */
export const BLOCK_CARD = 'te-ledger-card w-full flex flex-col relative z-10';
/** A plainer face, inside BLOCK: always outlined in te-edge (the guide's contents and sections). */
export const BLOCK_PANEL = 'relative z-10 bg-te-surface border border-te-edge';
/** Header bar along the block's top: green in TING, orange in FX. Holds BLOCK_TITLE and header buttons. */
export const BLOCK_HEADER = 'bg-te-header border-b border-te-edge px-3 py-2 flex flex-wrap items-center gap-2';
/** The block's title (an h1 for a page). */
export const BLOCK_TITLE = 'font-mono text-te-md font-bold uppercase tracking-wider text-white mr-auto';
/** Numbered section plate inside a page (the guide's sections). */
export const SECTION_PLATE = 'flex items-center gap-2 bg-te-accent text-white px-3 py-1.5 font-mono text-te-sm font-bold uppercase tracking-wider';

// ── Cards: the smaller 3px extruded tiles inside a block (packs, effects, guide cards) ───────
export const CARD = 'te-card-3d w-full border border-te-ink bg-te-surface p-3 flex flex-col gap-2 relative rounded-none';
/** Card and empty-state titles. */
export const CARD_TITLE = 'font-te-bold text-te-md uppercase tracking-tight';

// ── Text ──────────────────────────────────────────────────────────────────────────────────
/** Prose: descriptions, explanations (TechnoType body face). */
export const TEXT_BODY = 'text-te-md leading-snug text-te-ink';
/** Secondary prose. */
export const TEXT_MUTED = 'text-te-md leading-snug text-te-ink/80';
/** Meta lines, counts, small print: uppercase mono. */
export const TEXT_META = 'font-mono text-te-xs uppercase tracking-wide text-te-muted';
/** Messages in dialogs and empty states: uppercase mono. */
export const TEXT_MESSAGE = 'font-mono text-te-sm uppercase leading-relaxed';
export const LINK = 'underline underline-offset-2 hover:text-te-accent-deep';
/** Small outlined label chip; add bg-te-surface text-te-ink, or bg-te-accent text-white for emphasis. */
export const TAG = 'inline-block px-1.5 py-px border border-te-edge font-mono text-te-xs font-bold uppercase tracking-wider';
/** Inline code, URLs and file names. */
export const CODE = 'font-mono text-te-xs bg-te-field border border-te-rule px-1 normal-case tracking-normal break-words';

// ── Buttons: 3D keys with a 3px 45° bevel that press in, in block headers, cards and dialogs.
// Size: h-8 px-3 (header, card) or h-[30px] px-4 (dialog). Same family as the hardware keys below.
const BTN = 'te-btn-3d te-btn-3d--pressable font-mono text-te-sm font-bold uppercase tracking-wider cursor-pointer';
/** The main action: a dark key. */
export const BTN_PRIMARY = `${BTN} te-btn-3d--dark bg-te-ink text-white hover:bg-te-ink-hover`;
/** Secondary actions (Cancel, Import): a light key. */
export const BTN_SECONDARY = `${BTN} bg-te-control text-te-ink hover:brightness-105`;
/** Actions that touch the mic or replace data (SAVE TO MIC, REPLACE): an orange key. */
export const BTN_ACCENT = `${BTN} te-btn-3d--orange bg-te-accent text-white hover:bg-te-accent-hover`;
/** Add to any button that can be disabled: a grey key that stays up and doesn't press. */
export const BTN_DISABLED = 'disabled:cursor-not-allowed disabled:bg-te-face disabled:text-te-muted disabled:hover:brightness-100';

// ── 3D buttons: the hardware-style keys on the FX card and the mic. Size: h-[22px] px-2 (small), h-[26px] (mic) ──
/** Light key. */
export const KEY = 'te-btn-3d te-btn-3d--pressable flex items-center justify-center gap-1 font-mono text-te-xs font-bold tracking-wider uppercase cursor-pointer bg-te-control text-te-ink hover:brightness-105 disabled:opacity-35 disabled:pointer-events-none';
/** Dark key (PLAY). */
export const KEY_DARK = 'te-btn-3d te-btn-3d--pressable te-btn-3d--dark flex items-center justify-center gap-1.5 font-mono text-te-xs font-bold tracking-widest uppercase cursor-pointer bg-te-ink hover:bg-te-ink-hover text-white disabled:opacity-35 disabled:pointer-events-none';
/** Orange key: PLAY while it plays (latched as STOP). */
export const KEY_ACCENT = 'te-btn-3d te-btn-3d--pressable te-btn-3d--orange flex items-center justify-center gap-1.5 font-mono text-te-xs font-bold tracking-widest uppercase cursor-pointer bg-te-accent hover:bg-te-accent-hover text-white disabled:opacity-35 disabled:pointer-events-none';
/** A key drawn as a label, not a control (the guide's step numbers): add w-[22px] h-[22px]. */
export const KEY_CAP = 'te-btn-3d flex items-center justify-center font-mono text-te-xs font-bold bg-te-control text-te-ink';
/** Square icon key (arrows): add w-[22px] h-[22px]. */
export const KEY_ICON = 'te-btn-3d te-btn-3d--pressable flex items-center justify-center cursor-pointer z-10 hover:brightness-105 bg-te-control text-te-ink disabled:opacity-35 disabled:pointer-events-none';

// ── Forms ───────────────────────────────────────────────────────────────────────────────────
/** A label wrapping its field: the name above, the field below. */
export const FIELD_LABEL = 'flex flex-col gap-1 font-mono text-te-xs font-bold uppercase tracking-wider text-te-ink';
/** Text input / textarea. Size: h-[32px] (input) or py-2 (textarea). */
export const FIELD = 'w-full px-2.5 bg-te-surface border border-te-edge text-te-ink text-te-md focus:outline-none focus:ring-2 focus:ring-te-accent/60';

// ── Dialogs (structure: see SubmitPackDialog.tsx) ───────────────────────────────────────────
/** Full-screen backdrop. */
export const DIALOG_BACKDROP = 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-te-edge/15 backdrop-blur-[1px]';
/** 24px orange title strip with the two screw heads. */
export const DIALOG_TITLE_BAR = 'h-[24px] bg-te-accent border-b border-te-edge flex items-center justify-center relative px-6';
export const DIALOG_TITLE = 'font-te-medium text-te-sm tracking-wider uppercase text-white leading-none';
/** Dialog content area. */
export const DIALOG_BODY = 'px-5 py-4 bg-te-field flex flex-col gap-3';
