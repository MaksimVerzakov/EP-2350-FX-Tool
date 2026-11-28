import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Loader2
} from 'lucide-react';
import {
  downloadPresetJson,
  fetchPresetDetail,
  formatRelativeDate,
  type PresetDetail,
  type PresetSummary
} from '../api/client';
import { BTN_DARK, BTN_LIGHT, CARD, CARD_HEADER, CHIP, CHIP_ACCENT, Led, ModalFrame } from './ui';

interface PresetDetailModalProps {
  presetId: string;
  initialSummary?: PresetSummary;
  onClose: () => void;
  onUseRecorded: (id: string) => void;
}

interface RawPresetSlot {
  pos?: number;
  name?: string;
  comment?: string;
  list?: Array<{ effect?: string; BUS?: number; [key: string]: unknown }>;
  handle?: { row?: number; target?: string; param?: string; depth?: number };
  shake?: { row?: number; param?: string; depth?: number };
  lfo?: { row?: number; target?: string; param?: string; shape?: string; speed?: number; depth?: number };
}

function extractSlots(detail: PresetDetail): RawPresetSlot[] {
  const cfg = detail.config;
  if (detail.type === 'pack' && Array.isArray(cfg.presets)) {
    return cfg.presets as RawPresetSlot[];
  }
  return [cfg as RawPresetSlot];
}

