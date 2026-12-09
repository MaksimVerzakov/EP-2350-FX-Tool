import React, { useRef, useState } from 'react';
import { Download, ExternalLink, Plus, Search, Trash2, Upload } from 'lucide-react';
import type { PackConfig } from '../types/config';
import type { PackSelection } from '../utils/userPacks';
import type { CommunityPack, CommunitySort } from '../utils/communityLibrary';
import { useCommunityPacks } from '../utils/useCommunityPacks';

/** Where a card's pack comes from: this browser, TE, the mic, or the community library. */
export type LibraryCardRef = PackSelection | { kind: 'community'; id: string };

/** One pack shown as a card in the Library. */
export interface LibraryCard {
  /** Stable key, also used in test ids. */
  key: string;
  ref: LibraryCardRef;
  pack: PackConfig;
  /** Card title when it differs from the pack's name (library entries have their own title). */
  title?: string;
  /** A sentence about the pack, shown under the meta line. */
  description?: string;
  /** Line under the title, e.g. "BY TEENAGE ENGINEERING". */
  meta: string;
  /** Tag next to the title, e.g. "ON THE MIC". */
  badge?: string;
  /** The pack already is on the mic: no SAVE TO MIC button. */
  onMic?: boolean;
  /** Shown only for YOUR PACKS entries. */
  deletable?: boolean;
}

interface LibraryViewProps {
  yours: LibraryCard[];
  official: LibraryCard[];
  isDeviceConnected: boolean;
  libraryUrl: string;
  /** Where the community pack API lives: '' for this site's own /api. */
  apiBase: string;
  /** Builds a card for a community pack (the app knows how to label it). */
  toCommunityCard: (entry: CommunityPack) => LibraryCard;
  onOpen: (card: LibraryCard) => void;
  onSaveToMic: (card: LibraryCard) => void;
  onDownload: (card: LibraryCard) => void;
  onDelete: (card: LibraryCard) => void;
  onImportJson: (json: string) => void;
  onCreateNewPack: () => void;
}

const SectionTitle: React.FC<{ title: string; note?: string }> = ({ title, note }) => (
  <h2 className="font-mono text-te-sm font-bold uppercase tracking-wider text-te-accent-deep">
    {title}
    {note && <span className="font-normal text-te-muted"> · {note}</span>}
  </h2>
);

