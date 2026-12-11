import React from 'react';

type SegmentedProps<T extends string> = {
  /** Accessible name of the group. */
  label: string;
  options: ReadonlyArray<{ id: T; label: React.ReactNode }>;
  value: T;
  onChange: (id: T) => void;
};

/** Joined flat buttons where one is on (the Library's POPULAR | NEWEST sort). */
export function Segmented<T extends string>({ label, options, value, onChange }: SegmentedProps<T>) {
  return (
    <div className="flex" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={`h-8 px-3 border border-te-edge -ml-px first:ml-0 font-mono text-te-sm font-bold uppercase tracking-wider cursor-pointer ${
            value === o.id ? 'bg-te-ink text-white' : 'bg-te-surface text-te-ink hover:bg-te-face'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
