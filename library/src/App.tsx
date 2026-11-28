import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import {
  fetchLibraryConfig,
  fetchPresets,
  recordPresetUse,
  type EntryType,
  type LibraryConfig,
  type ModFilter,
  type PresetDetail,
  type PresetSummary,
  type SortMode
} from './api/client';
import { FilterBar } from './components/FilterBar';
import { Header } from './components/Header';
import { PresetCard } from './components/PresetCard';
import { PresetDetailModal } from './components/PresetDetailModal';
import { SubmitPresetModal } from './components/SubmitPresetModal';

const PAGE_SIZE = 24;
const DEFAULT_FX_TOOL_URL = 'https://ep-2350-fx-tool.xam-vz.workers.dev';

function readInitialQuery() {
  const params = new URLSearchParams(window.location.search);
  const typeParam = params.get('type');
  const modParam = params.get('mod');
  const sortParam = params.get('sort');
  const rawHash = window.location.hash || '';
  const initialSubmitHash =
    rawHash.startsWith('#preset=') || rawHash.startsWith('#pack=') ? rawHash : '';

  return {
    q: params.get('q') || '',
    type: (typeParam === 'preset' || typeParam === 'pack' ? typeParam : '') as '' | EntryType,
    effect: (params.get('effect') || '').toUpperCase(),
    mod: (modParam === 'handle' || modParam === 'shake' || modParam === 'lfo' ? modParam : '') as ModFilter,
    sort: (sortParam === 'newest' ? 'newest' : 'popular') as SortMode,
    presetId: params.get('preset') || null,
    initialSubmitHash
  };
}

