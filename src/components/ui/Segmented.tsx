import React from 'react';

const SIZES = {
  /** Hardware strips (BUS 1 / BUS 2, SAMPLE / MIC): 24px keys, 9px labels. */
  sm: 'h-[24px] px-2 gap-1.5 text-te-xs tracking-wider',
  /** Under the mic drawing (SAMPLE / MIC): 26px keys like PLAY, tight so they fit beside it. */
  mic: 'h-[26px] px-[5px] gap-[3px] text-te-xs tracking-normal',
  /** Page controls next to a 32px field (Library sort): 32px keys, 10.5px labels. */
  md: 'h-8 px-3 gap-1.5 text-te-sm tracking-wider'
} as const;

type SegmentedProps<T extends string> = {
  /** Accessible name of the group. */
  label: string;
  options: ReadonlyArray<{ id: T; label: React.ReactNode; title?: string }>;
  value: T;
  onChange: (id: T) => void;
  /** sm: hardware strips. mic: beside the mic drawing. md (default): page controls. */
  size?: keyof typeof SIZES;
  /** Layout for the group (position, offsets). */
  className?: string;
  /** Width for each key, e.g. w-[78px], so the keys match. */
  itemClassName?: string;
};

/**
 * Joined 3D radio keys where one is on: BUS 1 / BUS 2, SAMPLE / MIC, the Library's POPULAR | NEWEST.
 * The chosen key sits pressed down with its LED lit orange; the others are raised with the LED off.
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  size = 'md',
  className = '',
  itemClassName = ''
}: SegmentedProps<T>) {
  return (
    <div className={`flex items-start ${className}`.trim()} role="group" aria-label={label}>
      {options.map((o) => {
        const on = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            aria-pressed={on}
            title={o.title}
            className={`te-btn-3d ${SIZES[size]} ${itemClassName} flex items-center justify-center font-mono font-bold uppercase cursor-pointer bg-te-control text-te-ink ${
              on ? 'te-btn-3d--pressed z-0' : 'z-10 hover:brightness-105'
            }`.replace(/\s+/g, ' ')}
          >
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full border shrink-0 ${on ? 'bg-te-accent border-te-edge' : 'bg-transparent border-te-muted'}`}
            />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
