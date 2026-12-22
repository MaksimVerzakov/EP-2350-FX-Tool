import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { INITIAL_PACK, OFFICIAL_TE_PACKS, OfficialPackPreset, createEmptyPack } from './constants/defaultPresets';
import { PackConfig, PlayMode, PresetConfig, ThemeMode } from './types/config';
import { audioEngine } from './dsp/AudioEngine';
import { serializeToConfigJson } from './utils/serializer';
import { parseConfigJson } from './utils/parser';
import { decodeHashPayload } from './utils/presetUrl';
import { appRootPath, isSharePayloadHash, legacyHashView, packIdFromPath, pathForView, viewFromLocation } from './utils/viewRoute';
import { Ep2350SerialClient, ep2350Serial } from './utils/webSerial';
import { createMultiTabGuard } from './utils/tabGuard';
import {
  DISK_BUDGET_BYTES,
  DISK_CLUSTER_BYTES,
  SAMPLE_SLOTS,
  assignSampleFile,
  clearSampleSlot,
  customSampleAt,
  customSampleSlots,
  describeWav,
  diskUsage,
  deviceChannels,
  encodeWav16,
  formatBytes,
  inspectWav,
  planDeviceWrite,
  referencedSampleFiles,
  takenSampleNames,
  type WavInfo,
  sanitizeSampleFileName,
  updateSampleSlot,
  wavDeviceIssues
} from './utils/samples';
import { createZip } from './utils/zip';
import { loadStoredSamples, pruneStoredSamples, storeSample } from './utils/sampleStore';
import { type FitSource, encodeWavPcm, findSound, isNative, nativeEncoding, planFit, sameEncoding } from './utils/fitter';
import {
  type KeyValueStore,
  type PackSelection,
  type UserPack,
  LEGACY_PACK_KEY,
  addUserPack,
  loadSelection,
  loadUserPacks,
  migrateLegacyPack,
  packFingerprint,
  planIncomingPack,
  removeUserPack,
  saveSelection,
  saveUserPacks,
  updateUserPack
} from './utils/userPacks';

import { TopBanner, type AppView } from './components/TopBanner';
import { APP_TITLE, GUIDE_TITLE, HelpView, resolveMcpUrl } from './components/HelpView';
import { LibraryView, type LibraryCard } from './components/LibraryView';
import { SubmitPackDialog } from './components/SubmitPackDialog';
import { fetchCommunityPack, recordCommunityUse, type CommunityPack } from './utils/communityLibrary';
import { PackHeader } from './components/PackHeader';
import { MicDevice } from './components/MicDevice';
import { AudioPlayerCompact } from './components/AudioPlayerCompact';
import { PresetLedger } from './components/PresetLedger';
import { SamplesPanel, type LoadedSample } from './components/SamplesPanel';
import { DeviceConnector } from './components/DeviceConnector';
import { MultiTabBanner } from './components/MultiTabBanner';
import { PackConflictDialog } from './components/PackConflictDialog';
import { Toast, useToast } from './components/Toast';

const safeGetLocalStorage = (key: string): string | null => {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
};

const safeSetLocalStorage = (key: string, value: string): void => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore QuotaExceededError or restricted storage errors in private browsing
  }
};

const browserStore: KeyValueStore = { getItem: safeGetLocalStorage, setItem: safeSetLocalStorage };

interface InitialPackState {
  pack: PackConfig;
  userPacks: UserPack[];
  selection: PackSelection | null;
}

/** Resolve what the editor shows on load: the last selected user/official pack, else the last editor snapshot. */
function resolveInitialPackState(): InitialPackState {
  const { packs: userPacks, migratedId } = migrateLegacyPack(
    browserStore,
    OFFICIAL_TE_PACKS.map((o) => o.pack)
  );
  if (migratedId) {
    const migrated = userPacks.find((p) => p.id === migratedId)!;
    return { pack: migrated.pack, userPacks, selection: { kind: 'user', id: migratedId } };
  }
  const sel = loadSelection(browserStore);
  if (sel?.kind === 'user') {
    const found = userPacks.find((p) => p.id === sel.id);
    if (found) return { pack: found.pack, userPacks, selection: sel };
  }
  if (sel?.kind === 'official') {
    const official = OFFICIAL_TE_PACKS.find((o) => o.id === sel.id);
    if (official) return { pack: official.pack, userPacks, selection: sel };
  }
  const saved = safeGetLocalStorage(LEGACY_PACK_KEY);
  const parsed = saved ? parseConfigJson(saved) : null;
  if (parsed?.pack) {
    const fp = packFingerprint(parsed.pack);
    const official = OFFICIAL_TE_PACKS.find((o) => packFingerprint(o.pack) === fp);
    return { pack: parsed.pack, userPacks, selection: official ? { kind: 'official', id: official.id } : null };
  }
  return { pack: INITIAL_PACK, userPacks, selection: { kind: 'official', id: OFFICIAL_TE_PACKS[0].id } };
}

/** Resolved once per page load: React StrictMode calls state initializers twice, and the migration writes storage. */
let initialPackStateCache: InitialPackState | null = null;
const getInitialPackState = (): InitialPackState => (initialPackStateCache ??= resolveInitialPackState());