export const App: React.FC = () => {
  const initial = useRef(readInitialQuery()).current;

  const [theme, setTheme] = useState<'fx' | 'ting'>(() => {
    try {
      return localStorage.getItem('ep2350-library-theme') === 'ting' ? 'ting' : 'fx';
    } catch {
      return 'fx';
    }
  });

  const [search, setSearch] = useState(initial.q);
  const [debouncedSearch, setDebouncedSearch] = useState(initial.q);
  const [type, setType] = useState<'' | EntryType>(initial.type);
  const [effect, setEffect] = useState(initial.effect);
  const [mod, setMod] = useState<ModFilter>(initial.mod);
  const [sort, setSort] = useState<SortMode>(initial.sort);

  const [items, setItems] = useState<PresetSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(initial.presetId);
  const [submitModalOpen, setSubmitModalOpen] = useState(Boolean(initial.initialSubmitHash));
  const [submitPrefillUrl, setSubmitPrefillUrl] = useState(initial.initialSubmitHash);
  const [libraryConfig, setLibraryConfig] = useState<LibraryConfig>({
    fxToolUrl: DEFAULT_FX_TOOL_URL,
    turnstileSiteKey: null,
    requiresTurnstile: false
  });
  const [reloadTick, setReloadTick] = useState(0);

  // Fetch public server config (Turnstile site key + FX Tool URL)
  useEffect(() => {
    const controller = new AbortController();
    fetchLibraryConfig(controller.signal)
      .then((cfg) => setLibraryConfig(cfg))
      .catch(() => {
        // Keep defaults
      });
    return () => controller.abort();
  }, []);

  // Clear hash after consuming pre-filled #preset= / #pack= handoff from FX Tool
  useEffect(() => {
    if (initial.initialSubmitHash && window.location.hash === initial.initialSubmitHash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  }, [initial.initialSubmitHash]);

  // Sync theme to <html data-theme="...">
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('ep2350-library-theme', theme);
    } catch {
      // Ignore storage errors in private browsing
    }
  }, [theme]);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 220);
    return () => window.clearTimeout(timer);
  }, [search]);

  // Keep URL query params in sync for bookmarkable filters & deep-linked preset modal
  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedSearch.trim()) params.set('q', debouncedSearch.trim());
    if (type) params.set('type', type);
    if (effect) params.set('effect', effect);
    if (mod) params.set('mod', mod);
    if (sort !== 'popular') params.set('sort', sort);
    if (selectedPresetId) params.set('preset', selectedPresetId);
    const qs = params.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    window.history.replaceState(null, '', nextUrl);
  }, [debouncedSearch, type, effect, mod, sort, selectedPresetId]);

  // Fetch initial page whenever filters/sort change
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchPresets(
      { q: debouncedSearch, type, effect, mod, sort, limit: PAGE_SIZE, offset: 0 },
      controller.signal
    )
      .then((data) => {
        setItems(data.items);
        setTotal(data.total);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Could not load presets.');
        setLoading(false);
      });

    return () => controller.abort();
  }, [debouncedSearch, type, effect, mod, sort, reloadTick]);

  const handleLoadMore = async () => {
    if (loadingMore || items.length >= total) return;
    setLoadingMore(true);
    try {
      const data = await fetchPresets({
        q: debouncedSearch,
        type,
        effect,
        mod,
        sort,
        limit: PAGE_SIZE,
        offset: items.length
      });
      setItems((prev) => [...prev, ...data.items]);
      setTotal(data.total);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load more presets.');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleRecordUse = useCallback(async (id: string) => {
    const res = await recordPresetUse(id);
    if (res && typeof res.useCount === 'number') {
      setItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, useCount: res.useCount } : item))
      );
    }
  }, []);

  const hasActiveFilters = Boolean(search.trim() || type || effect || mod);
  const handleClearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setType('');
    setEffect('');
    setMod('');
  };

  const handleSubmitted = (created: PresetDetail) => {
    setSubmitModalOpen(false);
    setSubmitPrefillUrl('');
    setItems((prev) => [created, ...prev.filter((i) => i.id !== created.id)]);
    setTotal((t) => t + 1);
    setSelectedPresetId(created.id);
  };

  const selectedSummary = selectedPresetId
    ? items.find((i) => i.id === selectedPresetId)
    : undefined;

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'fx' ? 'ting' : 'fx'))}
        totalCount={total}
        fxToolUrl={libraryConfig.fxToolUrl}
        onSubmitHintClick={() => {
          setSubmitPrefillUrl('');
          setSubmitModalOpen(true);
        }}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 space-y-5">

        <FilterBar
          search={search}
          onSearchChange={setSearch}
          type={type}
          onTypeChange={setType}
          effect={effect}
          onEffectChange={setEffect}
          mod={mod}
          onModChange={setMod}
          sort={sort}
          onSortChange={setSort}
          hasActiveFilters={hasActiveFilters}
          onClearFilters={handleClearFilters}
        />

        {/* Status / Error */}
        {error && (
          <div className="te-plate flex items-center justify-between gap-3 border-red-700 bg-red-50 px-4 py-3 font-mono text-xs text-red-900">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {error}
            </span>
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              className="te-btn te-btn-neutral h-7 px-2.5 text-[10px]"
            >
              <RefreshCw className="h-3 w-3" />
              RETRY
            </button>
          </div>
        )}

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="te-plate h-56 animate-pulse bg-te-surface/70" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="te-plate flex flex-col items-center justify-center gap-3 py-14 text-center">
            <p className="font-te-bold text-sm uppercase text-te-ink">
              NO PRESETS MATCH YOUR FILTERS
            </p>
            <p className="max-w-md font-mono text-[11px] text-te-muted">
              Try clearing your search or effect filter to browse all community EP–2350 presets and packs.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="te-btn te-btn-accent h-8 px-4 text-[10px]"
              >
                CLEAR FILTERS
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((preset) => (
                <PresetCard
                  key={preset.id}
                  preset={preset}
                  onInspect={(p) => setSelectedPresetId(p.id)}
                  onOpenInFxTool={(p) => handleRecordUse(p.id)}
                  onEffectClick={(fx) => setEffect((cur) => (cur === fx ? '' : fx))}
                />
              ))}
            </div>

            {items.length < total && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className="te-btn te-btn-neutral h-9 px-6 text-[10.5px]"
                >
                  {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  LOAD MORE ({items.length} / {total})
                </button>
              </div>
            )}
          </>
        )}
      </main>

      <footer className="border-t border-te-edge/30 bg-te-surface/60 py-4 text-center font-mono text-[10px] text-te-muted">
        EP–2350 PRESETS LIBRARY • JSON-ONLY COMMUNITY PATCHES • BUILT FOR{' '}
        <a
          href={DEFAULT_FX_TOOL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-te-ink underline hover:text-te-accent"
        >
          EP–2350 FX TOOL
        </a>
      </footer>

      {selectedPresetId && (
        <PresetDetailModal
          presetId={selectedPresetId}
          initialSummary={selectedSummary}
          onClose={() => setSelectedPresetId(null)}
          onUseRecorded={handleRecordUse}
        />
      )}

      {submitModalOpen && (
        <SubmitPresetModal
          libraryConfig={libraryConfig}
          initialShareUrl={submitPrefillUrl}
          onClose={() => {
            setSubmitModalOpen(false);
            setSubmitPrefillUrl('');
          }}
          onSubmitted={handleSubmitted}
          onOpenExisting={(existingId) => {
            setSubmitModalOpen(false);
            setSubmitPrefillUrl('');
            setSelectedPresetId(existingId);
          }}
        />
      )}
    </div>
  );
};
