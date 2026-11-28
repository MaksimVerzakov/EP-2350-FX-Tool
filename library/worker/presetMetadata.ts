import {
  buildPackShareUrl,
  buildPresetShareUrl,
  decodeHashPayload,
  encodePackToHash,
  encodePresetToHash
} from '../../src/utils/presetUrl';
import { validatePresetInput } from '../../src/validation/presetTools';

export type LibraryEntryType = 'preset' | 'pack';

export interface SubmissionPayload {
  shareUrl?: unknown;
  configJson?: unknown;
  preset?: unknown;
}

export interface ValidatedSubmission {
  ok: true;
  type: LibraryEntryType;
  configJson: string;
  configObject: Record<string, unknown>;
  contentHash: string;
  effects: string[];
  hasHandle: boolean;
  hasShake: boolean;
  hasLfo: boolean;
  shareHash: string;
  fxToolUrl: string;
  warnings: Array<{ code?: string; path?: string; message: string; fix?: string }>;
  suggestedTitle: string;
}

export interface InvalidSubmission {
  ok: false;
  error: string;
  errors?: Array<{ code?: string; path?: string; message: string; fix?: string }>;
  warnings?: Array<{ code?: string; path?: string; message: string; fix?: string }>;
}

const ID_ALPHABET = '0123456789abcdefghijkmnopqrstuvwxyz';
const ID_LENGTH = 10;

export function generatePresetId(): string {
  const bytes = new Uint8Array(ID_LENGTH);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < ID_LENGTH; i++) {
    out += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  }
  return out;
}

export async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function isCustomSampleEffect(fx: Record<string, unknown>): boolean {
  const keys = Object.keys(fx).filter((k) => k !== 'effect' && k !== 'BUS' && k !== 'id');
  return keys.length > 0;
}

function extractPresetSignals(presets: Array<Record<string, unknown>>): {
  effects: string[];
  hasHandle: boolean;
  hasShake: boolean;
  hasLfo: boolean;
} {
  const effects = new Set<string>();
  let hasHandle = false;
  let hasShake = false;
  let hasLfo = false;

  for (const preset of presets) {
    if (preset.handle && typeof preset.handle === 'object') hasHandle = true;
    if (preset.shake && typeof preset.shake === 'object') hasShake = true;
    if (preset.lfo && typeof preset.lfo === 'object') hasLfo = true;

    const list = Array.isArray(preset.list) ? preset.list : [];
    for (const rawFx of list) {
      if (!rawFx || typeof rawFx !== 'object') continue;
      const fx = rawFx as Record<string, unknown>;
      const type = typeof fx.effect === 'string' ? fx.effect.toUpperCase() : '';
      if (!type) continue;
      // Hardware requires a trailing SAMPLE slot on every preset; only tag SAMPLE if customized.
      if (type === 'SAMPLE' && !isCustomSampleEffect(fx)) continue;
      effects.add(type);
    }
  }

  return {
    effects: Array.from(effects).sort(),
    hasHandle,
    hasShake,
    hasLfo
  };
}

function stripCustomSamplesFromPack(rawPack: Record<string, unknown>): Record<string, unknown> {
  if (!('samples' in rawPack)) return rawPack;
  const copy: Record<string, unknown> = { ...rawPack };
  delete copy.samples;
  return copy;
}

export function buildFxToolLink(
  type: LibraryEntryType,
  configObject: Record<string, unknown>,
  fxToolUrl: string
): { shareHash: string; fxToolUrl: string } {
  if (type === 'pack') {
    return {
      shareHash: encodePackToHash(configObject),
      fxToolUrl: buildPackShareUrl(fxToolUrl, configObject)
    };
  }
  const slot = typeof configObject.pos === 'number' ? configObject.pos : 0;
  return {
    shareHash: encodePresetToHash(configObject, slot),
    fxToolUrl: buildPresetShareUrl(fxToolUrl, configObject, slot)
  };
}

/**
 * Validates and normalizes a submitted preset or pack (from shareUrl, configJson, or preset object).
 * Reuses the repository's hardware validator and serializer so invalid chains are rejected at the API edge.
 */
