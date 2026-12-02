import React from 'react';
import { ExternalLink } from 'lucide-react';
import { ThemeMode } from '../types/config';
import { bottomBevelPoints, rightBevelPoints, useBlockWidth } from './useBlockWidth';
import { themeColor } from '../theme/tokens';

interface LibraryModuleProps {
  theme: ThemeMode;
  /** Community pack library (opens in a new tab). */
  libraryUrl: string;
  /** Opens the library's share form pre-filled with the open pack. */
  onPublishPack?: () => void;
}

const EDGE = '#141617';
/** Same 3-cell height and 25px header row as the other top blocks. */
const BLOCK_H = 76;
const HEADER_H = 25;
/**
 * Desktop face is 126px wide (sm:w-[126px]): 5 grid cells (+1px for the borders), half the other blocks. With its
 * 5px bevel and the 19px gap it takes 6 cells, which is what is free between the logo and the mic connector
 * from 1024px up. On phones it stretches to the FX card's width like the other blocks.
 */

const Ring: React.FC<{ pos: string; tone: string }> = ({ pos, tone }) => (
  <span className={`w-[11px] h-[11px] rounded-full border absolute ${pos} pointer-events-none ${tone}`} />
);

/**
 * Top-bar block for the community pack library: the ink header opens the library, the bar below
 * publishes the open pack to it. It sits next to the pack selector, since a library entry is a pack.
 */
export const LibraryModule: React.FC<LibraryModuleProps> = ({ theme, libraryUrl, onPublishPack }) => {
  const isTing = theme === 'ting';
  const [wrapRef, W] = useBlockWidth<HTMLDivElement>();
  const lightRing = 'border-te-ink/40';

  return (
    <div ref={wrapRef} className="w-full sm:w-auto relative -left-[5px] -top-[5px] pr-[5px] pb-[5px]" data-testid="library-module">
      <svg
        className="absolute inset-0 pointer-events-none"
        style={{ width: W + 5, height: BLOCK_H + 5 }}
        viewBox={`0 0 ${W + 5} ${BLOCK_H + 5}`}
        fill="none"
        aria-hidden="true"
      >
        <polygon points={bottomBevelPoints(0, W - 1, BLOCK_H)} fill={themeColor('bevel', isTing)} stroke={EDGE} strokeWidth="0.9" strokeLinejoin="round" />
        <polygon points={rightBevelPoints(W, 0, HEADER_H)} fill={themeColor('ink-deep', isTing)} stroke={EDGE} strokeWidth="0.9" strokeLinejoin="round" />
        <polygon points={rightBevelPoints(W, HEADER_H, BLOCK_H - 1)} fill={themeColor('bevel', isTing)} stroke={EDGE} strokeWidth="0.9" strokeLinejoin="round" />
      </svg>

      <div
        className="relative z-10 flex flex-col w-full sm:w-[126px] border border-te-edge"
        style={{ height: BLOCK_H }}
      >
        {/* Header: opens the library */}
        <a
          href={libraryUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Browse packs other people shared (opens the library in a new tab)"
          aria-label="Browse the pack library (opens in a new tab)"
          className="relative flex items-center justify-center gap-1 border-b border-te-edge bg-te-ink hover:bg-te-ink-hover transition-colors no-underline group focus:outline-none focus-visible:ring-2 focus-visible:ring-te-accent focus-visible:ring-inset"
          style={{ height: HEADER_H }}
        >
          <Ring pos="left-[7px] top-[6px]" tone="border-white/40 group-hover:border-white/70" />
          <span className="font-te-medium text-te-sm tracking-wider uppercase leading-none text-white">library</span>
          <ExternalLink className="w-2.5 h-2.5 text-white/80 shrink-0" aria-hidden="true" />
          <Ring pos="right-[7px] top-[6px]" tone="border-white/40 group-hover:border-white/70" />
        </a>

        {/* Body: publish the open pack */}
        <div className="relative flex-1 flex items-center px-[24px] bg-te-face">
          <Ring pos="top-[7px] left-[7px]" tone={lightRing} />
          <Ring pos="top-[7px] right-[7px]" tone={lightRing} />
          <Ring pos="bottom-[7px] left-[7px]" tone={lightRing} />
          <Ring pos="bottom-[7px] right-[7px]" tone={lightRing} />
          {onPublishPack && (
            <button
              type="button"
              onClick={onPublishPack}
              title="Share this whole pack (one config.json) in the community library"
              className="w-full h-[24px] flex items-center justify-center border bg-te-ink border-te-ink-deep hover:bg-te-accent text-white font-mono text-te-sm font-bold tracking-wider uppercase cursor-pointer transition-colors"
            >
              publish
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
