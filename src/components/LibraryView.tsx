import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import type { PackConfig } from '../types/config';
import type { PackSelection } from '../utils/userPacks';
import {
  deleteCommunityPack,
  fetchLibrarySubmitConfig,
  fetchMyCommunityPacks,
  type CommunityPack,
  type CommunitySort,
  type LibrarySubmitConfig
} from '../utils/communityLibrary';
import {
  clearSignedInHint,
  fetchAuthMe,
  hasSignedInHint,
  isCrossOriginApi,
  logoutAuth,
  type AuthUser
} from '../utils/authClient';
import { useCommunityPacks } from '../utils/useCommunityPacks';
import type { ToastKind } from './Toast';
import { AuthOtpDialog } from './AuthOtpDialog';
import { DeletePackDialog } from './DeletePackDialog';
import { EditCommunityPackDialog, type LocalPackOption } from './EditCommunityPackDialog';
import { Block, Button, SearchField, Segmented } from './ui';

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
  /** Shown for YOUR PACKS entries and owned published community packs. */
  deletable?: boolean;
  /** Tooltip for the delete icon button. */
  deleteTitle?: string;
  /** Shown for owned published community packs. */
  editable?: boolean;
}

/** The pack the delete dialog is asking about. */
interface PendingDelete {
  card: LibraryCard;
  /** Set for an owned published pack; without it the pack is a local one. */
  published?: CommunityPack;
  /** The card's delete button, which gets the focus back on cancel. */
  trigger: HTMLButtonElement;
}

const cardName = (card: LibraryCard) => card.title || card.pack.name || 'UNTITLED PACK';

interface LibraryViewProps {
  yours: LibraryCard[];
  official: LibraryCard[];
  isDeviceConnected: boolean;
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
  onNotify?: (kind: ToastKind, title: string, text: string) => void;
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
  onEdit?: () => void;
  /** Asks before deleting. Gets the clicked button. */
  onDelete: (trigger: HTMLButtonElement) => void;
}> = ({ card, isDeviceConnected, onOpen, onSaveToMic, onDownload, onEdit, onDelete }) => {
  const name = cardName(card);
  const presets = [...card.pack.presets].sort((a, b) => a.pos - b.pos);
  const iconButtons = (
    <>
      <Button
        onClick={onDownload}
        aria-label={`Download ${name}`}
        title="Download config.json"
        className="w-8 h-8 shrink-0 flex items-center justify-center"
      >
        <Download className="w-3.5 h-3.5" />
      </Button>
      {card.deletable && !card.editable && (
        <Button
          onClick={(e) => onDelete(e.currentTarget)}
          aria-label={`Delete ${name}`}
          title={card.deleteTitle || 'Delete from this browser'}
          className="w-8 h-8 shrink-0 flex items-center justify-center"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </Button>
      )}
    </>
  );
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

      {/* The two labels don't fit on one row next to the icons, so VIEW IN EDITOR gets its own row */}
      <div className="mt-auto flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          <Button variant="primary" onClick={onOpen} className="flex-1 h-8 px-3">
            View in editor
          </Button>
          {card.onMic && iconButtons}
        </div>
        {!card.onMic && (
          <div className="flex items-center gap-1.5">
            <Button
              variant="accent"
              onClick={onSaveToMic}
              disabled={!isDeviceConnected}
              title={isDeviceConnected ? 'Write this pack to the mic' : 'Connect the mic to save this pack to it'}
              className="flex-1 h-8 px-3"
            >
              Save to mic
            </Button>
            {iconButtons}
          </div>
        )}

        {card.editable && onEdit && (
          <div className="flex items-center gap-1.5">
            <Button
              onClick={onEdit}
              aria-label={`Edit ${name}`}
              title="Edit published pack"
              className="flex-1 h-8 flex items-center justify-center gap-1.5"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit
            </Button>
            {card.deletable && (
              <Button
                onClick={(e) => onDelete(e.currentTarget)}
                aria-label={`Delete ${name}`}
                title={card.deleteTitle || 'Delete from the community library'}
                className="flex-1 h-8 flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </Button>
            )}
          </div>
        )}
      </div>
    </article>
  );
};