export async function parseAndValidateSubmission(
  payload: SubmissionPayload,
  fxToolUrl: string
): Promise<ValidatedSubmission | InvalidSubmission> {
  let type: LibraryEntryType;
  let validationResult: Record<string, any>;

  if (typeof payload.shareUrl === 'string' && payload.shareUrl.trim().length > 0) {
    const decoded = decodeHashPayload(payload.shareUrl);
    if (!decoded) {
      return {
        ok: false,
        error: 'Could not decode shareUrl. Expected a #preset=... or #pack=... link from EP-2350 FX Tool.'
      };
    }
    if (decoded.type === 'preset') {
      type = 'preset';
      validationResult = validatePresetInput({ preset: decoded.hardwarePresetJson }, fxToolUrl);
    } else {
      type = 'pack';
      const cleaned = stripCustomSamplesFromPack(decoded.pack as unknown as Record<string, unknown>);
      // Re-serialize decoded pack through validatePresetInput via configJson
      const shareHash = encodePackToHash(cleaned);
      const rawDecodedPack = decodeHashPayload(shareHash);
      if (!rawDecodedPack || rawDecodedPack.type !== 'pack') {
        return { ok: false, error: 'Failed to normalize decoded pack.' };
      }
      // Decode base64url directly from shareHash to obtain hardware-scale config.json
      const encodedPart = shareHash.replace(/^#pack=/, '').split('&')[0];
      const normalized = encodedPart.replace(/-/g, '+').replace(/_/g, '/');
      const padLen = (4 - (normalized.length % 4)) % 4;
      const binary = atob(normalized + '='.repeat(padLen));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const hardwarePackObj = stripCustomSamplesFromPack(
        JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>
      );
      validationResult = validatePresetInput({ configJson: JSON.stringify(hardwarePackObj) }, fxToolUrl);
    }
  } else if (payload.configJson !== undefined) {
    type = 'pack';
    let packString: string;
    if (typeof payload.configJson === 'string') {
      try {
        const parsed = JSON.parse(payload.configJson);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          packString = JSON.stringify(stripCustomSamplesFromPack(parsed as Record<string, unknown>));
        } else {
          packString = payload.configJson;
        }
      } catch {
        packString = payload.configJson;
      }
    } else if (payload.configJson && typeof payload.configJson === 'object' && !Array.isArray(payload.configJson)) {
      packString = JSON.stringify(stripCustomSamplesFromPack(payload.configJson as Record<string, unknown>));
    } else {
      return { ok: false, error: 'configJson must be a JSON string or pack object.' };
    }
    validationResult = validatePresetInput({ configJson: packString }, fxToolUrl);
  } else if (payload.preset !== undefined) {
    if (!payload.preset || typeof payload.preset !== 'object' || Array.isArray(payload.preset)) {
      return { ok: false, error: 'preset must be a preset object.' };
    }
    type = 'preset';
    validationResult = validatePresetInput({ preset: payload.preset }, fxToolUrl);
  } else {
    return {
      ok: false,
      error: 'Provide one of: shareUrl (#preset= or #pack= link), configJson (4-preset pack), or preset (single preset object).'
    };
  }

  if (!validationResult.isValid) {
    return {
      ok: false,
      error: 'Preset failed EP-2350 hardware validation.',
      errors: Array.isArray(validationResult.errors) ? validationResult.errors : [],
      warnings: Array.isArray(validationResult.warnings) ? validationResult.warnings : []
    };
  }

  const normalizedObj: Record<string, unknown> =
    type === 'pack'
      ? stripCustomSamplesFromPack(validationResult.normalizedConfigJson as Record<string, unknown>)
      : ({ ...(validationResult.normalizedPresetJson as Record<string, unknown>), pos: 0 } as Record<string, unknown>);

  const canonicalJson = JSON.stringify(normalizedObj);
  const contentHash = await sha256Hex(`${type}:${canonicalJson}`);

  const presetList =
    type === 'pack' && Array.isArray(normalizedObj.presets)
      ? (normalizedObj.presets as Array<Record<string, unknown>>)
      : [normalizedObj];

  const signals = extractPresetSignals(presetList);
  const links = buildFxToolLink(type, normalizedObj, fxToolUrl);
  const suggestedTitle =
    typeof normalizedObj.name === 'string' && normalizedObj.name.trim()
      ? normalizedObj.name.trim()
      : type === 'pack'
        ? 'Untitled Pack'
        : 'Untitled Preset';

  return {
    ok: true,
    type,
    configJson: canonicalJson,
    configObject: normalizedObj,
    contentHash,
    effects: signals.effects,
    hasHandle: signals.hasHandle,
    hasShake: signals.hasShake,
    hasLfo: signals.hasLfo,
    shareHash: links.shareHash,
    fxToolUrl: links.fxToolUrl,
    warnings: Array.isArray(validationResult.warnings) ? validationResult.warnings : [],
    suggestedTitle
  };
}
