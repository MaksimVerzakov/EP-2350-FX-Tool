import React from 'react';
import { ExternalLink, Upload } from 'lucide-react';
import { bottomBevelPoints, rightBevelPoints, useBlockWidth } from '../../../src/components/useBlockWidth';
import { themeColor } from '../../../src/theme/tokens';

interface HeaderProps {
  theme: 'fx' | 'ting';
  onChangeTheme: (theme: 'fx' | 'ting') => void;
  totalCount: number;
  fxToolUrl: string;
  onSubmitHintClick: () => void;
}

/** The four screw holes in the corners of a TE module face. */
const Screws: React.FC<{ tone?: 'ink' | 'edge' }> = ({ tone = 'ink' }) => {
  const cls = `w-[11px] h-[11px] rounded-full border absolute pointer-events-none ${
    tone === 'edge' ? 'border-te-edge/55' : 'border-te-ink/40'
  }`;
  return (
    <>
      <span className={`${cls} top-[7px] left-[7px]`} />
      <span className={`${cls} top-[7px] right-[7px]`} />
      <span className={`${cls} bottom-[7px] left-[7px]`} />
      <span className={`${cls} bottom-[7px] right-[7px]`} />
    </>
  );
};

/**
 * Top banner, built like the FX tool's: two 10 x 3 cell modules with 45° bevels.
 * Left: [EP] badge with the TING / FX theme switch and the LIBRARY label.
 * Right: SUBMIT / FX TOOL actions above a dark readout with the patch count.
 */
