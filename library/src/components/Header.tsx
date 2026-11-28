import React from 'react';
import { ExternalLink, Layers, Upload } from 'lucide-react';

interface HeaderProps {
  theme: 'fx' | 'ting';
  onToggleTheme: () => void;
  totalCount: number;
  fxToolUrl: string;
  onSubmitHintClick: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  theme,
  onToggleTheme,
  totalCount,
  fxToolUrl,
  onSubmitHintClick
}) => {
  return (
    <header className="w-full border-b-2 border-te-edge bg-te-surface">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Left: EP-2350 Library identity */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center border-2 border-te-edge bg-te-header text-white shadow-[0_2px_0_rgb(var(--te-header-deep))]">
            <Layers className="h-5 w-5" strokeWidth={2.25} />
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <h1 className="font-te-bold text-lg tracking-tight text-te-ink sm:text-xl">
                EP–2350 <span className="text-te-accent">PRESETS LIBRARY</span>
              </h1>
              <span className="hidden rounded-sm border border-te-line-strong bg-te-canvas px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-te-muted sm:inline-block">
                {totalCount} {totalCount === 1 ? 'PATCH' : 'PATCHES'}
              </span>
            </div>
            <p className="font-mono text-[10.5px] text-te-muted">
              Community JSON presets &amp; 4-slot packs for the Teenage Engineering EP–2350 fx mic
            </p>
          </div>
        </div>

        {/* Right: Theme switch, FX Tool link, Submit button */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            className="te-btn te-btn-neutral h-8 px-2.5 text-[10px]"
            title="Switch between FX and TING colour palettes"
          >
            <span
              className="inline-block h-2 w-2 rounded-full border border-te-edge"
              style={{ backgroundColor: theme === 'fx' ? '#f15a22' : '#00503a' }}
            />
            {theme === 'fx' ? 'FX' : 'TING'}
          </button>

          <a
            href={fxToolUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="te-btn te-btn-neutral h-8 px-3 text-[10px] no-underline"
          >
            FX TOOL
            <ExternalLink className="h-3 w-3" />
          </a>

          <button
            type="button"
            onClick={onSubmitHintClick}
            className="te-btn te-btn-accent h-8 px-3 text-[10px]"
          >
            <Upload className="h-3 w-3" />
            SUBMIT PRESET
          </button>
        </div>
      </div>
    </header>
  );
};
