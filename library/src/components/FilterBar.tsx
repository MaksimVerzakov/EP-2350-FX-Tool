import React from 'react';
import { Search, X } from 'lucide-react';
import { themeColor } from '../../../src/theme/tokens';
import { Led } from './ui';
import type { EntryType, SortMode } from '../api/client';

interface FilterBarProps {
  theme: 'fx' | 'ting';
  search: string;
  onSearchChange: (val: string) => void;
  type: '' | EntryType;
  onTypeChange: (val: '' | EntryType) => void;
  sort: SortMode;
  onSortChange: (val: SortMode) => void;
  /** Number of results for the current search, or null while loading. */
  resultCount: number | null;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
}

const TYPE_OPTIONS: Array<{ value: '' | EntryType; label: string }> = [
  { value: '', label: 'ALL' },
  { value: 'preset', label: 'PRESETS' },
  { value: 'pack', label: 'PACKS' }
];

/** 3D toggle button: raised when off, pressed flat when on (the FX tool's BUS 1 / BUS 2 switch). */
const Toggle: React.FC<{
  on: boolean;
  onClick: () => void;
  className?: string;
  title?: string;
  children: React.ReactNode;
}> = ({ on, onClick, className = '', title, children }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={on}
    title={title}
    className={`te-btn-3d h-[22px] px-2 flex items-center justify-center gap-1.5 font-mono text-te-xs font-bold tracking-wider uppercase cursor-pointer bg-te-control text-te-ink ${
      on ? 'te-btn-3d--pressed z-0' : 'z-10 hover:brightness-105'
    } ${className}`}
  >
    <Led on={on} />
    <span>{children}</span>
  </button>
);

/**
 * Top of the library board: the orange header bar (search + sort) and the strip under it
 * (type switch + result count), laid out like the FX chain board's header and bus strip.
 * Search covers titles, descriptions, authors and effect names, so there are no separate effect filters.
 */
export const FilterBar: React.FC<FilterBarProps> = ({
  theme,
  search,
  onSearchChange,
  type,
  onTypeChange,
  sort,
  onSortChange,
  resultCount,
  hasActiveFilters,
  onClearFilters
}) => {
  const isTing = theme === 'ting';

  return (
    <section aria-label="Filter presets" className="shrink-0">
      {/* 1. Header bar */}
      <div className="relative bg-te-header border-b border-te-ink text-white px-4 py-2 border-t border-white/25 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-4">
        <div className="absolute -right-[12px] top-0 bottom-0 w-[12px] overflow-hidden pointer-events-none hidden sm:block" aria-hidden="true">
          <svg className="w-full h-full" viewBox="0 0 12 40" preserveAspectRatio="none">
            <polygon points="0,0 12,12 12,40 0,40" fill={themeColor('header-deep', isTing)} stroke={themeColor('ink-deep', isTing)} strokeWidth="1" />
          </svg>
        </div>

        <h2 className="h-[25px] flex items-center font-mono font-bold text-te-sm tracking-wider uppercase shrink-0">
          PRESETS LIBRARY
        </h2>

        <div className="relative flex-1 min-w-0">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-white/60" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="SEARCH NAME, AUTHOR OR EFFECT..."
            aria-label="Search the library by name, author or effect"
            className="lib-selectable h-[22px] w-full bg-black/25 text-white/95 placeholder:text-white/45 pl-7 pr-7 font-mono text-te-sm tracking-wide border border-white/25 focus:outline-none focus:bg-black/50 focus:border-white [&::-webkit-search-cancel-button]:hidden"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-white/70 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Sort switch, docked like BUS 1 / BUS 2 */}
        <div className="flex items-start self-start sm:self-auto relative -top-[1.5px] pb-[3px] pr-[3px]" role="group" aria-label="Sort presets">
          <Toggle on={sort === 'popular'} onClick={() => onSortChange('popular')} className="w-[96px]" title="Most opened and downloaded first">
            MOST USED
          </Toggle>
          <Toggle on={sort === 'newest'} onClick={() => onSortChange('newest')} className="w-[78px]" title="Most recently shared first">
            NEWEST
          </Toggle>
        </div>
      </div>

      {/* 2. Strip: type switch, result count, clear */}
      <div className="bg-te-strip border-b border-te-ink px-4 pt-2.5 pb-3 flex flex-wrap items-start justify-between gap-x-5 gap-y-2">
        <div className="flex items-start relative -left-[1.5px] -top-[1.5px]" role="group" aria-label="Filter by type">
          {TYPE_OPTIONS.map((opt) => (
            <Toggle key={opt.label} on={type === opt.value} onClick={() => onTypeChange(opt.value)} className="w-[78px]">
              {opt.label}
            </Toggle>
          ))}
        </div>

        <div className="h-[22px] flex items-center gap-3 font-mono text-te-xs font-bold tracking-wider uppercase">
          <span className="te-tabular text-te-muted" aria-live="polite">
            {resultCount === null ? 'LOADING...' : `${resultCount} ${resultCount === 1 ? 'RESULT' : 'RESULTS'}`}
          </span>
          {hasActiveFilters && (
            <button type="button" onClick={onClearFilters} className="inline-flex items-center gap-1 text-te-ink hover:text-te-accent">
              <X className="h-2.5 w-2.5" />
              CLEAR
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
