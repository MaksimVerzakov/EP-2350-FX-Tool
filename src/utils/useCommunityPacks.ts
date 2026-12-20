import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchCommunityPacks, type CommunityPack, type CommunitySort } from './communityLibrary';

const PAGE_SIZE = 24;

export type CommunityStatus = 'loading' | 'ready' | 'error';

/** Community packs (ep2350.fans/api): search, sort and paging. Loads when first used. */
export function useCommunityPacks(baseUrl: string) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sort, setSort] = useState<CommunitySort>('popular');
  const [items, setItems] = useState<CommunityPack[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<CommunityStatus>('loading');
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query), 300);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStatus('loading');
    fetchCommunityPacks(baseUrl, { q: debouncedQuery, sort, limit: PAGE_SIZE }, ctrl.signal)
      .then((page) => {
        setItems(page.items);
        setTotal(page.total);
        setStatus('ready');
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setError(e instanceof Error ? e.message : 'Could not load the library.');
        setStatus('error');
      });
    return () => ctrl.abort();
  }, [baseUrl, debouncedQuery, sort, reloadKey]);

  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    try {
      // Offsets count the library's own rows, seeded official packs included
      const page = await fetchCommunityPacks(baseUrl, { q: debouncedQuery, sort, limit: PAGE_SIZE, offset: items.length });
      setItems((prev) => [...prev, ...page.items.filter((p) => !prev.some((q) => q.id === p.id))]);
    } catch {
      // Keep what is shown; the button stays for another try
    } finally {
      setLoadingMore(false);
    }
  }, [baseUrl, debouncedQuery, sort, items.length]);

  const updateItem = useCallback((updated: CommunityPack) => {
    setItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => {
      const existed = prev.some((item) => item.id === id);
      if (existed) setTotal((t) => Math.max(0, t - 1));
      return prev.filter((item) => item.id !== id);
    });
  }, []);

  return {
    query,
    setQuery,
    sort,
    setSort,
    items,
    total,
    status,
    error,
    hasMore: status === 'ready' && items.length < total,
    loadingMore,
    loadMore,
    updateItem,
    removeItem,
    retry: () => setReloadKey((k) => k + 1)
  };
}
