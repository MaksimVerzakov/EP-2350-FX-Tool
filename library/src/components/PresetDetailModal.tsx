import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Flame,
  Loader2,
  X
} from 'lucide-react';
import {
  downloadPresetJson,
  fetchPresetDetail,
  formatRelativeDate,
  type PresetDetail,
  type PresetSummary
} from '../api/client';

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={active ? `Preset details: ${active.title}` : 'Preset details'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lib-plate flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b-2 border-te-edge bg-te-canvas px-4 py-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {active && (
                <span
                  className={`border border-te-edge px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase ${
                    active.type === 'pack' ? 'bg-te-ink text-white' : 'bg-te-surface text-te-ink'
                  }`}
                >
                  {active.type === 'pack' ? '4-SLOT PACK' : 'SINGLE PRESET'}
                </span>
              )}
              {active && (
                <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-bold text-te-ink">
                  <Flame className="h-3 w-3 text-te-accent" />
                  {(initialSummary?.useCount ?? active.useCount).toLocaleString()} USES
                </span>
              )}
            </div>
            <h2 className="mt-1 font-te-bold text-lg text-te-ink">
              {active ? active.title : 'Loading...'}
            </h2>
            {active && (
              <p className="font-mono text-[10.5px] text-te-muted">
                BY {active.authorName.toUpperCase()} • {formatRelativeDate(active.createdAt)} • ID: {active.id}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="te-btn-3d te-btn-3d--pressable lib-btn lib-btn-neutral h-8 w-8 p-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loading && !detail && (
            <div className="flex items-center justify-center gap-2 py-10 font-mono text-xs text-te-muted">
              <Loader2 className="h-4 w-4 animate-spin text-te-accent" />
              LOADING HARDWARE CONFIG...
            </div>
          )}

          {error && (
            <div className="border border-red-600 bg-red-50 p-3 font-mono text-xs text-red-800">
              {error}
            </div>
          )}

          {active && (
            <p className="font-mono text-[11.5px] leading-relaxed text-te-ink">
              {active.description || 'No description provided.'}
            </p>
          )}

          {/* Effect Chain Breakdown */}
          {detail && (
            <div className="space-y-3">
              <h3 className="font-mono text-[10px] font-bold uppercase tracking-wider text-te-muted">
                EFFECT CHAIN BREAKDOWN
              </h3>
              {extractSlots(detail).map((slot, idx) => {
                const slotNum = typeof slot.pos === 'number' ? slot.pos + 1 : idx + 1;
                const fxList = Array.isArray(slot.list) ? slot.list : [];
                return (
                  <div
                    key={idx}
                    className="border border-te-line-strong bg-te-field p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold uppercase text-te-ink">
                        {detail.type === 'pack' ? `SLOT ${slotNum}: ` : ''}
                        {slot.name || `PRESET ${slotNum}`}
                      </span>
                      <span className="font-mono text-[9.5px] text-te-muted">
                        {fxList.length} {fxList.length === 1 ? 'BLOCK' : 'BLOCKS'}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {fxList.map((fx, fxIdx) => (
                        <span
                          key={fxIdx}
                          className="inline-flex items-center gap-1 border border-te-edge/60 bg-te-surface px-2 py-0.5 font-mono text-[10px] font-bold text-te-ink"
                        >
                          <span className="text-te-muted">{fxIdx + 1}.</span>
                          {String(fx.effect || 'FX').toUpperCase()}
                          {fx.BUS === 2 && (
                            <span className="ml-0.5 bg-te-ink px-1 text-[8.5px] text-white">B2</span>
                          )}
                        </span>
                      ))}
                    </div>

                    {(slot.handle || slot.shake || slot.lfo) && (
                      <div className="mt-2 flex flex-wrap gap-2 border-t border-te-rule pt-2 font-mono text-[10px] text-te-muted">
                        {slot.handle && (
                          <span>
                            <strong className="text-te-ink">HANDLE:</strong>{' '}
                            {slot.handle.target === 'lfo'
                              ? `LFO.${slot.handle.param}`
                              : `ROW ${(slot.handle.row ?? 0) + 1}.${slot.handle.param}`}
                          </span>
                        )}
                        {slot.shake && (
                          <span>
                            <strong className="text-te-ink">SHAKE:</strong> ROW{' '}
                            {(slot.shake.row ?? 0) + 1}.{slot.shake.param}
                          </span>
                        )}
                        {slot.lfo && (
                          <span>
                            <strong className="text-te-ink">LFO:</strong> {slot.lfo.shape || 'sine'} @{' '}
                            {slot.lfo.speed ?? 1}Hz →{' '}
                            {slot.lfo.target === 'lfo'
                              ? `LFO.${slot.lfo.param}`
                              : `ROW ${(slot.lfo.row ?? 0) + 1}.${slot.lfo.param}`}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Collapsible Raw JSON */}
              <div className="border border-te-line-strong">
                <button
                  type="button"
                  onClick={() => setShowRawJson((v) => !v)}
                  className="flex w-full items-center justify-between bg-te-canvas px-3 py-2 font-mono text-[10px] font-bold uppercase text-te-ink hover:bg-te-face-hover"
                >
                  <span>RAW HARDWARE JSON</span>
                  {showRawJson ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                </button>
                {showRawJson && (
                  <pre className="max-h-56 overflow-auto bg-[#141617] p-3 font-mono text-[10.5px] leading-relaxed text-[#e5e6e6]">
                    {JSON.stringify(detail.config, null, 2)}
                  </pre>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Actions */}
        {active && (
          <div className="flex flex-wrap items-center gap-2 border-t-2 border-te-edge bg-te-canvas px-4 py-3">
            <a
              href={active.fxToolUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleOpenFxTool}
              className="te-btn-3d te-btn-3d--pressable lib-btn lib-btn-accent h-9 flex-1 px-4 text-[10.5px] no-underline"
            >
              OPEN IN FX TOOL
              <ExternalLink className="h-3.5 w-3.5" />
            </a>

            <button
              type="button"
              onClick={handleDownload}
              disabled={!detail}
              className="te-btn-3d te-btn-3d--pressable lib-btn lib-btn-neutral h-9 px-3.5 text-[10.5px] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              DOWNLOAD JSON
            </button>

            <button
              type="button"
              onClick={handleCopyLink}
              className="te-btn-3d te-btn-3d--pressable lib-btn lib-btn-neutral h-9 px-3.5 text-[10.5px]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-te-accent" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'COPIED' : 'COPY LINK'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
