import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileJson,
  Link2,
  Loader2,
  ShieldCheck,
  Upload,
  X
} from 'lucide-react';
import { decodeHashPayload, encodePackToHash } from '../../../src/utils/presetUrl';
import { validatePresetInput } from '../../../src/validation/presetTools';
import {
  submitPreset,
  type LibraryConfig,
  type PresetDetail
} from '../api/client';
import { TurnstileWidget } from './TurnstileWidget';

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Submit preset to EP-2350 Library"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="lib-plate flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-te-edge bg-te-canvas px-4 py-3">
          <div>
            <h2 className="font-te-bold text-base uppercase text-te-ink">
              SUBMIT PRESET OR PACK
            </h2>
            <p className="font-mono text-[10px] text-te-muted">
              JSON-only • Hardware-validated • Anonymous upload (no account required)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close submit modal"
            className="te-btn-3d te-btn-3d--pressable lib-btn lib-btn-neutral h-8 w-8 p-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Input Mode Tabs */}
          <div className="flex items-center gap-1.5" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'link'}
              onClick={() => {
                setMode('link');
                setServerError(null);
                setDuplicateMatch(null);
              }}
              className={`te-btn-3d te-btn-3d--pressable lib-btn h-8 flex-1 px-3 text-[10px] ${
                mode === 'link' ? 'lib-btn-ink' : 'lib-btn-neutral'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              PASTE FX TOOL LINK
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'json'}
              onClick={() => {
                setMode('json');
                setServerError(null);
                setDuplicateMatch(null);
              }}
              className={`te-btn-3d te-btn-3d--pressable lib-btn h-8 flex-1 px-3 text-[10px] ${
                mode === 'json' ? 'lib-btn-ink' : 'lib-btn-neutral'
              }`}
            >
              <FileJson className="h-3.5 w-3.5" />
              UPLOAD / PASTE JSON
            </button>
          </div>

          {/* Source Input */}
          {mode === 'link' ? (
            <div>
              <label
                htmlFor="submit-share-url"
                className="block font-mono text-[10px] font-bold uppercase text-te-muted"
              >
                EP-2350 FX TOOL SHARE LINK (#preset= OR #pack=)
              </label>
              <textarea
                id="submit-share-url"
                rows={3}
                value={shareUrl}
                onChange={(e) => {
                  setShareUrl(e.target.value);
                  setServerError(null);
                  setDuplicateMatch(null);
                }}
                placeholder="https://ep-2350-fx-tool.xam-vz.workers.dev/#preset=eyJ..."
                className="mt-1 w-full border-[1.5px] border-te-edge bg-te-field p-2.5 font-mono text-[11px] text-te-ink placeholder:text-te-muted focus:border-te-accent focus:outline-none"
              />
            </div>
          ) : (
            <div className="space-y-2">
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
                className={`flex flex-col items-center justify-center gap-1.5 border-2 border-dashed px-4 py-4 text-center transition-colors ${
                  dragActive
                    ? 'border-te-accent bg-te-accent/10'
                    : 'border-te-line-strong bg-te-field'
                }`}
              >
                <Upload className="h-4 w-4 text-te-muted" />
                <p className="font-mono text-[10.5px] text-te-ink">
                  Drop a hardware <code className="font-bold">config.json</code> here, or{' '}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="font-bold text-te-accent underline"
                  >
                    browse file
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

              <textarea
                id="submit-raw-json"
                rows={4}
                value={rawJson}
                onChange={(e) => {
                  setRawJson(e.target.value);
                  setServerError(null);
                  setDuplicateMatch(null);
                }}
                placeholder='{"name": "MY PACK", "presets": [...]}'
                className="w-full border-[1.5px] border-te-edge bg-te-field p-2.5 font-mono text-[10.5px] text-te-ink placeholder:text-te-muted focus:border-te-accent focus:outline-none"
              />
            </div>
          )}

          {/* Live Hardware Validation Preview */}
          {preview.state === 'valid' && (
            <div className="border-[1.5px] border-emerald-700 bg-emerald-50/90 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase text-emerald-900">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                  HARDWARE VALID • {preview.type === 'pack' ? '4-SLOT PACK' : 'SINGLE PRESET'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {preview.effects?.map((fx) => (
                  <span
                    key={fx}
                    className="border border-emerald-800/30 bg-white px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-emerald-950"
                  >
                    {fx}
                  </span>
                ))}
                {preview.mods?.map((m) => (
                  <span
                    key={m}
                    className="border border-emerald-800/30 bg-emerald-900/10 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-emerald-950"
                  >
                    {m}
                  </span>
                ))}
              </div>
              {preview.warnings && preview.warnings.length > 0 && (
                <p className="font-mono text-[10px] text-amber-900">
                  Note: {preview.warnings[0].message}
                </p>
              )}
            </div>
          )}

          {preview.state === 'invalid' && (
            <div className="border-[1.5px] border-red-700 bg-red-50 p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase text-red-900">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-700" />
                VALIDATION FAILED
              </div>
              {preview.parseError && (
                <p className="font-mono text-[10.5px] text-red-800">{preview.parseError}</p>
              )}
              {preview.errors && preview.errors.length > 0 && (
                <ul className="list-disc space-y-1 pl-4 font-mono text-[10.5px] text-red-800">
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

          {/* Metadata Fields */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="submit-title"
                className="block font-mono text-[10px] font-bold uppercase text-te-muted"
              >
                TITLE *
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
                placeholder="e.g. Dub Echo Scream"
                className="mt-1 h-9 w-full border-[1.5px] border-te-edge bg-te-field px-2.5 font-mono text-[11px] font-semibold text-te-ink placeholder:text-te-muted focus:border-te-accent focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="submit-author"
                className="block font-mono text-[10px] font-bold uppercase text-te-muted"
              >
                AUTHOR (OPTIONAL)
              </label>
              <input
                id="submit-author"
                type="text"
                maxLength={40}
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder="Anonymous"
                className="mt-1 h-9 w-full border-[1.5px] border-te-edge bg-te-field px-2.5 font-mono text-[11px] font-semibold text-te-ink placeholder:text-te-muted focus:border-te-accent focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="submit-description"
              className="block font-mono text-[10px] font-bold uppercase text-te-muted"
            >
              DESCRIPTION (OPTIONAL)
            </label>
            <textarea
              id="submit-description"
              rows={2}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What does it sound like? How should someone use the handle or shake?"
              className="mt-1 w-full border-[1.5px] border-te-edge bg-te-field p-2.5 font-mono text-[11px] text-te-ink placeholder:text-te-muted focus:border-te-accent focus:outline-none"
            />
          </div>

          {/* Turnstile Verification */}
          {needsTurnstileWidget && libraryConfig.turnstileSiteKey ? (
            <div className="pt-1">
              <TurnstileWidget
                siteKey={libraryConfig.turnstileSiteKey}
                resetSignal={turnstileReset}
                onToken={setTurnstileToken}
              />
            </div>
          ) : (
            <div className="flex items-center gap-2 border border-te-line-strong bg-te-canvas px-3 py-2 font-mono text-[10px] text-te-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-te-ink" />
              Local dev mode: Cloudflare Turnstile is automatically enabled in production.
            </div>
          )}

          {/* Server / Duplicate Error */}
          {serverError && (
            <div className="border-[1.5px] border-red-700 bg-red-50 p-3 font-mono text-[11px] text-red-900 space-y-2">
              <p>{serverError}</p>
              {duplicateMatch && (
                <button
                  type="button"
                  onClick={() => onOpenExisting(duplicateMatch.id)}
                  className="te-btn-3d te-btn-3d--pressable lib-btn lib-btn-ink h-7 px-3 text-[10px]"
                >
                  VIEW EXISTING{duplicateMatch.title ? `: ${duplicateMatch.title}` : ''}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t-2 border-te-edge bg-te-canvas px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="te-btn-3d te-btn-3d--pressable lib-btn lib-btn-neutral h-9 px-4 text-[10.5px]"
          >
            CANCEL
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="te-btn-3d te-btn-3d--pressable lib-btn lib-btn-accent h-9 px-5 text-[10.5px] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            {submitting ? 'PUBLISHING...' : 'PUBLISH TO LIBRARY'}
          </button>
        </div>
      </form>
    </div>
  );
};