const PackCard: React.FC<{
  card: LibraryCard;
  isDeviceConnected: boolean;
  onOpen: () => void;
  onSaveToMic: () => void;
  onDownload: () => void;
  onDelete: () => void;
}> = ({ card, isDeviceConnected, onOpen, onSaveToMic, onDownload, onDelete }) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const name = card.title || card.pack.name || 'UNTITLED PACK';
  const presets = [...card.pack.presets].sort((a, b) => a.pos - b.pos);
  return (
    <article
      className={`te-card-3d border border-te-ink bg-te-surface p-3 flex flex-col gap-2.5 ${card.onMic ? 'outline outline-2 outline-offset-2 outline-te-accent' : ''}`}
      data-testid={`pack-card-${card.key}`}
    >
      <div className="flex flex-col gap-0.5">
        <div className="flex items-start gap-2">
          <h3 className="flex-1 min-w-0 font-mono text-te-md font-bold uppercase tracking-wide text-te-ink break-words">{name}</h3>
          {card.badge && (
            <span className="shrink-0 font-mono text-te-xs font-bold uppercase px-1.5 py-0.5 border border-te-edge bg-te-accent text-te-edge">
              {card.badge}
            </span>
          )}
        </div>
        <span className="font-mono text-te-xs uppercase tracking-wide text-te-muted">{card.meta}</span>
        {card.description && <p className="mt-1 text-te-md leading-snug text-te-ink line-clamp-2">{card.description}</p>}
      </div>

      <ol className="flex flex-col border-t border-te-rule" aria-label={`Presets in ${name}`}>
        {presets.map((p) => (
          <li key={p.pos} className="flex gap-2 py-1.5 border-b border-te-rule">
            <span className="w-[18px] shrink-0 font-mono text-te-xs font-bold text-te-accent">{`0${p.pos + 1}`}</span>
            <span className="flex flex-col min-w-0">
              <span className="font-mono text-te-sm font-bold uppercase text-te-ink truncate">{p.name || `PRESET ${p.pos + 1}`}</span>
              {p.comment && <span className="text-te-md leading-snug text-te-ink/80">{p.comment}</span>}
            </span>
          </li>
        ))}
      </ol>

      <div className="mt-auto flex items-center gap-1.5">
        <button
          type="button"
          onClick={onOpen}
          className="flex-1 h-8 bg-te-ink text-white font-mono text-te-sm font-bold uppercase tracking-wider hover:bg-te-ink-hover cursor-pointer"
        >
          View in editor
        </button>
        {!card.onMic && (
          <button
            type="button"
            onClick={onSaveToMic}
            disabled={!isDeviceConnected}
            title={isDeviceConnected ? 'Write this pack to the mic' : 'Connect the mic to save this pack to it'}
            className="flex-1 h-8 border border-te-edge bg-te-accent text-white font-mono text-te-sm font-bold uppercase tracking-wider hover:bg-te-accent-hover cursor-pointer disabled:cursor-not-allowed disabled:bg-te-face disabled:text-te-muted disabled:border-te-line-strong"
          >
            Save to mic
          </button>
        )}
        <button
          type="button"
          onClick={onDownload}
          aria-label={`Download ${name}`}
          title="Download config.json"
          className="w-8 h-8 shrink-0 flex items-center justify-center border border-te-edge bg-te-surface text-te-ink hover:bg-te-face cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
        </button>
        {card.deletable &&
          (confirmDelete ? (
            <button
              type="button"
              onClick={onDelete}
              onBlur={() => setConfirmDelete(false)}
              aria-label={`Confirm delete ${name}`}
              className="h-8 px-2 shrink-0 border border-te-edge bg-te-ink text-white font-mono text-te-xs font-bold uppercase cursor-pointer"
            >
              Delete?
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete ${name}`}
              title="Delete from this browser"
              className="w-8 h-8 shrink-0 flex items-center justify-center border border-te-line-strong bg-te-surface text-te-muted hover:text-te-ink cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          ))}
      </div>
    </article>
  );
};

const SORTS: Array<{ id: CommunitySort; label: string }> = [
  { id: 'popular', label: 'Popular' },
  { id: 'newest', label: 'Newest' }
];

const CommunitySection: React.FC<{
  libraryUrl: string;
  /** Where the community pack API lives: '' for this site's own /api. */
  apiBase: string;
  toCard: LibraryViewProps['toCommunityCard'];
  renderGrid: (cards: LibraryCard[]) => React.ReactNode;
}> = ({ libraryUrl, apiBase, toCard, renderGrid }) => {
  const c = useCommunityPacks(apiBase);
  const message = (text: string) => <p className="font-mono text-te-sm uppercase text-te-muted">{text}</p>;
  return (
    <section className="flex flex-col gap-3" data-testid="community-packs">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <SectionTitle title="Community packs" note="from the Presets Library" />
        </div>
        <label className="h-8 w-full sm:w-[220px] flex items-center gap-1.5 px-2 border border-te-edge bg-te-field">
          <Search className="w-3.5 h-3.5 text-te-muted shrink-0" />
          <input
            type="search"
            value={c.query}
            onChange={(e) => c.setQuery(e.target.value)}
            placeholder="Search packs, effects, authors"
            aria-label="Search community packs"
            className="flex-1 min-w-0 bg-transparent font-mono text-te-sm text-te-ink placeholder:text-te-muted focus:outline-none"
          />
        </label>
        <div className="flex" role="group" aria-label="Sort community packs">
          {SORTS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => c.setSort(s.id)}
              aria-pressed={c.sort === s.id}
              className={`h-8 px-3 border border-te-edge -ml-px first:ml-0 font-mono text-te-sm font-bold uppercase tracking-wider cursor-pointer ${
                c.sort === s.id ? 'bg-te-ink text-white' : 'bg-te-surface text-te-ink hover:bg-te-face'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <a
          href={libraryUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Open the Presets Library website"
          className="h-8 px-2 flex items-center gap-1 font-mono text-te-sm font-bold uppercase tracking-wider text-te-ink underline underline-offset-2 hover:text-te-accent"
        >
          Website <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {c.status === 'loading' && message('Loading community packs…')}
      {c.status === 'error' && (
        <div className="flex flex-wrap items-center gap-3">
          {message(c.error || 'Could not load the library.')}
          <button
            type="button"
            onClick={c.retry}
            className="h-8 px-3 border border-te-edge bg-te-surface text-te-ink font-mono text-te-sm font-bold uppercase tracking-wider hover:bg-te-face cursor-pointer"
          >
            Try again
          </button>
        </div>
      )}
      {c.status === 'ready' &&
        (c.items.length === 0
          ? message(
              c.query.trim()
                ? 'No community packs match this search.'
                : 'No community packs yet. Open a pack in the editor and press SUBMIT TO LIBRARY to share the first one.'
            )
          : renderGrid(c.items.map(toCard)))}
      {c.hasMore && (
        <button
          type="button"
          onClick={() => void c.loadMore()}
          disabled={c.loadingMore}
          className="self-center h-8 px-4 border border-te-edge bg-te-surface text-te-ink font-mono text-te-sm font-bold uppercase tracking-wider hover:bg-te-face cursor-pointer disabled:cursor-wait disabled:text-te-muted"
        >
          {c.loadingMore ? 'Loading…' : `Show more (${c.total - c.items.length})`}
        </button>
      )}
    </section>
  );
};

export const LibraryView: React.FC<LibraryViewProps> = ({
  yours,
  official,
  isDeviceConnected,
  libraryUrl,
  apiBase,
  toCommunityCard,
  onOpen,
  onSaveToMic,
  onDownload,
  onDelete,
  onImportJson,
  onCreateNewPack
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) onImportJson(content);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const renderGrid = (cards: LibraryCard[]) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-[25px]">
      {cards.map((card) => (
        <PackCard
          key={card.key}
          card={card}
          isDeviceConnected={isDeviceConnected}
          onOpen={() => onOpen(card)}
          onSaveToMic={() => onSaveToMic(card)}
          onDownload={() => onDownload(card)}
          onDelete={() => onDelete(card)}
        />
      ))}
    </div>
  );

  return (
    <div className="te-bevel-frame w-full" data-testid="library-view">
      <div className="te-ledger-card w-full flex flex-col relative z-10">
        <div className="bg-te-header border-b border-te-edge px-3 py-2 flex flex-wrap items-center gap-2">
          <h1 className="font-mono text-te-md font-bold uppercase tracking-wider text-white mr-auto">Library</h1>
          <input ref={fileInputRef} type="file" accept=".json" onChange={handleFileChange} className="hidden" />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Import a config.json file into YOUR PACKS"
            className="h-8 px-3 flex items-center gap-1.5 border border-te-edge bg-te-surface text-te-ink font-mono text-te-sm font-bold uppercase tracking-wider hover:bg-te-face cursor-pointer"
          >
            <Upload className="w-3 h-3" />
            Import
          </button>
          <button
            type="button"
            onClick={onCreateNewPack}
            title="Start an empty pack in YOUR PACKS"
            className="h-8 px-3 flex items-center gap-1.5 border border-te-edge bg-te-ink text-white font-mono text-te-sm font-bold uppercase tracking-wider hover:bg-te-ink-hover cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            New pack
          </button>
        </div>

        <div className="flex flex-col gap-6 p-4 sm:p-5">
          <section className="flex flex-col gap-3" data-testid="your-packs">
            <SectionTitle title="Your packs" note="saved in this browser" />
            {yours.length > 0 ? (
              renderGrid(yours)
            ) : (
              <p className="font-mono text-te-sm uppercase text-te-muted">No packs yet. Import a config.json or start a new pack.</p>
            )}
          </section>

          <section className="flex flex-col gap-3" data-testid="official-packs">
            <SectionTitle title="Official packs" note="by Teenage Engineering" />
            {renderGrid(official)}
          </section>

          <CommunitySection libraryUrl={libraryUrl} apiBase={apiBase} toCard={toCommunityCard} renderGrid={renderGrid} />
        </div>
      </div>
    </div>
  );
};
