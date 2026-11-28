import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileJson,
  Link2,
  Loader2,
  ShieldCheck,
  Upload
} from 'lucide-react';
import { decodeHashPayload, encodePackToHash } from '../../../src/utils/presetUrl';
import { validatePresetInput } from '../../../src/validation/presetTools';
import {
  submitPreset,
  type LibraryConfig,
  type PresetDetail
} from '../api/client';
import { TurnstileWidget } from './TurnstileWidget';
import { BTN_ACCENT, BTN_DARK, BTN_LIGHT, CARD, CARD_HEADER, CHIP, CHIP_ACCENT, FIELD, LABEL, Led, ModalFrame } from './ui';

type InputMode = 'link' | 'json';

interface ValidationPreview {
  state: 'empty' | 'valid' | 'invalid';
  type?: 'preset' | 'pack';
  suggestedTitle?: string;
  effects?: string[];
  mods?: string[];
  errors?: Array<{ path?: string; message: string; fix?: string }>;
  warnings?: Array<{ path?: string; message: string; fix?: string }>;
  parseError?: string;
  payloadForSubmit?: { shareUrl?: string; configJson?: string; preset?: Record<string, unknown> };
}

interface SubmitPresetModalProps {
  libraryConfig: LibraryConfig;
  initialShareUrl?: string;
  onClose: () => void;
  onSubmitted: (created: PresetDetail) => void;
  onOpenExisting: (id: string) => void;
}

function extractSignalsFromNormalized(
  type: 'preset' | 'pack',
  normalized: Record<string, unknown>
): { effects: string[]; mods: string[] } {
  const presets =
    type === 'pack' && Array.isArray(normalized.presets)
      ? (normalized.presets as Array<Record<string, unknown>>)
      : [normalized];

  const fxSet = new Set<string>();
  const modSet = new Set<string>();

  for (const p of presets) {
    if (p.handle && typeof p.handle === 'object') modSet.add('HANDLE');
    if (p.shake && typeof p.shake === 'object') modSet.add('SHAKE');
    if (p.lfo && typeof p.lfo === 'object') modSet.add('LFO');
    const list = Array.isArray(p.list) ? p.list : [];
    for (const rawFx of list) {
      if (!rawFx || typeof rawFx !== 'object') continue;
      const fx = rawFx as Record<string, unknown>;
      const fxType = typeof fx.effect === 'string' ? fx.effect.toUpperCase() : '';
      if (!fxType) continue;
      if (fxType === 'SAMPLE') {
        const extraKeys = Object.keys(fx).filter((k) => k !== 'effect' && k !== 'BUS' && k !== 'id');
        if (extraKeys.length === 0) continue;
      }
      fxSet.add(fxType);
    }
  }

  return {
    effects: Array.from(fxSet).sort(),
    mods: Array.from(modSet)
  };
}

