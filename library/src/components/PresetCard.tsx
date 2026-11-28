import React from 'react';
import { ExternalLink } from 'lucide-react';
import { formatRelativeDate, type PresetSummary } from '../api/client';

interface PresetCardProps {
  preset: PresetSummary;
  onInspect: (preset: PresetSummary) => void;
  onOpenInFxTool: (preset: PresetSummary) => void;
  onEffectClick: (effect: string) => void;
}

/** Library entry, drawn like an effect card on the FX tool's FX chain board. */
export const PresetCard: React.FC<PresetCardProps> = ({ preset, onInspect, onOpenInFxTool, onEffectClick }) => {
  const mods: string[] = [];
  if (preset.hasHandle) mods.push('HNDL');
  if (preset.hasShake) mods.push('SHAKE');
  if (preset.hasLfo) mods.push('LFO');
  const isPack = preset.type === 'pack';

  return (
    <article className="te-card-3d w-full border border-te-ink bg-te-surface p-3 flex flex-col gap-2 rounded-none">
      {/* Header bar: type + title, use count on the right */}
      <div className="flex items-start justify-between gap-2 border-b border-te-rule pb-1.5">
        <button type="button" onClick={() => onInspect(preset)} className="group min-w-0 text-left flex items-baseline gap-2">
          <span className="font-mono text-te-sm font-bold text-te-accent shrink-0">{isPack ? 'PACK' : 'PRST'}</span>
          <h3 className="lib-selectable font-te-bold text-te-md uppercase tracking-tight text-te-ink group-hover:text-te-accent transition-colors line-clamp-2">
            {preset.title}
          </h3>
        </button>
        <span
          className="shrink-0 h-[18px] px-1.5 flex items-center border border-te-ink/25 bg-te-field font-mono text-te-xs font-bold te-tabular text-te-ink"
          title="Times opened or downloaded"
        >
          {preset.useCount.toLocaleString()} {preset.useCount === 1 ? 'USE' : 'USES'}
        </span>
      </div>

      <p className="font-mono text-te-xs uppercase tracking-wider text-te-muted truncate">
        BY {preset.authorName} / {formatRelativeDate(preset.createdAt)}
      </p>

      <p className="lib-selectable line-clamp-2 min-h-[28px] font-mono text-te-sm leading-snug text-te-ink">
        {preset.description || 'No description.'}
      </p>

      {/* Effects (click to filter) and modulation sources */}
      <div className="flex flex-wrap items-center gap-1">
        {preset.effects.map((fx) => (
          <button
            key={fx}
            type="button"
            onClick={() => onEffectClick(fx)}
            title={`Show only presets with ${fx}`}
            className="text-te-xs font-mono font-bold border border-te-ink text-te-ink px-1.5 py-0.5 rounded-[1px] uppercase tracking-tight hover:bg-te-ink hover:text-white transition-colors"
          >
            {fx}
          </button>
        ))}
        {mods.map((m) => (
          <span key={m} className="text-te-xs font-mono font-bold bg-te-accent text-white px-1.5 py-0.5 rounded-[1px] uppercase tracking-tight">
            {m}
          </span>
        ))}
      </div>

      {/* Actions */}
      <div className="mt-auto pt-1 flex items-start gap-[10px] pr-[3px] pb-[3px]">
        <a
          href={preset.fxToolUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => onOpenInFxTool(preset)}
          className="te-btn-3d te-btn-3d--pressable te-btn-3d--dark flex-1 h-[26px] flex items-center justify-center gap-1.5 font-mono text-te-xs font-bold tracking-widest uppercase cursor-pointer bg-te-ink hover:bg-te-ink-hover text-white no-underline"
        >
          OPEN IN FX TOOL
          <ExternalLink className="w-2.5 h-2.5" />
        </a>
        <button
          type="button"
          onClick={() => onInspect(preset)}
          aria-label={`Details for ${preset.title}`}
          className="te-btn-3d te-btn-3d--pressable h-[26px] w-[76px] flex items-center justify-center font-mono text-te-xs font-bold tracking-widest uppercase cursor-pointer bg-te-control text-te-ink hover:brightness-105"
        >
          DETAILS
        </button>
      </div>
    </article>
  );
};
