import React from 'react';

type SegmentedProps<T extends string> = {
  /** Accessible name of the group. */
  label: string;
  options: ReadonlyArray<{ id: T; label: React.ReactNode }>;
  value: T;
  onChange: (id: T) => void;
};

/**
 * Joined 3D radio keys where one is on, like BUS 1 / BUS 2 and SAMPLE / MIC: the chosen key sits
 * pressed down with its LED lit orange (the Library's POPULAR | NEWEST sort).
 */
export function Segmented<T extends string>({ label, options, value, onChange }: SegmentedProps<T>) {
  return (
    <div className="flex" role="group" aria-label={label}>
      {options.map((o) => {
        const on = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            aria-pressed={on}
            className={`te-btn-3d h-8 px-3 flex items-center justify-center gap-1.5 font-mono text-te-sm font-bold uppercase tracking-wider cursor-pointer bg-te-control text-te-ink ${
              on ? 'te-btn-3d--pressed z-0' : 'z-10 hover:brightness-105'
            }`}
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