const SORTS: Array<{ id: CommunitySort; label: string }> = [
  { id: 'popular', label: 'Popular' },
  { id: 'newest', label: 'Newest' }
];

/** Every word of the search must appear in the card: title, author line, description, preset names, notes or effects. */
export function cardMatches(card: LibraryCard, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = [
    card.title,
    card.pack.name,
    card.meta,
    card.description,
    ...card.pack.presets.flatMap((p) => [p.name, p.comment, ...p.list.map((fx) => fx.effect)])
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return words.every((w) => text.includes(w));
}

const message = (text: string) => <p className="font-mono text-te-sm uppercase text-te-muted">{text}</p>;

export const LibraryView: React.FC<LibraryViewProps> = ({
  yours,
  official,
  isDeviceConnected,
  apiBase,
  toCommunityCard,
  onOpen,
  onSaveToMic,
  onDownload,
  onDelete,
  onImportJson,
  onCreateNewPack,
  onNotify
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  // One search for every pack: yours and TE's are filtered here, the community's by the library API
  const c = useCommunityPacks(apiBase);
  const crossOrigin = isCrossOriginApi(apiBase);

  const [signedIn, setSignedIn] = useState(false);
  const [myPacks, setMyPacks] = useState<CommunityPack[]>([]);
  const [editingEntry, setEditingEntry] = useState<CommunityPack | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  // A delete can finish after the user has left the Library, when the dialog is gone
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [authNotice, setAuthNotice] = useState('');
  const [authConfig, setAuthConfig] = useState<LibrarySubmitConfig | null>(null);
  const [checkingManage, setCheckingManage] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const loadMyPacks = useCallback(
    async (signal?: AbortSignal) => {
      const res = await fetchMyCommunityPacks(apiBase, signal);
      if (signal?.aborted) return null;
      if (res.ok) {
        setSignedIn(true);
        setMyPacks(res.items);
        return res.items;
      }
      if (res.kind === 'unauthorized') {
        clearSignedInHint();
        setSignedIn(false);
        setMyPacks([]);
      }
      return null;
    },
    [apiBase]
  );

  // Only check /api/presets/mine on mount when this browser has a recent sign-in hint,
  // so anonymous visitors browsing the Library trigger zero auth requests.
  useEffect(() => {
    if (crossOrigin || !hasSignedInHint()) return;
    const ctrl = new AbortController();
    void loadMyPacks(ctrl.signal).catch(() => undefined);
    return () => ctrl.abort();
  }, [crossOrigin, loadMyPacks]);

  const myPackById = useMemo(() => new Map(myPacks.map((p) => [p.id, p])), [myPacks]);

  const localPackOptions = useMemo<LocalPackOption[]>(
    () =>
      yours
        .filter((card): card is LibraryCard & { ref: { kind: 'user'; id: string } } => card.ref.kind === 'user')
        .map((card) => ({ id: card.ref.id, pack: card.pack })),
    [yours]
  );

  const openSignInForManage = async (notice = '') => {
    setCheckingManage(true);
    try {
      const [cfg, me] = await Promise.all([
        fetchLibrarySubmitConfig(apiBase),
        fetchAuthMe(apiBase).catch(() => null)
      ]);
      setAuthConfig(cfg);
      if (me) {
        const items = await loadMyPacks();
        const count = items?.length ?? 0;
        onNotify?.(
          'success',
          me.displayName ? `Signed in as ${me.displayName}` : 'Signed in',
          count > 0
            ? `You can edit or delete your ${count} published ${count === 1 ? 'pack' : 'packs'}.`
            : 'You have no published packs yet.'
        );
        return;
      }
      if (!cfg.authConfigured) {
        onNotify?.('error', 'Sign-in unavailable', 'Sign-in is not configured on the server right now.');
        return;
      }
      setAuthNotice(notice);
      setAuthDialogOpen(true);
    } catch {
      onNotify?.('error', 'Could not reach the library', 'Check your connection and try again.');
    } finally {
      setCheckingManage(false);
    }
  };

  const handleLibraryAuthenticated = async (user: AuthUser) => {
    setAuthDialogOpen(false);
    setAuthNotice('');
    const items = await loadMyPacks();
    const count = items?.length ?? 0;
    onNotify?.(
      'success',
      user.displayName ? `Signed in as ${user.displayName}` : 'Signed in',
      count > 0
        ? `You can edit or delete your ${count} published ${count === 1 ? 'pack' : 'packs'}.`
        : 'You have no published packs yet.'
    );
  };

  const handleLibrarySignOut = async () => {
    setSigningOut(true);
    await logoutAuth(apiBase);
    setSigningOut(false);
    setSignedIn(false);
    setMyPacks([]);
    setEditingEntry(null);
    onNotify?.('success', 'Signed out', 'Your library session was cleared.');
  };

  const askToDelete = (pending: PendingDelete) => {
    // Tab can reach the cards behind the dialog: don't swap packs under a running delete
    if (deleting) return;
    setDeleteError('');
    setPendingDelete(pending);
  };

  const cancelDelete = () => {
    pendingDelete?.trigger.focus();
    setPendingDelete(null);
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    if (pendingDelete.published) {
      void handleDeleteCommunity(pendingDelete.published);
      return;
    }
    onDelete(pendingDelete.card);
    setPendingDelete(null);
  };

  const handleDeleteCommunity = async (entry: CommunityPack) => {
    setDeleteError('');
    setDeleting(true);
    const res = await deleteCommunityPack(apiBase, entry.id);
    setDeleting(false);
    if (res.ok) {
      setPendingDelete(null);
      setMyPacks((prev) => prev.filter((p) => p.id !== entry.id));
      c.removeItem(entry.id);
      onNotify?.('success', 'Deleted from the library', `${entry.title} was removed from the community packs.`);
      return;
    }
    if (res.kind === 'unauthorized') {
      setPendingDelete(null);
      clearSignedInHint();
      setSignedIn(false);
      setMyPacks([]);
      void openSignInForManage('Your session expired. Sign in again to manage your packs.');
      return;
    }
    if (mountedRef.current) setDeleteError(res.error);
    else onNotify?.('error', 'Could not delete pack', res.error);
  };

  const handleSavedCommunity = (updated: CommunityPack) => {
    setEditingEntry(null);
    setMyPacks((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    c.updateItem(updated);
    onNotify?.('success', 'Pack updated', `${updated.title} was updated in the community library.`);
  };

  const searching = c.query.trim() !== '';
  const shownYours = yours.filter((card) => cardMatches(card, c.query));
  const shownOfficial = official.filter((card) => cardMatches(card, c.query));

  // Merge community entries with any owned packs that match the search (in case they fall beyond page 1)
  const communityEntries = useMemo(() => {
    if (c.status !== 'ready') return [];
    const byId = new Map<string, CommunityPack>();
    for (const item of c.items) {
      byId.set(item.id, myPackById.get(item.id) ?? item);
    }
    for (const mine of myPacks) {
      if (!byId.has(mine.id) && cardMatches(toCommunityCard(mine), c.query)) {
        byId.set(mine.id, mine);
      }
    }
    return Array.from(byId.values());
  }, [c.status, c.items, c.query, myPacks, myPackById, toCommunityCard]);

  const shownCommunity = communityEntries.map((entry) => {
    const baseCard = toCommunityCard(entry);
    if (!myPackById.has(entry.id)) return baseCard;
    return {
      ...baseCard,
      badge: 'Yours',
      editable: true,
      deletable: true,
      deleteTitle: 'Delete from the community library'
    };
  });
  const packs = [...shownOfficial, ...shownCommunity];
  const nothingFound = searching && c.status === 'ready' && shownYours.length === 0 && packs.length === 0;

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
      {cards.map((card) => {
        const ownedCommunity = card.ref.kind === 'community' ? myPackById.get(card.ref.id) : undefined;
        return (
          <PackCard
            key={card.key}
            card={card}
            isDeviceConnected={isDeviceConnected}
            onOpen={() => onOpen(card)}
            onSaveToMic={() => onSaveToMic(card)}
            onDownload={() => onDownload(card)}
            onEdit={ownedCommunity ? () => setEditingEntry(ownedCommunity) : undefined}
            onDelete={(trigger) => askToDelete({ card, published: ownedCommunity, trigger })}
          />
        );
      })}
    </div>
  );

  return (
    <>
    <Block
      data-testid="library-view"
      title="Library"
      actions={
        <>
          <input ref={fileInputRef} type="file" accept=".json" onChange={handleFileChange} className="hidden" />
          {!crossOrigin &&
            (signedIn ? (
              <Button
                onClick={() => void handleLibrarySignOut()}
                disabled={signingOut}
                title="Sign out of your library account"
                className="h-8 px-3"
              >
                {signingOut ? 'Signing out…' : 'Sign out'}
              </Button>
            ) : (
              <Button
                onClick={() => void openSignInForManage()}
                disabled={checkingManage}
                title="Sign in to edit or delete your published packs"
                className="h-8 px-3"
              >
                {checkingManage ? 'Checking…' : 'My packs'}
              </Button>
            ))}
          <Button
            onClick={() => fileInputRef.current?.click()}
            title="Import a config.json file into YOUR PACKS"
            className="h-8 px-3 flex items-center gap-1.5"
          >
            <Upload className="w-3 h-3" />
            Import
          </Button>
          <Button variant="primary" onClick={onCreateNewPack} title="Start an empty pack in YOUR PACKS" className="h-8 px-3 flex items-center gap-1.5">
            <Plus className="w-3 h-3" />
            New pack
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            icon={<Search className="w-3.5 h-3.5 text-te-muted shrink-0" />}
            value={c.query}
            onChange={(e) => c.setQuery(e.target.value)}
            placeholder="Search packs, presets, effects, authors"
            aria-label="Search packs"
          />
          <Segmented label="Sort packs" options={SORTS} value={c.sort} onChange={c.setSort} />
        </div>

        {nothingFound && message('No packs match this search.')}

        {shownYours.length > 0 && (
          <section className="flex flex-col gap-3" data-testid="your-packs">
            <SectionTitle title="Your packs" note="saved in this browser" />
            {renderGrid(shownYours)}
          </section>
        )}

        {(packs.length > 0 || c.status !== 'ready') && (
          <section className="flex flex-col gap-3" data-testid="packs">
            {shownYours.length > 0 && <SectionTitle title="Packs" note="by Teenage Engineering and EP-2350 owners" />}
            {packs.length > 0 && renderGrid(packs)}
            {c.status === 'loading' && message('Loading community packs…')}
            {c.status === 'error' && (
              <div className="flex flex-wrap items-center gap-3">
                {message(c.error || 'Could not load the community packs.')}
                <Button onClick={c.retry} className="h-8 px-3">
                  Try again
                </Button>
              </div>
            )}
            {c.hasMore && (
              <Button onClick={() => void c.loadMore()} disabled={c.loadingMore} className="self-center h-8 px-4">
                {c.loadingMore ? 'Loading…' : `Show more (${c.total - c.items.length})`}
              </Button>
            )}
          </section>
        )}
      </div>
    </Block>
    {authDialogOpen && (
      <AuthOtpDialog
        apiBase={apiBase}
        turnstileSiteKey={authConfig?.turnstileSiteKey ?? null}
        requiresTurnstile={!!authConfig?.requiresTurnstile}
        notice={authNotice}
        onClose={() => setAuthDialogOpen(false)}
        onAuthenticated={(user) => void handleLibraryAuthenticated(user)}
      />
    )}
    {pendingDelete && (
      <DeletePackDialog
        packName={cardName(pendingDelete.card)}
        published={!!pendingDelete.published}
        deleting={deleting}
        error={deleteError}
        onDelete={confirmDelete}
        onCancel={cancelDelete}
      />
    )}
    {editingEntry && (
      <EditCommunityPackDialog
        apiBase={apiBase}
        entry={editingEntry}
        localPacks={localPackOptions}
        onClose={() => setEditingEntry(null)}
        onSaved={handleSavedCommunity}
        onUnauthorized={() => {
          setEditingEntry(null);
          clearSignedInHint();
          setSignedIn(false);
          setMyPacks([]);
          void openSignInForManage('Your session expired. Sign in again to edit your pack.');
        }}
      />
    )}
    </>
  );
};
