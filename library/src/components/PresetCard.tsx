import React from 'react';
import { ExternalLink, Eye, Flame, Sliders } from 'lucide-react';
import { formatRelativeDate, type PresetSummary } from '../api/client';

interface PresetCardProps {
  preset: PresetSummary;
  onInspect: (preset: PresetSummary) => void;
  onOpenInFxTool: (preset: PresetSummary) => void;
  onEffectClick: (effect: string) => void;
}

export const PresetCard: React.FC<PresetCardProps> = ({
  preset,
  onInspect,
  onOpenInFxTool,
  onEffectClick
}) => {
  const mods: string[] = [];
  if (preset.hasHandle) mods.push('HDL');
  if (preset.hasShake) mods.push('SHK');
  if (preset.hasLfo) mods.push('LFO');

  return (
    <article className="te-plate flex flex-col justify-between transition-transform duration-100 hover:-translate-y-0.5">
      {/* Top strip: Type + Use Count */}
      <div className="flex items-center justify-between border-b border-te-rule bg-te-canvas px-3.5 py-2">
        <span
          className={`inline-flex items-center gap-1 border border-te-edge px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider ${
            preset.type === 'pack' ? 'bg-te-ink text-white' : 'bg-te-surface text-te-ink'
          }`}
        >
          <Sliders className="h-2.5 w-2.5" />
          {preset.type === 'pack' ? '4-SLOT PACK' : 'PRESET'}
        </span>

        <span
          className="inline-flex items-center gap-1 font-mono text-[10.5px] font-bold text-te-ink"
          title="Times opened or downloaded"
        >
          <Flame className="h-3 w-3 text-te-accent" />
          {preset.useCount.toLocaleString()} {preset.useCount === 1 ? 'USE' : 'USES'}
        </span>
      </div>

      {/* Main body */}
      <div className="flex flex-1 flex-col p-3.5">
        <button
          type="button"
          onClick={() => onInspect(preset)}
          className="text-left focus:outline-none group"
        >
          <h2 className="font-te-bold text-[15px] leading-snug text-te-ink group-hover:text-te-accent transition-colors">
            {preset.title}
          </h2>
        </button>

        <div className="mt-1 flex items-center gap-2 font-mono text-[10px] text-te-muted">
          <span>BY {preset.authorName.toUpperCase()}</span>
          <span>•</span>
          <span>{formatRelativeDate(preset.createdAt)}</span>
        </div>

        <p className="mt-2.5 line-clamp-2 min-h-[32px] font-mono text-[11px] leading-relaxed text-te-ink/80">
          {preset.description || 'No description provided.'}
        </p>

        {/* Effects & Modulations */}
        <div className="mt-3 flex flex-wrap items-center gap-1">
          {preset.effects.map((fx) => (
            <button
              key={fx}
              type="button"
              onClick={() => onEffectClick(fx)}
              className="border border-te-line-strong bg-te-field px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-te-ink hover:border-te-edge hover:bg-te-accent hover:text-white transition-colors"
              title={`Filter by ${fx}`}
            >
              {fx}
            </button>
          ))}
          {mods.map((m) => (
            <span
              key={m}
              className="border border-te-edge/40 bg-te-ink/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-te-ink"
            >
              {m}
            </span>
          ))}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex items-center gap-2 border-t border-te-rule bg-te-field px-3.5 py-2.5">
        <a
          href={preset.fxToolUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => onOpenInFxTool(preset)}
          className="te-btn te-btn-accent h-8 flex-1 px-2.5 text-[10px] no-underline"
        >
          OPEN IN FX TOOL
          <ExternalLink className="h-3 w-3" />
        </a>
        <button
          type="button"
          onClick={() => onInspect(preset)}
          className="te-btn te-btn-neutral h-8 px-3 text-[10px]"
          aria-label={`Inspect ${preset.title}`}
        >
          <Eye className="h-3 w-3" />
          DETAILS
        </button>
      </div>
    </article>
  );
};