export const Header: React.FC<HeaderProps> = ({
  theme,
  onChangeTheme,
  totalCount,
  fxToolUrl,
  onSubmitHintClick
}) => {
  const isTing = theme === 'ting';
  const [logoRef, logoW] = useBlockWidth<HTMLDivElement>();
  const [actionsRef, actionsW] = useBlockWidth<HTMLDivElement>();

  return (
    <header className="w-full flex flex-col sm:flex-row items-stretch sm:items-start justify-between gap-[19px] sm:gap-4 sm:h-[75px] select-none">
      {/* Left module: EP badge + theme switch + LIBRARY */}
      <div ref={logoRef} className="w-full sm:w-auto relative -left-[5px] -top-[5px] pr-[5px] pb-[5px]">
        <svg
          className="absolute inset-0 pointer-events-none"
          style={{ width: logoW + 5, height: 81 }}
          viewBox={`0 0 ${logoW + 5} 81`}
          fill="none"
          aria-hidden="true"
        >
          <polygon points={bottomBevelPoints(0, 100)} fill="#f15a22" stroke="#141617" strokeWidth="0.9" strokeLinejoin="round" />
          <polygon
            points={bottomBevelPoints(100, logoW - 1)}
            fill={themeColor('bevel', isTing)}
            stroke="#141617"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <polygon points={rightBevelPoints(logoW, 0, 25)} fill="#000000" stroke="#141617" strokeWidth="0.9" strokeLinejoin="round" />
          <polygon
            points={rightBevelPoints(logoW, 25, 75)}
            fill={themeColor('bevel', isTing)}
            stroke="#141617"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
        </svg>

        <div className="relative z-10 flex w-full sm:w-[251px] h-[76px] border border-te-edge">
          <div className="w-[100px] h-full flex items-center justify-center relative border-r border-te-edge bg-te-accent">
            <Screws tone="edge" />
            <h1 className="font-te-regular text-[44px] leading-none tracking-tight text-[#e5e6e6] [-webkit-text-stroke:0.8px_#141617] translate-y-[1px]">
              EP
              <span className="sr-only">–2350 presets library</span>
            </h1>
          </div>

          <div className="flex-1 min-w-0 h-full flex flex-col">
            <div className="h-[25px] grid grid-cols-2 sm:grid-cols-[75px_1fr] border-b border-te-edge" role="group" aria-label="Theme selector">
              <button
                type="button"
                onClick={() => onChangeTheme('ting')}
                className="bg-[#00503a] hover:bg-[#006348] border-r border-te-edge relative flex items-center justify-center cursor-pointer transition-colors group"
                title="Switch to TING theme (Original EP–2350)"
                aria-pressed={isTing}
              >
                <span
                  className={`w-[11px] h-[11px] rounded-full border absolute left-[7px] top-[6px] ${
                    isTing ? 'bg-te-accent border-te-edge' : 'border-white/40 group-hover:border-white/70'
                  }`}
                />
                <span className={`font-te-medium text-te-sm tracking-wider uppercase leading-none pl-3.5 ${isTing ? 'text-white' : 'text-white/75 group-hover:text-white'}`}>
                  TING
                </span>
              </button>
              <button
                type="button"
                onClick={() => onChangeTheme('fx')}
                className="bg-te-edge hover:bg-[#272a2c] relative flex items-center justify-center cursor-pointer transition-colors group"
                title="Switch to FX theme (EP–2350 FX)"
                aria-pressed={!isTing}
              >
                <span className={`font-te-medium text-te-sm tracking-wider uppercase leading-none pr-3.5 ${!isTing ? 'text-white' : 'text-white/75 group-hover:text-white'}`}>
                  FX
                </span>
                <span
                  className={`w-[11px] h-[11px] rounded-full border absolute right-[7px] top-[6px] ${
                    !isTing ? 'bg-te-accent border-te-edge' : 'border-white/40 group-hover:border-white/70'
                  }`}
                />
              </button>
            </div>

            <div className="flex-1 flex items-center justify-center relative bg-te-face">
              <Screws />
              <span className="font-te-regular text-te-md tracking-wider uppercase leading-none text-te-ink">LIBRARY</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right module: actions + patch count readout */}
      <div ref={actionsRef} className="w-full sm:w-auto relative -left-[5px] -top-[5px] pr-[5px] pb-[5px]">
        <svg
          className="absolute inset-0 pointer-events-none"
          style={{ width: actionsW + 5, height: 81 }}
          viewBox={`0 0 ${actionsW + 5} 81`}
          fill="none"
          aria-hidden="true"
        >
          <polygon
            points={bottomBevelPoints(0, actionsW - 1)}
            fill={themeColor('bevel', isTing)}
            stroke="#141617"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <polygon
            points={rightBevelPoints(actionsW, 0, 25)}
            fill={themeColor('ink-deep', isTing)}
            stroke="#141617"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <polygon
            points={rightBevelPoints(actionsW, 25, 75)}
            fill={themeColor('bevel', isTing)}
            stroke="#141617"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
        </svg>

        <div className="relative z-10 flex flex-col w-full sm:w-[251px] h-[76px] border border-te-edge">
          <div className="h-[25px] grid grid-cols-2 sm:grid-cols-[125px_1fr] border-b border-te-edge" role="group" aria-label="Library actions">
            <button
              type="button"
              onClick={onSubmitHintClick}
              className="bg-te-accent hover:bg-te-accent-hover border-r border-te-edge relative flex items-center justify-center gap-1 cursor-pointer transition-colors"
              title="Share a preset or pack with the community"
            >
              <span className="w-[11px] h-[11px] rounded-full border border-te-edge/55 absolute left-[7px] top-[6px]" />
              <Upload className="w-2.5 h-2.5 text-white shrink-0 ml-2.5" />
              <span className="font-te-medium text-te-sm tracking-wider uppercase leading-none text-white">SUBMIT</span>
            </button>
            <a
              href={fxToolUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-te-ink hover:bg-te-ink-hover relative flex items-center justify-center gap-1 cursor-pointer transition-colors group no-underline"
              title="Open the EP–2350 FX tool in a new tab"
            >
              <span className="font-te-medium text-te-sm tracking-wider uppercase leading-none text-white">FX TOOL</span>
              <ExternalLink className="w-2.5 h-2.5 text-white shrink-0 mr-2.5" />
              <span className="w-[11px] h-[11px] rounded-full border border-white/40 group-hover:border-white/70 absolute right-[7px] top-[6px]" />
            </a>
          </div>

          <div className="flex-1 flex items-center px-[24px] relative bg-te-face">
            <Screws />
            <div className="w-full h-[24px] flex items-center justify-between border bg-te-ink border-te-ink-deep px-2 font-mono text-te-sm font-bold tracking-wider uppercase text-white">
              <span className="text-white/60">SHARED</span>
              <span className="te-tabular" aria-live="polite">
                {totalCount} {totalCount === 1 ? 'PATCH' : 'PATCHES'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