export const PresetDetailModal: React.FC<PresetDetailModalProps> = ({
  presetId,
  initialSummary,
  onClose,
  onUseRecorded
}) => {
  const [detail, setDetail] = useState<PresetDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchPresetDetail(presetId, controller.signal)
      .then((data) => {
        setDetail(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to load preset details.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [presetId]);

  const active = detail || initialSummary;

  const handleCopyLink = async () => {
    if (!active) return;
    try {
      await navigator.clipboard.writeText(active.fxToolUrl);
      setCopied(true);
      onUseRecorded(active.id);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be blocked in non-HTTPS contexts
    }
  };

  const handleDownload = () => {
    if (!detail) return;
    downloadPresetJson(detail.title, detail.type, detail.configJson);
    onUseRecorded(detail.id);
  };

  const handleOpenFxTool = () => {
    if (!active) return;
    onUseRecorded(active.id);
  };

  const modBadge = (label: string, text: string) => (
    <span className="inline-flex items-center gap-1.5">
      <span className={CHIP_ACCENT}>{label}</span>
      <span className="font-mono text-te-xs text-te-ink">{text}</span>
    </span>
  );

  const useCount = initialSummary?.useCount ?? active?.useCount ?? 0;

  return (
    <ModalFrame
      label={active ? `Preset details: ${active.title}` : 'Preset details'}
      onClose={onClose}
      title={
        <h2 className="h-[25px] flex items-center gap-2 font-mono font-bold text-te-sm tracking-wider uppercase truncate">
          <span className="text-white/70 shrink-0">{active?.type === 'pack' ? 'PACK' : 'PRESET'}</span>
          <span className="lib-selectable truncate">{active ? active.title : 'LOADING...'}</span>
        </h2>
      }
      footer={
        active && (
          <>
            <button type="button" onClick={handleCopyLink} className={`${BTN_LIGHT} w-[110px]`}>
              {copied ? <Check className="w-2.5 h-2.5 text-te-accent" /> : <Copy className="w-2.5 h-2.5" />}
              {copied ? 'COPIED' : 'COPY LINK'}
            </button>
            <button type="button" onClick={handleDownload} disabled={!detail} className={BTN_LIGHT}>
              <Download className="w-2.5 h-2.5" />
              DOWNLOAD JSON
            </button>
            <a href={active.fxToolUrl} target="_blank" rel="noopener noreferrer" onClick={handleOpenFxTool} className={BTN_DARK}>
              OPEN IN FX TOOL
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          </>
        )
      }
    >
      {/* Summary card */}
      {active && (
        <section className={CARD}>
          <div className={CARD_HEADER}>
            <p className="font-mono text-te-xs uppercase tracking-wider text-te-muted truncate">
              BY {active.authorName} / {formatRelativeDate(active.createdAt)}
            </p>
            <span
              className="shrink-0 h-[18px] px-1.5 flex items-center border border-te-ink/25 bg-te-field font-mono text-te-xs font-bold te-tabular text-te-ink"
              title="Times opened or downloaded"
            >
              {useCount.toLocaleString()} {useCount === 1 ? 'USE' : 'USES'}
            </span>
          </div>
          <p className="lib-selectable font-mono text-te-sm leading-snug text-te-ink">
            {active.description || 'No description.'}
          </p>
        </section>
      )}

      {loading && !detail && (
        <div className="flex items-center justify-center gap-2 py-8 font-mono text-te-xs font-bold tracking-wider uppercase text-te-muted">
          <Loader2 className="h-3 w-3 motion-safe:animate-spin text-te-accent" />
          LOADING CONFIG...
        </div>
      )}

      {error && (
        <div role="alert" className={`${CARD} flex-row items-center`}>
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-te-accent" />
          <span className="font-mono text-te-sm text-te-ink">{error}</span>
        </div>
      )}

      {/* One card per preset slot, like the effect cards on the FX chain board */}
      {detail &&
        extractSlots(detail).map((slot, idx) => {
          const slotNum = typeof slot.pos === 'number' ? slot.pos + 1 : idx + 1;
          const fxList = Array.isArray(slot.list) ? slot.list : [];
          return (
            <section key={idx} className={CARD}>
              <div className={CARD_HEADER}>
                <span className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-te-sm font-bold text-te-accent">{String(slotNum).padStart(2, '0')}.</span>
                  <span className="font-te-bold text-te-md uppercase tracking-tight text-te-ink truncate">
                    {slot.name || `PRESET ${slotNum}`}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-te-xs font-bold tracking-wider uppercase text-te-muted">{fxList.length} FX</span>
              </div>

              {slot.comment && <p className="lib-selectable font-mono text-te-xs text-te-muted">{slot.comment}</p>}

              {/* Signal chain in order */}
              <ol className="flex flex-wrap items-center gap-1" aria-label="Effect chain">
                {fxList.map((fx, fxIdx) => (
                  <li key={fxIdx} className={`${CHIP} inline-flex items-center gap-1`}>
                    <span className="text-te-muted">{fxIdx + 1}.</span>
                    {String(fx.effect || 'FX').toUpperCase()}
                    {fx.BUS === 2 && <span className="bg-te-ink text-white px-1">B2</span>}
                  </li>
                ))}
              </ol>

              {(slot.handle || slot.shake || slot.lfo) && (
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-te-rule pt-2">
                  {slot.handle &&
                    modBadge(
                      'HNDL',
                      slot.handle.target === 'lfo'
                        ? `LFO ${slot.handle.param}`
                        : `ROW ${(slot.handle.row ?? 0) + 1} ${slot.handle.param}`
                    )}
                  {slot.shake && modBadge('SHAKE', `ROW ${(slot.shake.row ?? 0) + 1} ${slot.shake.param}`)}
                  {slot.lfo &&
                    modBadge(
                      'LFO',
                      `${slot.lfo.shape || 'sine'} ${slot.lfo.speed ?? 1}Hz, ${
                        slot.lfo.target === 'lfo' ? `LFO ${slot.lfo.param}` : `ROW ${(slot.lfo.row ?? 0) + 1} ${slot.lfo.param}`
                      }`
                    )}
                </div>
              )}
            </section>
          );
        })}

      {/* Raw config.json */}
      {detail && (
        <section className="te-card-3d w-full border border-te-ink bg-te-surface flex flex-col rounded-none">
          <button
            type="button"
            onClick={() => setShowRawJson((v) => !v)}
            aria-expanded={showRawJson}
            className="flex w-full items-center gap-2 px-3 py-2 font-mono text-te-xs font-bold tracking-wider uppercase text-te-ink hover:text-te-accent"
          >
            <Led on={showRawJson} />
            <span className="flex-1 text-left">CONFIG.JSON</span>
            {showRawJson ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
          {showRawJson && (
            <pre className="lib-selectable max-h-56 overflow-auto border-t border-te-ink bg-te-edge p-3 font-mono text-te-xs leading-relaxed text-[#e5e6e6]">
              {JSON.stringify(detail.config, null, 2)}
            </pre>
          )}
        </section>
      )}
    </ModalFrame>
  );
};