export const App: React.FC = () => {
  const [initialPackState] = useState(getInitialPackState);
  const [pack, setPack] = useState<PackConfig>(initialPackState.pack);
  /** Latest pack, for edits that finish after an await (loading a WAV). */
  const packRef = useRef(pack);
  packRef.current = pack;
  /** "YOUR PACKS": packs the user created, imported or opened from a link, kept in localStorage. */
  const [userPacks, setUserPacks] = useState<UserPack[]>(initialPackState.userPacks);
  const [selection, setSelection] = useState<PackSelection | null>(initialPackState.selection);
  const userPacksRef = useRef(userPacks);
  userPacksRef.current = userPacks;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  /** A linked/imported pack whose name clashes with a stored one, waiting for REPLACE / SAVE AS COPY. */
  const [pendingIncoming, setPendingIncoming] = useState<{
    pack: PackConfig;
    slot: number;
    existingId: string;
    copyName: string;
  } | null>(null);

  /** Show a stored YOUR PACKS entry in the editor. */
  const openStoredPack = useCallback((packs: UserPack[], id: string, slot = 0) => {
    const found = packs.find((p) => p.id === id);
    if (!found) return;
    setSelection({ kind: 'user', id });
    setPack(found.pack);
    setActiveSlot(slot);
    setIsDevicePack(false);
    setView('editor');
  }, []);

  /**
   * A pack arriving from a link or an import lands in YOUR PACKS: identical → open the stored one,
   * same name but different → ask (REPLACE / SAVE AS COPY), otherwise add it.
   */
  const receivePack = useCallback(
    (incoming: PackConfig, slot = 0): boolean => {
      const plan = planIncomingPack(userPacksRef.current, incoming);
      if (plan.action === 'ask') {
        setPendingIncoming({ pack: incoming, slot, existingId: plan.existingId, copyName: plan.copyName });
        return false;
      }
      let packs = userPacksRef.current;
      let id: string;
      if (plan.action === 'open') {
        id = plan.id;
      } else {
        ({ packs, id } = addUserPack(packs, incoming));
        userPacksRef.current = packs;
        setUserPacks(packs);
      }
      openStoredPack(packs, id, slot);
      return true;
    },
    [openStoredPack]
  );

  const handleConflictReplace = () => {
    if (!pendingIncoming) return;
    const packs = updateUserPack(userPacksRef.current, pendingIncoming.existingId, pendingIncoming.pack);
    userPacksRef.current = packs;
    setUserPacks(packs);
    openStoredPack(packs, pendingIncoming.existingId, pendingIncoming.slot);
    setPendingIncoming(null);
  };

  const handleConflictSaveAsCopy = () => {
    if (!pendingIncoming) return;
    const { packs, id } = addUserPack(userPacksRef.current, {
      ...pendingIncoming.pack,
      name: pendingIncoming.copyName
    });
    userPacksRef.current = packs;
    setUserPacks(packs);
    openStoredPack(packs, id, pendingIncoming.slot);
    setPendingIncoming(null);
  };

  const handleConflictCancel = useCallback(() => setPendingIncoming(null), []);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    const savedTheme = safeGetLocalStorage('ep2350_theme');
    return savedTheme === 'ting' ? 'ting' : 'fx';
  });

  const { toast, show: showToast, dismiss: dismissToast } = useToast();
  const [activeSlot, setActiveSlot] = useState<number>(0);
  const [activeSampleSlot, setActiveSampleSlot] = useState<number>(0);
  const [handlePos, setHandlePos] = useState<number>(1.0);
  /** Top-level view: a path each (/library, /editor, /samples, /guide). A pack link (#pack= / #preset=) opens the editor. */
  const [view, setView] = useState<AppView>(
    () => (typeof window !== 'undefined' && viewFromLocation(window.location.pathname, window.location.hash)) || 'library'
  );
  const mcpUrl = useMemo(() => resolveMcpUrl(), []);
  useEffect(() => {
    document.title = view === 'help' ? GUIDE_TITLE : APP_TITLE;
  }, [view]);

  // The view is the URL: tabs add history entries, so Back returns to the previous view
  useEffect(() => {
    const { hash, pathname, search } = window.location;
    // A pack page moves to the editor's address once the pack is open (see the /packs/<id> effect)
    if (packIdFromPath(pathname) || isSharePayloadHash(hash)) return;
    const legacy = legacyHashView(hash) !== null;
    if (!legacy) {
      if (pathname === pathForView(view, pathname)) return;
      // The app root is the Library's home page; it keeps its address
      if (view === 'library' && pathname === appRootPath(pathname)) return;
    }
    // The hash is dropped: an old #/view address, or a guide section anchor when leaving HELP
    const url = `${pathForView(view, pathname)}${search}`;
    if (legacy) window.history.replaceState(null, '', url);
    else window.history.pushState(null, '', url);
  }, [view]);

  // Back/Forward and typed addresses. popstate and hashchange both fire for one change, so the
  // mic check lives here too: SAMPLES without a mic goes to the Library
  useEffect(() => {
    const onNavigate = () => {
      const { hash, pathname, search } = window.location;
      if (isSharePayloadHash(hash)) return;
      // On /guide the hash is a section anchor, not a view; the app root is the Library
      const named = viewFromLocation(pathname, hash);
      let next = named ?? 'library';
      if (next === 'samples' && !isDeviceConnectedRef.current) next = 'library';
      // An old #/view address, or SAMPLES without a mic: show the address of the view shown
      if (legacyHashView(hash) || (named && named !== next)) window.history.replaceState(null, '', `${pathForView(next, pathname)}${search}`);
      setView(next);
    };
    window.addEventListener('popstate', onNavigate);
    window.addEventListener('hashchange', onNavigate);
    return () => {
      window.removeEventListener('popstate', onNavigate);
      window.removeEventListener('hashchange', onNavigate);
    };
  }, []);
  /** WAV files loaded in this browser session, by disk file name (not stored across reloads yet). */
  const [sampleLibrary, setSampleLibrary] = useState<Record<string, LoadedSample>>({});
  /** Decoded audio for the loaded WAVs, by file name. */
  const decodedSamplesRef = useRef(new Map<string, AudioBuffer>());
  /** Decoded originals, by file name: the fitter always renders from these. */
  const originalDecodedRef = useRef(new Map<string, AudioBuffer>());
  const sampleLibraryRef = useRef(sampleLibrary);
  sampleLibraryRef.current = sampleLibrary;
  const [isDeviceConnected, setIsDeviceConnected] = useState<boolean>(false);
  const isDeviceConnectedRef = useRef(false);
  isDeviceConnectedRef.current = isDeviceConnected;
  const [isDeviceConnecting, setIsDeviceConnecting] = useState<boolean>(false);
  const [isDevicePack, setIsDevicePack] = useState<boolean>(false);
  const [devicePack, setDevicePack] = useState<PackConfig | null>(null);
  /** config.json last read from / written to the mic; used to flag unsaved changes. */
  const [savedDeviceJson, setSavedDeviceJson] = useState<string | null>(null);
  const [tabGuardStatus, setTabGuardStatus] = useState<'checking' | 'active' | 'blocked'>('checking');
  const prevTabGuardStatusRef = useRef(tabGuardStatus);

  const isMultiTabBlocked = tabGuardStatus === 'blocked';
  const isTabLeader = tabGuardStatus === 'active';
  const isEffectsOff = activeSlot < 0;
  const activePreset = pack.presets.find((p) => p.pos === activeSlot) || pack.presets[0];

  const syncFromConnectedDevice = useCallback(async () => {
    const rawJson = await ep2350Serial.readConfigJson();
    const parsed = parseConfigJson(rawJson);
    if (!parsed.pack) {
      throw new Error(parsed.error || 'Invalid config.json on connected device.');
    }
    setPack(parsed.pack);
    setDevicePack(parsed.pack);
    setSavedDeviceJson(serializeToConfigJson(parsed.pack));
    const hwSlots = await ep2350Serial.pollHardwareSlot().catch(() => null);
    if (hwSlots) {
      setActiveSlot(hwSlots.fxSlot);
      setActiveSampleSlot(hwSlots.samSlot);
      audioEngine.setActiveSampleSlot(hwSlots.samSlot);
    } else {
      setActiveSlot(0);
    }
    setIsDeviceConnected(true);
    setIsDevicePack(true);
    setSelection({ kind: 'device' });
  }, []);

  useEffect(() => {
    const unsubscribe = ep2350Serial.onDisconnect(() => {
      setIsDeviceConnected(false);
      setIsDeviceConnecting(false);
      setIsDevicePack(false);
      setDevicePack(null);
      setSavedDeviceJson(null);
      setSelection((prev) => (prev?.kind === 'device' ? null : prev));
    });

    const unsubscribePresetSlot = ep2350Serial.onPresetSlotChange((slot) => {
      setActiveSlot(slot);
    });

    const unsubscribeSampleSlot = ep2350Serial.onSampleSlotChange((slot) => {
      setActiveSampleSlot(slot);
      audioEngine.setActiveSampleSlot(slot);
    });

    return () => {
      unsubscribe();
      unsubscribePresetSlot();
      unsubscribeSampleSlot();
    };
  }, []);

  // Multi-tab exclusivity guard (matches EP Sample Tool: block duplicate tabs & skip serial contention)
  useEffect(() => {
    const guard = createMultiTabGuard({
      onBlockedChange: (blocked) => {
        setTabGuardStatus(blocked ? 'blocked' : 'active');
      },
    });
    return () => {
      guard.cleanup();
    };
  }, []);

  // Sync or pause hardware/localStorage side effects when tab leadership changes
  useEffect(() => {
    const prevStatus = prevTabGuardStatusRef.current;
    prevTabGuardStatusRef.current = tabGuardStatus;

    if (tabGuardStatus === 'blocked') {
      audioEngine.stop();
      audioEngine.stopSample();
      if (ep2350Serial.isConnected) {
        void ep2350Serial.disconnect().catch(() => undefined);
      }
      return;
    }

    if (prevStatus === 'blocked' && tabGuardStatus === 'active') {
      // Another tab may have changed YOUR PACKS while this one was blocked.
      const fresh = loadUserPacks(browserStore);
      setUserPacks(fresh);
      const sel = selectionRef.current;
      if (sel?.kind === 'user') {
        const found = fresh.find((p) => p.id === sel.id);
        if (found) setPack(found.pack);
        else setSelection(null);
      }
    }
  }, [tabGuardStatus]);

  // Only attempt Web Serial auto-connect from the active leader tab
  useEffect(() => {
    if (!isTabLeader) return;

    const tryAuto = () => {
      void ep2350Serial
        .tryAutoConnect()
        .then((connected) => {
          if (connected) {
            return syncFromConnectedDevice();
          }
          return undefined;
        })
        .catch(() => undefined);
    };

    tryAuto();

    const nav = typeof navigator !== 'undefined' ? (navigator as unknown as { serial?: EventTarget }) : undefined;
    const handleSerialConnect = () => tryAuto();
    nav?.serial?.addEventListener?.('connect', handleSerialConnect);

    return () => {
      nav?.serial?.removeEventListener?.('connect', handleSerialConnect);
    };
  }, [isTabLeader, syncFromConnectedDevice]);

  // Stateless Shareable Deep-Link Loader (#preset=<base64url> or #pack=<base64url>)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const applyHashPayload = () => {
      const decoded = decodeHashPayload(window.location.hash);
      if (!decoded) return;
      // A link always lands in YOUR PACKS so it survives connecting the mic or switching packs.
      let linkedPack: PackConfig;
      if (decoded.type === 'pack') {
        linkedPack = decoded.pack;
      } else {
        const base = createEmptyPack();
        linkedPack = {
          ...base,
          name: (decoded.preset.name || 'SHARED PRESET').toUpperCase().slice(0, 24),
          presets: base.presets.map((p) => (p.pos === decoded.slot ? decoded.preset : p))
        };
      }
      receivePack(linkedPack, decoded.slot);
      // Drop the payload from the URL so a reload doesn't add the pack again.
      window.history.replaceState(null, '', pathForView('editor', window.location.pathname) + window.location.search);
    };

    applyHashPayload();
    window.addEventListener('hashchange', applyHashPayload);
    window.addEventListener('popstate', applyHashPayload);
    return () => {
      window.removeEventListener('hashchange', applyHashPayload);
      window.removeEventListener('popstate', applyHashPayload);
    };
  }, [receivePack]);

  // Sync theme to document root & localStorage
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    safeSetLocalStorage('ep2350_theme', theme);
  }, [theme]);

  // Save to localStorage only from the active leader tab so duplicate tabs cannot clobber edits
  useEffect(() => {
    if (!isTabLeader) return;
    safeSetLocalStorage(LEGACY_PACK_KEY, serializeToConfigJson(pack));
  }, [pack, isTabLeader]);

  useEffect(() => {
    if (!isTabLeader) return;
    saveUserPacks(browserStore, userPacks);
  }, [userPacks, isTabLeader]);

  useEffect(() => {
    if (!isTabLeader) return;
    saveSelection(browserStore, selection);
  }, [selection, isTabLeader]);

  // Synchronize active preset with DSP engine (dry bypass when FX are switched off)
  useEffect(() => {
    if (isEffectsOff) {
      audioEngine.updatePreset({ id: 'fx-off', name: 'FX OFF', pos: -1, list: [] });
    } else {
      audioEngine.updatePreset(activePreset);
    }
  }, [activePreset, isEffectsOff]);

  // Synchronize active sample slot with DSP engine and connected hardware
  const handleSelectSampleSlot = useCallback(
    (slot: number) => {
      setActiveSampleSlot(slot);
      audioEngine.setActiveSampleSlot(slot);
      if (isDeviceConnected && isDevicePack) {
        void ep2350Serial.selectSampleSlot(slot).catch(() => undefined);
      }
    },
    [isDeviceConnected, isDevicePack]
  );

  // Trigger a sample slot through the active preset's SAMPLE block
  const triggerSampleSlot = useCallback(
    (pos: number, down: boolean) => {
      const slotCfg = pack.useBuiltInSamples
        ? pack.samples.find((s) => s.pos === pos) || pack.samples[pos]
        : customSampleAt(pack, pos);
      audioEngine.triggerSample(down, slotCfg?.playmode || 'oneshot', pack.useBuiltInSamples ? 0 : slotCfg?.duck ?? 0);
    },
    [pack]
  );

  const handleSampleTrigger = useCallback(
    (down: boolean) => triggerSampleSlot(activeSampleSlot, down),
    [triggerSampleSlot, activeSampleSlot]
  );

  /** The SAMPLES panel's PLAY button: select the slot (as the mic's sample button would), then play it. */
  const handlePlaySampleSlot = useCallback(
    (pos: number, down: boolean) => {
      if (down && pos !== activeSampleSlot) handleSelectSampleSlot(pos);
      triggerSampleSlot(pos, down);
    },
    [activeSampleSlot, handleSelectSampleSlot, triggerSampleSlot]
  );

  // Custom WAVs play from their slots in the preview; other slots play the bundled demo sounds
  useEffect(() => {
    for (let pos = 0; pos < SAMPLE_SLOTS; pos++) {
      const slot = customSampleAt(pack, pos);
      audioEngine.setCustomSample(pos, (slot && decodedSamplesRef.current.get(slot.file)) || null);
    }
  }, [pack, sampleLibrary]);

  // Bring back the WAVs loaded in earlier sessions (stored in IndexedDB) that a pack still uses
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const stored = await loadStoredSamples();
      const used = referencedSampleFiles([packRef.current, ...userPacksRef.current.map((u) => u.pack)]);
      const restored: Record<string, LoadedSample> = {};
      for (const [name, sample] of Object.entries(stored)) {
        if (!used.has(name)) continue;
        restored[name] = sample;
        if (!decodedSamplesRef.current.has(name)) {
          try {
            const fitted = await audioEngine.decodeSampleFile(sample.bytes);
            decodedSamplesRef.current.set(name, fitted);
            originalDecodedRef.current.set(
              name,
              sample.original ? await audioEngine.decodeSampleFile(sample.original.bytes) : fitted
            );
          } catch {
            // Still exported with the pack; there is just no preview
          }
        }
      }
      // A WAV loaded in this session wins over the stored copy of the same name
      if (!cancelled && Object.keys(restored).length > 0) setSampleLibrary((lib) => ({ ...restored, ...lib }));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Drop stored WAVs no pack uses any more (leader tab only, so a second tab cannot delete in-use files)
  const hasPrunedSamplesRef = useRef(false);
  useEffect(() => {
    if (!isTabLeader || hasPrunedSamplesRef.current) return;
    hasPrunedSamplesRef.current = true;
    void pruneStoredSamples(referencedSampleFiles([packRef.current, ...userPacksRef.current.map((u) => u.pack)]));
  }, [isTabLeader]);

  // Fit the pack's WAVs into the ~1 MB disk whenever its files change. Always from the originals,
  // so removing a sample gives the others their quality back.
  const fitGenRef = useRef(0);
  const sampleFilesKey = customSampleSlots(pack)
    .map((s) => {
      const e = sampleLibrary[s.file];
      return `${s.file}:${e ? (e.original ?? e).bytes.byteLength : '-'}`;
    })
    .join('|');
  useEffect(() => {
    const gen = ++fitGenRef.current;
    void (async () => {
      const p = packRef.current;
      const lib = sampleLibraryRef.current;
      const files = [...new Set(customSampleSlots(p).map((s) => s.file))].filter((f) => lib[f]);
      if (files.length === 0) return;
      const sources: FitSource[] = files.map((f) => {
        const o = (lib[f].original ?? lib[f]).info;
        return {
          file: f,
          frames: o.frames,
          channels: o.channels,
          sampleRate: o.sampleRate,
          bitsPerSample: o.bitsPerSample,
          isFloat: o.isFloat,
          sound: lib[f].sound ?? { start: 0, end: o.frames }
        };
      });
      const plan = planFit(sources, DISK_BUDGET_BYTES - diskUsage(p, {}).configBytes, DISK_CLUSTER_BYTES);
      const updates: Record<string, LoadedSample> = {};
      for (const src of sources) {
        const entry = lib[src.file];
        const enc = plan.encodings[src.file];
        if (sameEncoding(entry.encoding ?? nativeEncoding(src), enc)) continue;
        const original = entry.original ?? { bytes: entry.bytes, info: entry.info };
        let bytes = original.bytes;
        if (!isNative(src, enc)) {
          const buf = originalDecodedRef.current.get(src.file);
          if (!buf) continue;
          try {
            const out = await audioEngine.renderForDevice(buf, src.sampleRate, enc);
            bytes = encodeWavPcm(out.channels, out.sampleRate, enc.bits === 8 ? 8 : 16);
          } catch {
            continue;
          }
        }
        if (gen !== fitGenRef.current) return;
        const fitted = isNative(src, enc)
          ? { bytes, info: original.info, sound: entry.sound }
          : { bytes, info: inspectWav(bytes), original, sound: entry.sound, encoding: enc, notes: plan.notes[src.file] };
        try {
          decodedSamplesRef.current.set(src.file, await audioEngine.decodeSampleFile(bytes));
        } catch {
          decodedSamplesRef.current.delete(src.file);
        }
        updates[src.file] = fitted;
      }
      if (gen !== fitGenRef.current || Object.keys(updates).length === 0) return;
      setSampleLibrary((cur) => ({ ...cur, ...updates }));
      for (const [f, e] of Object.entries(updates)) void storeSample(f, e);
      const lines = Object.entries(updates).map(([f, e]) =>
        e.notes?.length ? `${f}: ${e.notes.join(', ')}` : `${f}: back to its original quality`
      );
      showToast('success', plan.fits ? 'Fitted into 1 MB' : 'Still over 1 MB', `${lines.join('. ')}.`);
    })();
  }, [sampleFilesKey, showToast]);

  // Squeeze handle modulation
  const handleHandleChange = useCallback((val: number) => {
    setHandlePos(val);
    audioEngine.updateModulation({ handlePos: val });
  }, []);

  // Shake trigger
  const handleShakeTrigger = useCallback(() => {
    audioEngine.triggerShake(1.0);
  }, []);

  const handleSelectSlot = useCallback(
    (slot: number) => {
      setActiveSlot(slot);
      if (isDeviceConnected && isDevicePack) {
        void ep2350Serial.loadPreset(slot).catch(() => undefined);
      }
    },
    [isDeviceConnected, isDevicePack]
  );

  const handleUpdateActivePreset = (updated: PresetConfig) => {
    if (isDeviceConnected && isDevicePack && updated.list.length === activePreset.list.length) {
      for (let row = 0; row < updated.list.length; row++) {
        const prevFx = activePreset.list[row];
        const nextFx = updated.list[row];
        if (prevFx && nextFx && prevFx.effect === nextFx.effect) {
          const prevRec = prevFx as unknown as Record<string, unknown>;
          for (const [key, val] of Object.entries(nextFx)) {
            if (
              key !== 'id' &&
              key !== 'effect' &&
              key !== 'EFFECT' &&
              key !== 'BUS' &&
              typeof val === 'number' &&
              prevRec[key] !== val
            ) {
              ep2350Serial.setParam(updated.pos, row, key, val, nextFx.effect);
            }
          }
        }
      }
    }

    const updatedPresets = pack.presets.map((p) =>
      p.pos === updated.pos ? updated : p
    );
    commitPackEdit({
      ...pack,
      presets: updatedPresets
    });
  };

  /** Apply an edit to the editor pack; user packs save as you go, official packs only live in memory. */
  const commitPackEdit = (nextPack: PackConfig) => {
    packRef.current = nextPack;
    setPack(nextPack);
    if (isDevicePack) {
      setDevicePack(nextPack);
    }
    if (selection?.kind === 'user') {
      setUserPacks((prev) => updateUserPack(prev, selection.id, nextPack));
    }
  };

  const handleUpdatePackName = (name: string) => {
    commitPackEdit({ ...pack, name });
  };

  /**
   * Edits to an official pack are not kept, unless the user saves it to the mic or exports it:
   * then the edited pack is copied into YOUR PACKS and selected.
   */
  const keepEditedPackAsCopy = (): boolean => {
    let shouldCopy = selection === null;
    if (selection?.kind === 'official') {
      const official = OFFICIAL_TE_PACKS.find((o) => o.id === selection.id);
      shouldCopy = !official || packFingerprint(official.pack) !== packFingerprint(pack);
    }
    if (!shouldCopy) return false;
    const { packs, id } = addUserPack(userPacksRef.current, pack);
    userPacksRef.current = packs;
    setUserPacks(packs);
    setSelection({ kind: 'user', id });
    return true;
  };

  const selectUserPack = (id: string) => {
    const found = userPacks.find((p) => p.id === id);
    if (!found) return;
    setPack(found.pack);
    setSelection({ kind: 'user', id });
    setActiveSlot(0);
    setIsDevicePack(false);
  };

  const handleDeleteUserPack = (id: string) => {
    const found = userPacks.find((p) => p.id === id);
    if (!found) return;
    // The Library asks in DeletePackDialog before calling this.
    setUserPacks((prev) => removeUserPack(prev, id));
    if (selection?.kind === 'user' && selection.id === id) {
      const fallback = OFFICIAL_TE_PACKS[0];
      setPack(fallback.pack);
      setSelection({ kind: 'official', id: fallback.id });
      setActiveSlot(0);
      setIsDevicePack(false);
    }
  };

  const handleConnectDevice = async () => {
    if (isDeviceConnecting || isMultiTabBlocked) return;
    setIsDeviceConnecting(true);
    try {
      await ep2350Serial.connect();
      await syncFromConnectedDevice();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.toLowerCase().includes('no port selected') && !msg.toLowerCase().includes('cancel')) {
        showToast('error', 'Connection failed', msg);
      }
      await ep2350Serial.disconnect().catch(() => undefined);
    } finally {
      setIsDeviceConnecting(false);
    }
  };

  const handleDisconnectDevice = async () => {
    await ep2350Serial.disconnect().catch(() => undefined);
  };

  const handleSelectDevicePack = () => {
    if (!devicePack) return;
    setPack(devicePack);
    setSelection({ kind: 'device' });
    setActiveSlot(0);
    setIsDevicePack(true);
    if (isDeviceConnected) {
      void ep2350Serial.loadPreset(0).catch(() => undefined);
    }
  };

  const handleLoadSampleFile = async (pos: number, file: File) => {
    let bytes: Uint8Array;
    let info: WavInfo;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
      info = inspectWav(bytes);
    } catch (err) {
      showToast('error', 'Not a WAV file', `${file.name}: ${err instanceof Error ? err.message : String(err)} The mic only plays WAV files.`);
      return;
    }
    let decoded: AudioBuffer | null = null;
    try {
      decoded = await audioEngine.decodeSampleFile(bytes);
    } catch {
      decoded = null;
    }
    // A WAV the mic cannot take (over 96 kHz, compressed, 32-bit integer, 3+ channels) is converted
    // to 16-bit PCM at the browser's rate, keeping mono or stereo
    let converted = false;
    if (wavDeviceIssues(info).length > 0) {
      if (!decoded) {
        showToast('error', 'Cannot convert this WAV', `${file.name}: the mic cannot play it and this browser cannot convert it.`);
        return;
      }
      const channels = Array.from({ length: decoded.numberOfChannels }, (_, c) => decoded!.getChannelData(c));
      bytes = encodeWav16(deviceChannels(channels), decoded.sampleRate);
      info = inspectWav(bytes);
      decoded = await audioEngine.decodeSampleFile(bytes).catch(() => decoded);
      converted = true;
    }
    // Read the pack after the awaits: another WAV may have been loaded meanwhile
    // Avoid this pack's other slots and every other pack's files: WAVs are stored by name
    const sel = selectionRef.current;
    const otherPacks = userPacksRef.current
      .filter((u) => !(sel?.kind === 'user' && u.id === sel.id))
      .map((u) => u.pack);
    const name = sanitizeSampleFileName(file.name, takenSampleNames(packRef.current, pos, otherPacks));
    let sound: LoadedSample['sound'];
    if (decoded) {
      decodedSamplesRef.current.set(name, decoded);
      originalDecodedRef.current.set(name, decoded);
      // Silence found at the decoded rate, in frames of the file
      const d = decoded;
      const found = findSound(Array.from({ length: d.numberOfChannels }, (_, c) => d.getChannelData(c)), d.sampleRate);
      const k = info.sampleRate / d.sampleRate;
      sound = { start: Math.floor(found.start * k), end: Math.min(info.frames, Math.ceil(found.end * k)) };
    } else {
      decodedSamplesRef.current.delete(name);
      originalDecodedRef.current.delete(name);
    }
    const entry: LoadedSample = { bytes, info, sound };
    setSampleLibrary((lib) => ({ ...lib, [name]: entry }));
    commitPackEdit(assignSampleFile(packRef.current, pos, name));
    void storeSample(name, entry);
    if (converted) {
      showToast('success', 'Converted for the mic', `${name} is now ${describeWav(info)}.`);
    } else if (!decoded) {
      showToast('error', 'No preview', `This browser cannot play ${name}, but it is in the pack.`);
    }
  };

  const handleClearSampleSlot = (pos: number) => {
    commitPackEdit(clearSampleSlot(pack, pos));
  };

  const handleUpdateSampleSlot = (pos: number, patch: { playmode?: PlayMode; duck?: number | undefined }) => {
    commitPackEdit(updateSampleSlot(pack, pos, patch));
  };

  /** Write a pack to the mic: the open pack (editor) or any pack from the Library. */
  const handleSaveToDevice = async (target: PackConfig = pack): Promise<boolean> => {
    if (!isDeviceConnected) return false;
    const isOpenPack = target === pack;
    try {
      const jsonStr = serializeToConfigJson(target);
      const custom = customSampleSlots(target);
      const lib = sampleLibraryRef.current;
      const files = [...new Set(custom.map((s) => s.file))].filter((f) => lib[f]);
      if (files.length > 0) {
        // Check the mic's real free space first: TE's own files (readme.pdf) may take room too
        const disk = await ep2350Serial.readDiskInfo();
        const plan = planDeviceWrite(disk, [
          ...files.map((f) => ({ name: f, size: lib[f].bytes.byteLength })),
          { name: 'config.json', size: new TextEncoder().encode(jsonStr).byteLength }
        ]);
        if (!plan.fits) {
          const others = plan.otherFiles.slice(0, 3).map((f) => `${f.name} (${formatBytes(f.size)})`);
          showToast('error', 'Not enough space on the mic', `${formatBytes(plan.shortBytes)} short.${others.length ? ` Also on its disk: ${others.join(', ')}.` : ''} Delete files from the fx-mic disk or use fewer samples.`);
          return false;
        }
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          await ep2350Serial.writeFile(f, lib[f].bytes, (sent, total) => {
            showToast('success', 'Sending samples to the mic', `${f} (${i + 1} of ${files.length}): ${Math.round((sent / total) * 100)}%`);
          });
        }
      }
      await ep2350Serial.saveConfigJson(jsonStr, isOpenPack ? activeSlot : 0);
      let loadedNote = '';
      if (custom.length > 0) {
        // Load every slot now: sent WAVs play straight away, the other slots get their factory sound
        const slots = [0, 1, 2, 3].map((pos) => {
          const s = custom.find((c) => c.pos === pos);
          return s ? { pos, file: s.file, playmode: s.playmode, duck: s.duck } : { pos };
        });
        const results = await ep2350Serial.loadSamplesLive(slots);
        const failed = slots.filter((s, i) => s.file && !results[i]).map((s) => s.file);
        loadedNote = failed.length
          ? ` The mic could not load ${failed.join(', ')}; those slots play the factory sound.`
          : ` ${files.length} sample${files.length === 1 ? '' : 's'} sent and loaded.`;
      }
      const copied = isOpenPack && selection?.kind === 'official' && keepEditedPackAsCopy();
      if (isOpenPack && selection === null) setSelection({ kind: 'device' });
      if (loadedNote || copied || !isOpenPack) {
        const libraryNote = isOpenPack ? '' : `${target.name || 'This pack'} is now on the mic. `;
        showToast('success', 'Saved to the mic', `${libraryNote}${copied ? 'A copy of this pack is now in YOUR PACKS.' : ''}${loadedNote}`.trim());
      }
      setDevicePack(target);
      setIsDevicePack(isOpenPack);
      setSavedDeviceJson(jsonStr);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast('error', 'Save to mic failed', msg);
      return false;
    }
  };

  const currentPackJson = useMemo(() => serializeToConfigJson(pack), [pack]);
  const hasUnsavedDeviceChanges =
    isDeviceConnected && savedDeviceJson !== null && currentPackJson !== savedDeviceJson;

  const handleSelectDefaultPack = (presetPack: OfficialPackPreset) => {
    const parsed = parseConfigJson(presetPack.rawJson);
    if (parsed.pack) {
      setPack(parsed.pack);
      setSelection({ kind: 'official', id: presetPack.id });
      setActiveSlot(0);
      setIsDevicePack(false);
    }
  };

  const handleCreateNewPack = () => {
    const { packs, id } = addUserPack(userPacksRef.current, createEmptyPack());
    userPacksRef.current = packs;
    setUserPacks(packs);
    setSelection({ kind: 'user', id });
    setPack(packs.find((p) => p.id === id)!.pack);
    setActiveSlot(0);
    setIsDevicePack(false);
  };

  const handleImportJson = (rawJson: string) => {
    const parsed = parseConfigJson(rawJson);
    if (parsed.pack) {
      if (receivePack(parsed.pack)) {
        showToast('success', 'Imported', 'config.json loaded and added to YOUR PACKS.');
      }
    } else {
      showToast('error', 'Import failed', parsed.error ?? 'This file is not a valid EP-2350 config.json.');
    }
  };

  /** The community pack API: this site's own /api (the GitHub Pages copy is static, so it uses ep2350.fans). */
  const apiBase = (
    (import.meta.env.VITE_API_BASE as string | undefined) ??
    (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io') ? 'https://ep2350.fans' : '')
  ).replace(/\/+$/, '');

  // /packs/<id>: a community pack's page. Open it like VIEW IN EDITOR, then move to the editor's address
  useEffect(() => {
    const id = packIdFromPath(window.location.pathname);
    if (!id) return;
    const root = appRootPath(window.location.pathname);
    const ctrl = new AbortController();
    fetchCommunityPack(apiBase, id, ctrl.signal)
      .then((community) => {
        recordCommunityUse(apiBase, id);
        window.history.replaceState(null, '', `${root}editor`);
        receivePack(community.pack);
        setView('editor');
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        window.history.replaceState(null, '', `${root}library`);
        setView('library');
        showToast('error', 'Pack not found', err instanceof Error ? err.message : 'This pack is not in the library.');
      });
    return () => ctrl.abort();
    // Runs once for the address the app was opened at
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [isSubmitOpen, setIsSubmitOpen] = useState(false);
  const handlePublishPack = () => setIsSubmitOpen(true);

  /** Download a pack's config.json (a zip with its WAVs when it has loaded samples). */
  const handleExportJson = (target: PackConfig = pack) => {
    if (target === pack && keepEditedPackAsCopy()) {
      showToast('success', 'Exported', 'A copy of this pack is now in YOUR PACKS.');
    }
    const jsonStr = serializeToConfigJson(target);
    const files = [...new Set(customSampleSlots(target).map((s) => s.file))];
    const loadedFiles = files.filter((f) => sampleLibrary[f]);
    let blob: Blob;
    let fileName: string;
    if (loadedFiles.length > 0) {
      // config.json plus the WAVs it names: copy everything in the zip to the root of the fx-mic disk
      const zip = createZip([
        { name: 'config.json', data: new TextEncoder().encode(jsonStr) },
        ...loadedFiles.map((f) => ({ name: f, data: sampleLibrary[f].bytes }))
      ]);
      blob = new Blob([zip as BlobPart], { type: 'application/zip' });
      const slug = target.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'pack';
      fileName = `${slug}.zip`;
      const missing = files.filter((f) => !sampleLibrary[f]);
      showToast(
        'success',
        'Exported with samples',
        `Unzip and copy config.json and the WAVs to the root of the fx-mic disk.${
          missing.length ? ` Not included (not loaded): ${missing.join(', ')}.` : ''
        }`
      );
    } else {
      blob = new Blob([jsonStr], { type: 'application/json' });
      fileName = 'config.json';
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  /** Library cards: the mic's pack first (when connected), then YOUR PACKS; official packs below. */
  const libraryYours = useMemo<LibraryCard[]>(() => {
    const cards: LibraryCard[] = [];
    if (isDeviceConnected && devicePack) {
      cards.push({ key: 'device', ref: { kind: 'device' }, pack: devicePack, meta: 'Read from the mic', badge: 'On the mic', onMic: true });
    }
    for (const u of userPacks) {
      cards.push({
        key: `user-${u.id}`,
        ref: { kind: 'user', id: u.id },
        pack: u.pack,
        meta: `Saved ${new Date(u.updatedAt).toLocaleDateString()}`,
        deletable: true
      });
    }
    return cards;
  }, [isDeviceConnected, devicePack, userPacks]);

  const libraryOfficial = useMemo<LibraryCard[]>(
    () =>
      OFFICIAL_TE_PACKS.map((o) => ({
        key: `official-${o.id}`,
        ref: { kind: 'official', id: o.id },
        pack: o.pack,
        meta: 'By Teenage Engineering'
      })),
    []
  );

  const toCommunityCard = useCallback(
    (entry: CommunityPack): LibraryCard => ({
      key: `community-${entry.id}`,
      ref: { kind: 'community', id: entry.id },
      pack: entry.pack,
      title: entry.title,
      description: entry.description || undefined,
      meta: `By ${entry.authorName || 'Anonymous'} · ${entry.useCount} ${entry.useCount === 1 ? 'use' : 'uses'}`
    }),
    []
  );

  const handleOpenCard = (card: LibraryCard) => {
    if (card.ref.kind === 'community') {
      // Like a pack link: it lands in YOUR PACKS (asking first if one has the same name) and opens
      recordCommunityUse(apiBase, card.ref.id);
      receivePack(card.pack);
      return;
    }
    if (card.ref.kind === 'user') {
      selectUserPack(card.ref.id);
    } else if (card.ref.kind === 'device') {
      handleSelectDevicePack();
    } else {
      const id = card.ref.id;
      const official = OFFICIAL_TE_PACKS.find((o) => o.id === id);
      if (official) handleSelectDefaultPack(official);
    }
    setView('editor');
  };

  // Samples needs the mic: leave the view when it is ejected or unplugged
  useEffect(() => {
    if (!isDeviceConnected && view === 'samples') setView('library');
  }, [isDeviceConnected, view]);

  const packHeader = (
    <PackHeader
      packName={pack.name}
      onUpdatePackName={handleUpdatePackName}
      onDownload={() => handleExportJson()}
      onSubmitToLibrary={handlePublishPack}
      isDeviceConnected={isDeviceConnected}
      hasUnsavedDeviceChanges={hasUnsavedDeviceChanges}
      onSaveToMic={() => handleSaveToDevice()}
    />
  );

  return (
    <div className="min-h-screen te-page-clip isolate flex flex-col items-center px-4 py-4 md:px-8 md:py-[25px] select-none font-sans">
      {/* Layout origin for the background grid: 42 cells of 25px wide (+1px closing line, +5px bevel) */}
      <div className="te-grid-origin max-w-[1056px] w-full mx-auto">
      <div
        aria-disabled={isMultiTabBlocked}
        className={`w-full flex flex-col gap-[25px] transition-opacity duration-200 ${
          isMultiTabBlocked ? 'opacity-20 pointer-events-none select-none' : ''
        }`}
      >
        
        {/* 1. TOP BAR: logo + theme, main navigation, Connect the mic ("Plug in"), Help */}
        <TopBanner
          theme={theme}
          onChangeTheme={setTheme}
          view={view}
          onChangeView={setView}
          isDeviceConnected={isDeviceConnected}
          deviceConnector={
            <DeviceConnector
              theme={theme}
              isSupported={Ep2350SerialClient.isSupported()}
              isConnected={isDeviceConnected}
              isConnecting={isDeviceConnecting}
              onConnect={handleConnectDevice}
              onEject={handleDisconnectDevice}
            />
          }
        />

        {view === 'help' ? (
          <HelpView isDeviceConnected={isDeviceConnected} onChangeView={setView} mcpUrl={mcpUrl} />
        ) : view === 'library' ? (
          <LibraryView
            yours={libraryYours}
            official={libraryOfficial}
            isDeviceConnected={isDeviceConnected}
            apiBase={apiBase}
            toCommunityCard={toCommunityCard}
            onOpen={handleOpenCard}
            onSaveToMic={(card) => void handleSaveToDevice(card.pack)}
            onDownload={(card) => handleExportJson(card.pack)}
            onDelete={(card) => {
              if (card.ref.kind === 'user') handleDeleteUserPack(card.ref.id);
            }}
            onImportJson={handleImportJson}
            onCreateNewPack={() => {
              handleCreateNewPack();
              setView('editor');
            }}
            onNotify={showToast}
          />
        ) : (
        /* 2. EDITOR / SAMPLES: the mic on the left, the pack's FX chain or its samples on the right */
        <div className="flex flex-col lg:flex-row items-center lg:items-start justify-between gap-8 lg:gap-[25px] w-full">
          <div className="w-[275px] shrink-0 flex flex-col items-start">
            <MicDevice
              activeSlot={activeSlot}
              onSelectSlot={handleSelectSlot}
              activeSampleSlot={activeSampleSlot}
              onSelectSampleSlot={handleSelectSampleSlot}
              onSampleTrigger={handleSampleTrigger}
              handlePos={handlePos}
              onHandleChange={handleHandleChange}
              onShakeTrigger={handleShakeTrigger}
              theme={theme}
            />

            <AudioPlayerCompact theme={theme} className="-mt-[250px]" />
          </div>

          <div className="flex-1 min-w-0 max-w-[756px] w-full flex flex-col items-center relative">
            {view === 'editor' ? (
              <PresetLedger
                preset={activePreset}
                totalPresets={pack.presets.length}
                isEffectsOff={isEffectsOff}
                presetNames={pack.presets.map((p, i) => p.name || `PRESET ${i + 1}`)}
                onUpdatePreset={handleUpdateActivePreset}
                onSelectPreset={handleSelectSlot}
                theme={theme}
                packHeader={packHeader}
              />
            ) : (
              <SamplesPanel
                pack={pack}
                library={sampleLibrary}
                activeSampleSlot={activeSampleSlot}
                onSelectSlot={handleSelectSampleSlot}
                onLoadFile={(pos, file) => void handleLoadSampleFile(pos, file)}
                onClearSlot={handleClearSampleSlot}
                onUpdateSlot={handleUpdateSampleSlot}
                onPlaySlot={handlePlaySampleSlot}
                theme={theme}
                packHeader={packHeader}
              />
            )}
          </div>
        </div>
        )}
      </div>
      </div>

      <footer
        className="w-full max-w-[1056px] mt-[25px] text-center font-mono text-te-xs leading-relaxed tracking-wider uppercase text-te-ink/70"
        data-testid="app-disclaimer"
      >
        <p>
          Unofficial fan project. Not made by, affiliated with or endorsed by Teenage Engineering.
        </p>
        <p>
          <a href="guide" className="underline underline-offset-2 hover:text-te-accent">Guide</a>
          {' · '}
          <a href="privacy/" className="underline underline-offset-2 hover:text-te-accent">Privacy</a>
          {' · '}
          <a href="terms/" className="underline underline-offset-2 hover:text-te-accent">Terms</a>
        </p>
      </footer>

      <Toast toast={toast} onDismiss={dismissToast} />
      {isMultiTabBlocked && <MultiTabBanner theme={theme} />}
      {isSubmitOpen && (
        <SubmitPackDialog
          apiBase={apiBase}
          packName={pack.name}
          presetCount={pack.presets.length}
          configJson={serializeToConfigJson(pack)}
          hasOwnSamples={customSampleSlots(pack).length > 0}
          onClose={() => setIsSubmitOpen(false)}
          onSubmitted={(title) => {
            setIsSubmitOpen(false);
            showToast('success', 'Submitted to the library', `${title} is now in the community packs.`);
          }}
        />
      )}

      {pendingIncoming && !isMultiTabBlocked && (
        <PackConflictDialog
          packName={pendingIncoming.pack.name}
          copyName={pendingIncoming.copyName}
          onReplace={handleConflictReplace}
          onSaveAsCopy={handleConflictSaveAsCopy}
          onCancel={handleConflictCancel}
        />
      )}
    </div>
  );
};
