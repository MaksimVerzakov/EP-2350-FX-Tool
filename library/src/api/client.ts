export type EntryType = 'preset' | 'pack';
export type SortMode = 'popular' | 'newest';
export type ModFilter = '' | 'handle' | 'shake' | 'lfo';

export interface PresetSummary {
  id: string;
  type: EntryType;
  title: string;
  description: string;
  authorName: string;
  effects: string[];
  hasHandle: boolean;
  hasShake: boolean;
  hasLfo: boolean;
  useCount: number;
  createdAt: number;
  shareHash: string;
  fxToolUrl: string;
}

export interface PresetDetail extends PresetSummary {
  config: Record<string, unknown>;
  configJson: string;
}

export interface ListPresetsResponse {
  items: PresetSummary[];
  total: number;
  limit: number;
  offset: number;
  sort: SortMode;
}

export interface ListPresetsQuery {
  q?: string;
  type?: '' | EntryType;
  effect?: string;
  mod?: ModFilter;
  sort?: SortMode;
  limit?: number;
  offset?: number;
}

export const ALL_EFFECT_FILTERS = [
  'DELAY',
  'REVERB',
  'DIST',
  'HARMONY',
  'LOWPASS',
  'HIGHPASS',
  'EQUALISER',
  'RING',
  'SSB',
  'BALANCE',
  'SAMPLE'
] as const;

export async function fetchPresets(query: ListPresetsQuery, signal?: AbortSignal): Promise<ListPresetsResponse> {
  const params = new URLSearchParams();
  if (query.q?.trim()) params.set('q', query.q.trim());
  if (query.type) params.set('type', query.type);
  if (query.effect) params.set('effect', query.effect);
  if (query.mod) params.set('mod', query.mod);
  if (query.sort) params.set('sort', query.sort);
  if (typeof query.limit === 'number') params.set('limit', String(query.limit));
  if (typeof query.offset === 'number' && query.offset > 0) params.set('offset', String(query.offset));

  const qs = params.toString();
  const res = await fetch(`/api/presets${qs ? `?${qs}` : ''}`, { signal });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error((errBody as { error?: string }).error || `Failed to load presets (HTTP ${res.status})`);
  }
  return (await res.json()) as ListPresetsResponse;
}

export async function fetchPresetDetail(id: string, signal?: AbortSignal): Promise<PresetDetail> {
  const res = await fetch(`/api/presets/${encodeURIComponent(id)}`, { signal });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error((errBody as { error?: string }).error || `Preset not found (HTTP ${res.status})`);
  }
  return (await res.json()) as PresetDetail;
}

export async function recordPresetUse(id: string): Promise<{ id: string; useCount: number; counted: boolean } | null> {
  try {
    const res = await fetch(`/api/presets/${encodeURIComponent(id)}/use`, {
      method: 'POST',
      keepalive: true
    });
    if (!res.ok) return null;
    return (await res.json()) as { id: string; useCount: number; counted: boolean };
  } catch {
    return null;
  }
}

export function downloadPresetJson(title: string, type: EntryType, configJson: string): void {
  let formatted = configJson;
  try {
    formatted = JSON.stringify(JSON.parse(configJson), null, 2);
  } catch {
    // Keep raw JSON if already formatted
  }
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'ep2350';
  const filename = type === 'pack' ? `config-${slug}.json` : `preset-${slug}.json`;
  const blob = new Blob([formatted], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatRelativeDate(epochMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - epochMs) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(epochMs).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