function validateClientInput(mode: InputMode, shareUrl: string, rawJson: string, fxToolUrl: string): ValidationPreview {
  if (mode === 'link') {
    const trimmed = shareUrl.trim();
    if (!trimmed) return { state: 'empty' };
    const decoded = decodeHashPayload(trimmed);
    if (!decoded) {
      return {
        state: 'invalid',
        parseError: 'Could not decode link. Paste a #preset=... or #pack=... URL from EP-2350 FX Tool.'
      };
    }

    if (decoded.type === 'preset') {
      const res = validatePresetInput({ preset: decoded.hardwarePresetJson }, fxToolUrl);
      if (!res.isValid) {
        return { state: 'invalid', errors: res.errors || [], warnings: res.warnings || [] };
      }
      const norm = res.normalizedPresetJson as Record<string, unknown>;
      const { effects, mods } = extractSignalsFromNormalized('preset', norm);
      return {
        state: 'valid',
        type: 'preset',
        suggestedTitle: typeof norm.name === 'string' && norm.name.trim() ? norm.name.trim() : 'Untitled Preset',
        effects,
        mods,
        warnings: res.warnings || [],
        payloadForSubmit: { shareUrl: trimmed }
      };
    }

    // Decoded pack: serialize back to hardware JSON via encodePackToHash -> decode
    const packHash = encodePackToHash(decoded.pack);
    const encodedPart = packHash.replace(/^#pack=/, '').split('&')[0];
    const normalizedB64 = encodedPart.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalizedB64.length % 4)) % 4;
    const bin = atob(normalizedB64 + '='.repeat(padLen));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const hardwareJsonStr = new TextDecoder().decode(bytes);

    const res = validatePresetInput({ configJson: hardwareJsonStr }, fxToolUrl);
    if (!res.isValid) {
      return { state: 'invalid', errors: res.errors || [], warnings: res.warnings || [] };
    }
    const norm = res.normalizedConfigJson as Record<string, unknown>;
    const { effects, mods } = extractSignalsFromNormalized('pack', norm);
    return {
      state: 'valid',
      type: 'pack',
      suggestedTitle: typeof norm.name === 'string' && norm.name.trim() ? norm.name.trim() : 'Untitled Pack',
      effects,
      mods,
      warnings: res.warnings || [],
      payloadForSubmit: { shareUrl: trimmed }
    };
  }

  // JSON mode (config.json pack or single preset JSON)
  const trimmed = rawJson.trim();
  if (!trimmed) return { state: 'empty' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return {
      state: 'invalid',
      parseError: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`
    };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { state: 'invalid', parseError: 'JSON root must be an object.' };
  }

  const obj = parsed as Record<string, unknown>;
  const isSinglePreset = Array.isArray(obj.list) && !Array.isArray(obj.presets);

  if (isSinglePreset) {
    const res = validatePresetInput({ preset: obj }, fxToolUrl);
    if (!res.isValid) {
      return { state: 'invalid', errors: res.errors || [], warnings: res.warnings || [] };
    }
    const norm = res.normalizedPresetJson as Record<string, unknown>;
    const { effects, mods } = extractSignalsFromNormalized('preset', norm);
    return {
      state: 'valid',
      type: 'preset',
      suggestedTitle: typeof norm.name === 'string' && norm.name.trim() ? norm.name.trim() : 'Untitled Preset',
      effects,
      mods,
      warnings: res.warnings || [],
      payloadForSubmit: { preset: norm }
    };
  }

  const res = validatePresetInput({ configJson: trimmed }, fxToolUrl);
  if (!res.isValid) {
    return { state: 'invalid', errors: res.errors || [], warnings: res.warnings || [] };
  }
  const norm = res.normalizedConfigJson as Record<string, unknown>;
  const { effects, mods } = extractSignalsFromNormalized('pack', norm);
  return {
    state: 'valid',
    type: 'pack',
    suggestedTitle: typeof norm.name === 'string' && norm.name.trim() ? norm.name.trim() : 'Untitled Pack',
    effects,
    mods,
    warnings: res.warnings || [],
    payloadForSubmit: { configJson: trimmed }
  };
}

export const SubmitPresetModal: React.FC<SubmitPresetModalProps> = ({
  libraryConfig,
  initialShareUrl = '',
  onClose,
  onSubmitted,
  onOpenExisting
}) => {
  const [mode, setMode] = useState<InputMode>('link');
  const [shareUrl, setShareUrl] = useState(initialShareUrl);
  const [rawJson, setRawJson] = useState('');
  const [title, setTitle] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [authorName, setAuthorName] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [dragActive, setDragActive] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [duplicateMatch, setDuplicateMatch] = useState<{ id: string; title?: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const preview = useMemo(
    () => validateClientInput(mode, shareUrl, rawJson, libraryConfig.fxToolUrl),
    [mode, shareUrl, rawJson, libraryConfig.fxToolUrl]
  );

  // Auto-fill title from parsed preset/pack name until user edits it
  useEffect(() => {
    if (!titleTouched && preview.state === 'valid' && preview.suggestedTitle) {
      setTitle(preview.suggestedTitle);
    }
  }, [preview.state, preview.suggestedTitle, titleTouched]);

  const handleFileLoad = async (file: File) => {
    if (file.size > 64 * 1024) {
      setServerError('File exceeds 64 KB limit (JSON presets/packs only; no audio files).');
      return;
    }
    const text = await file.text();
    setMode('json');
    setRawJson(text);
    setServerError(null);
    setDuplicateMatch(null);
  };

  const needsTurnstileWidget = Boolean(libraryConfig.turnstileSiteKey);
  const canSubmit =
    !submitting &&
    preview.state === 'valid' &&
    Boolean(preview.payloadForSubmit) &&
    title.trim().length > 0 &&
    (!needsTurnstileWidget || turnstileToken.length > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !preview.payloadForSubmit) return;

    setSubmitting(true);
    setServerError(null);
    setDuplicateMatch(null);

    try {
      const result = await submitPreset({
        title: title.trim(),
        description: description.trim(),
        authorName: authorName.trim() || undefined,
        turnstileToken: turnstileToken || undefined,
        ...preview.payloadForSubmit
      });

      if (result.ok) {
        onSubmitted(result.preset);
        return;
      }

      if (result.status === 409 && 'existingId' in result) {
        setDuplicateMatch({ id: result.existingId, title: result.existingTitle });
        setServerError(result.error);
      } else {
        setServerError(result.error);
      }

      if (needsTurnstileWidget) {
        setTurnstileToken('');
        setTurnstileReset((n) => n + 1);
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Network error while uploading preset.');
    } finally {
      setSubmitting(false);
    }
  };

  const clearServerState = () => {
    setServerError(null);
    setDuplicateMatch(null);
  };

  const modeToggle = (value: InputMode, label: string, icon: React.ReactNode) => {
    const on = mode === value;
    return (
      <button
        type="button"
        aria-pressed={on}
        onClick={() => {
          setMode(value);
          clearServerState();
        }}
        className={`te-btn-3d h-[24px] flex-1 sm:flex-none sm:w-[150px] px-2 flex items-center justify-center gap-1.5 font-mono text-te-xs font-bold tracking-wider uppercase cursor-pointer bg-te-control text-te-ink ${
          on ? 'te-btn-3d--pressed z-0' : 'z-10 hover:brightness-105'
        }`}
      >
        <Led on={on} />
        {icon}
        <span>{label}</span>
      </button>
    );
  };

  return (
    <ModalFrame
      label="Share a preset or pack in the EP–2350 library"
      onClose={onClose}
      onSubmit={handleSubmit}
      maxWidthClass="max-w-xl"
      title={
        <h2 className="h-[25px] flex items-center font-mono font-bold text-te-sm tracking-wider uppercase truncate">
          SHARE A PRESET OR PACK
        </h2>
      }
      footer={
        <>
          <button type="button" onClick={onClose} className={`${BTN_LIGHT} w-[90px]`}>
            CANCEL
          </button>
          <button type="submit" disabled={!canSubmit} className={BTN_ACCENT}>
            {submitting ? <Loader2 className="w-2.5 h-2.5 motion-safe:animate-spin" /> : <Upload className="w-2.5 h-2.5" />}
            {submitting ? 'PUBLISHING...' : 'PUBLISH TO LIBRARY'}
          </button>
        </>
      }
    >
      {/* 01. Source: an FX tool share link or a config.json */}
      <section className={CARD}>
        <div className={CARD_HEADER}>
          <span className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-te-sm font-bold text-te-accent">01.</span>
            <span className="font-te-bold text-te-md uppercase tracking-tight text-te-ink">SOURCE</span>
          </span>
          <span className="font-mono text-te-xs tracking-wider uppercase text-te-muted">JSON ONLY, NO ACCOUNT</span>
        </div>

        <div className="flex items-start relative -left-[1.5px] -top-[1.5px] pr-[3px] pb-[3px]" role="group" aria-label="Source type">
          {modeToggle('link', 'FX TOOL LINK', <Link2 className="w-2.5 h-2.5" />)}
          {modeToggle('json', 'CONFIG.JSON', <FileJson className="w-2.5 h-2.5" />)}
        </div>

        {mode === 'link' ? (
          <div>
            <label htmlFor="submit-share-url" className={LABEL}>
              SHARE LINK FROM THE FX TOOL
            </label>
            <textarea
              id="submit-share-url"
              rows={3}
              value={shareUrl}
              onChange={(e) => {
                setShareUrl(e.target.value);
                clearServerState();
              }}
              placeholder="https://ep-2350-fx-tool.xam-vz.workers.dev/#preset=eyJ..."
              className={`${FIELD} mt-1 py-1.5 resize-y`}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleFileLoad(file);
              }}
              className={`flex flex-col items-center justify-center gap-1.5 border border-dashed px-4 py-4 text-center transition-colors ${
                dragActive ? 'border-te-accent bg-te-accent/10' : 'border-te-line bg-te-field'
              }`}
            >
              <Upload className="h-3.5 w-3.5 text-te-muted" aria-hidden="true" />
              <p className="font-mono text-te-sm text-te-ink">
                Drop a <span className="font-bold">config.json</span> here or{' '}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="font-bold text-te-accent underline"
                >
                  choose a file
                </button>
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileLoad(file);
                }}
              />
            </div>

            <label htmlFor="submit-raw-json" className="sr-only">
              config.json contents
            </label>
            <textarea
              id="submit-raw-json"
              rows={4}
              value={rawJson}
              onChange={(e) => {
                setRawJson(e.target.value);
                clearServerState();
              }}
              placeholder='{"name": "MY PACK", "presets": [...]}'
              className={`${FIELD} py-1.5 resize-y text-te-xs`}
            />
          </div>
        )}

        {/* Live hardware check */}
        {preview.state === 'valid' && (
          <div className="border-t border-te-rule pt-2 flex flex-col gap-1.5" aria-live="polite">
            <span className="inline-flex items-center gap-1.5 font-mono text-te-xs font-bold tracking-wider uppercase text-te-ink">
              <CheckCircle2 className="h-3 w-3 text-te-accent" />
              READY FOR THE MIC / {preview.type === 'pack' ? '4-SLOT PACK' : 'SINGLE PRESET'}
            </span>
            <div className="flex flex-wrap gap-1">
              {preview.effects?.map((fx) => (
                <span key={fx} className={CHIP}>
                  {fx}
                </span>
              ))}
              {preview.mods?.map((m) => (
                <span key={m} className={CHIP_ACCENT}>
                  {m}
                </span>
              ))}
            </div>
            {preview.warnings && preview.warnings.length > 0 && (
              <p className="font-mono text-te-xs text-te-muted">Note: {preview.warnings[0].message}</p>
            )}
          </div>
        )}

        {preview.state === 'invalid' && (
          <div className="border-t border-te-rule pt-2 flex flex-col gap-1.5" role="alert">
            <span className="inline-flex items-center gap-1.5 font-mono text-te-xs font-bold tracking-wider uppercase text-te-accent">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              THE MIC WOULD REJECT THIS
            </span>
            {preview.parseError && <p className="font-mono text-te-sm text-te-ink">{preview.parseError}</p>}
            {preview.errors && preview.errors.length > 0 && (
              <ul className="list-disc space-y-1 pl-4 font-mono text-te-sm text-te-ink">
                {preview.errors.slice(0, 4).map((err, i) => (
                  <li key={i}>
                    {err.path ? <strong>{err.path}: </strong> : null}
                    {err.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* 02. Details shown in the library */}
      <section className={CARD}>
        <div className={CARD_HEADER}>
          <span className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-te-sm font-bold text-te-accent">02.</span>
            <span className="font-te-bold text-te-md uppercase tracking-tight text-te-ink">DETAILS</span>
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label htmlFor="submit-title" className={LABEL}>
              TITLE
            </label>
            <input
              id="submit-title"
              type="text"
              required
              maxLength={80}
              value={title}
              onChange={(e) => {
                setTitleTouched(true);
                setTitle(e.target.value);
              }}
              placeholder="Dub Echo Scream"
              className={`${FIELD} mt-1 h-[26px]`}
            />
          </div>
          <div>
            <label htmlFor="submit-author" className={LABEL}>
              AUTHOR (OPTIONAL)
            </label>
            <input
              id="submit-author"
              type="text"
              maxLength={40}
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder="Anonymous"
              className={`${FIELD} mt-1 h-[26px]`}
            />
          </div>
        </div>

        <div>
          <label htmlFor="submit-description" className={LABEL}>
            DESCRIPTION (OPTIONAL)
          </label>
          <textarea
            id="submit-description"
            rows={2}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What does it sound like? What do the handle and shake do?"
            className={`${FIELD} mt-1 py-1.5 resize-y`}
          />
        </div>

        {needsTurnstileWidget && libraryConfig.turnstileSiteKey ? (
          <div className="pt-1">
            <TurnstileWidget siteKey={libraryConfig.turnstileSiteKey} resetSignal={turnstileReset} onToken={setTurnstileToken} />
          </div>
        ) : (
          <p className="flex items-center gap-1.5 border-t border-te-rule pt-2 font-mono text-te-xs text-te-muted">
            <ShieldCheck className="h-3 w-3 text-te-ink shrink-0" />
            Local dev: the Cloudflare Turnstile check only runs in production.
          </p>
        )}
      </section>

      {serverError && (
        <div role="alert" className={`${CARD} border-te-accent`}>
          <span className="inline-flex items-center gap-1.5 font-mono text-te-sm text-te-ink">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-te-accent" />
            {serverError}
          </span>
          {duplicateMatch && (
            <div className="pr-[3px] pb-[3px]">
              <button type="button" onClick={() => onOpenExisting(duplicateMatch.id)} className={`${BTN_DARK} inline-flex`}>
                VIEW EXISTING{duplicateMatch.title ? `: ${duplicateMatch.title}` : ''}
              </button>
            </div>
          )}
        </div>
      )}
    </ModalFrame>
  );
};
