import React from 'react';
import { Flame, Clock, Search, X } from 'lucide-react';
import {
  ALL_EFFECT_FILTERS,
  type EntryType,
  type ModFilter,
  type SortMode
} from '../api/client';

interface FilterBarProps {
  search: string;
  onSearchChange: (val: string) => void;
  type: '' | EntryType;
  onTypeChange: (val: '' | EntryType) => void;
  effect: string;
  onEffectChange: (val: string) => void;
  mod: ModFilter;
  onModChange: (val: ModFilter) => void;
  sort: SortMode;
  onSortChange: (val: SortMode) => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
}

const MOD_OPTIONS: Array<{ value: ModFilter; label: string }> = [
  { value: 'handle', label: 'HANDLE' },
  { value: 'shake', label: 'SHAKE' },
  { value: 'lfo', label: 'LFO' }
];

export const FilterBar: React.FC<FilterBarProps> = ({
  search,
  onSearchChange,
  type,
  onTypeChange,
  effect,
  onEffectChange,
  mod,
  onModChange,
  sort,
  onSortChange,
  hasActiveFilters,
  onClearFilters
}) => {
  return (
    <section aria-label="Filter presets" className="te-plate p-3.5 sm:p-4">
      {/* Row 1: Search + Type segmented control + Sort toggle */}
      <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-te-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="SEARCH TITLE, DESCRIPTION, OR AUTHOR..."
            aria-label="Search presets"
            className="h-9 w-full border-[1.5px] border-te-edge bg-te-field pl-9 pr-8 font-mono text-[11px] font-semibold text-te-ink placeholder:text-te-muted focus:border-te-accent focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-te-muted hover:text-te-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Type filter */}
        <div className="flex items-center gap-1" role="group" aria-label="Filter by type">
          {(
            [
              { value: '', label: 'ALL' },
              { value: 'preset', label: 'PRESETS' },
              { value: 'pack', label: 'PACKS' }
            ] as const
          ).map((opt) => {
            const active = type === opt.value;
            return (
              <button
                key={opt.label}
                type="button"
                onClick={() => onTypeChange(opt.value)}
                className={`te-btn h-9 px-3 text-[10px] ${active ? 'te-btn-ink' : 'te-btn-neutral'}`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Sort toggle */}
        <div className="flex items-center gap-1" role="group" aria-label="Sort presets">
          <button
            type="button"
            onClick={() => onSortChange('popular')}
            className={`te-btn h-9 px-3 text-[10px] ${sort === 'popular' ? 'te-btn-accent' : 'te-btn-neutral'}`}
          >
            <Flame className="h-3 w-3" />
            MOST USED
          </button>
          <button
            type="button"
            onClick={() => onSortChange('newest')}
            className={`te-btn h-9 px-3 text-[10px] ${sort === 'newest' ? 'te-btn-accent' : 'te-btn-neutral'}`}
          >
            <Clock className="h-3 w-3" />
            NEWEST
          </button>
        </div>
      </div>

      {/* Row 2: Effect pills + Modulation pills */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-te-rule pt-3">
        <span className="mr-1 font-mono text-[9.5px] font-bold uppercase tracking-wider text-te-muted">
          FX:
        </span>
        {ALL_EFFECT_FILTERS.map((fx) => {
          const active = effect === fx;
          return (
            <button
              key={fx}
              type="button"
              onClick={() => onEffectChange(active ? '' : fx)}
              className={`border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wide transition-colors ${
                active
                  ? 'border-te-edge bg-te-accent text-white'
                  : 'border-te-line-strong bg-te-canvas text-te-ink hover:border-te-edge hover:bg-te-face-hover'
              }`}
            >
              {fx}
            </button>
          );
        })}

        <span className="ml-2 mr-1 font-mono text-[9.5px] font-bold uppercase tracking-wider text-te-muted">
          MOD:
        </span>
        {MOD_OPTIONS.map((m) => {
          const active = mod === m.value;
          return (
            <button
              key={m.value}
              type="button"
              onClick={() => onModChange(active ? '' : m.value)}
              className={`border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wide transition-colors ${
                active
                  ? 'border-te-edge bg-te-ink text-white'
                  : 'border-te-line-strong bg-te-surface text-te-ink hover:border-te-edge hover:bg-te-face-hover'
              }`}
            >
              {m.label}
            </button>
          );
        })}

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="ml-auto inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-te-accent hover:underline"
          >
            <X className="h-3 w-3" />
            CLEAR FILTERS
          </button>
        )}
      </div>
    </section>
  );
};
