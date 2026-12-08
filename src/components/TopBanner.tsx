import React from 'react';
import { HelpCircle } from 'lucide-react';
import { ThemeMode } from '../types/config';
import { bottomBevelPoints, rightBevelPoints, useBlockWidth } from './useBlockWidth';
import { themeColor } from '../theme/tokens';

export type AppView = 'library' | 'editor' | 'samples' | 'help';

interface TopBannerProps {
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  view: AppView;
  onChangeView: (view: AppView) => void;
  /** Samples needs the mic: its tab is greyed out until the mic is connected. */
  isDeviceConnected: boolean;
  /** Device connector block ("Plug in"), on the right of the top bar. */
  deviceConnector?: React.ReactNode;
}

const TABS: { id: Exclude<AppView, 'help'>; label: string; title: string }[] = [
  { id: 'library', label: 'LIBRARY', title: 'Find a pack, import one or start a new one' },
  { id: 'editor', label: 'EDITOR', title: 'Edit the open pack' },
  { id: 'samples', label: 'SAMPLES', title: 'Load your own WAVs into the four sample slots' }
];

export const TopBanner: React.FC<TopBannerProps> = ({
  theme,
  onChangeTheme,
  view,
  onChangeView,
  isDeviceConnected,
  deviceConnector
}) => {
  const isTing = theme === 'ting';
  const [logoRef, logoW] = useBlockWidth<HTMLDivElement>();

  return (
    <div className="w-full flex flex-col md:flex-row items-stretch sm:items-center md:items-start justify-between gap-0 sm:gap-4 pb-3 md:pb-0 md:h-[100px] select-none transition-colors">
      {/* 1. Iconic TE Modular Badge with Integrated [TING] [FX] Theme Switcher */}
      <div className="w-full sm:w-auto flex flex-col items-start">
        <div ref={logoRef} className="w-full sm:w-auto relative -left-[5px] -top-[5px] pr-[5px] pb-[5px]">
          {/* 45° Axonometric Extruded 3D Bevels (Bottom & Right) */}
          <svg
            className="absolute inset-0 pointer-events-none"
            style={{ width: logoW + 5, height: 81 }}
            viewBox={`0 0 ${logoW + 5} 81`}
            fill="none"
          >
            {/* Bottom bevel under [EP] */}
            <polygon
              points={bottomBevelPoints(0, 100)}
              fill="#f15a22"
              stroke="#141617"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            {/* Bottom bevel under [TOOL] */}
            <polygon
              points={bottomBevelPoints(100, logoW - 1)}
              fill={themeColor('bevel', isTing)}
              stroke="#141617"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            {/* Right bevel beside [FX] */}
            <polygon
              points={rightBevelPoints(logoW, 0, 25)}
              fill="#000000"
              stroke="#141617"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            {/* Right bevel beside [TOOL] */}
            <polygon
              points={rightBevelPoints(logoW, 25, 75)}
              fill={themeColor('bevel', isTing)}
              stroke="#141617"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
          </svg>

          {/* Front Modular Blocks: 10 x 3 grid cells of 25px (251px x 76px, borders on the grid lines) */}
          <div className="relative z-10 flex w-full sm:w-[251px] h-[76px] border border-te-edge">
            {/* Left [EP] Block (4 cells wide, 2 rows tall) */}
            <div className="w-[100px] h-full flex items-center justify-center relative border-r border-te-edge bg-te-accent">
              {/* 4 Corner Modular Circles */}
              <span className="w-[11px] h-[11px] rounded-full border border-te-edge/55 absolute top-[7px] left-[7px]" />
              <span className="w-[11px] h-[11px] rounded-full border border-te-edge/55 absolute top-[7px] right-[7px]" />
              <span className="w-[11px] h-[11px] rounded-full border border-te-edge/55 absolute bottom-[7px] left-[7px]" />
              <span className="w-[11px] h-[11px] rounded-full border border-te-edge/55 absolute bottom-[7px] right-[7px]" />

              <span className="font-te-regular text-[44px] leading-none tracking-tight text-[#e5e6e6] [-webkit-text-stroke:0.8px_#141617] translate-y-[1px]">
                EP
              </span>
            </div>

            {/* Right 2-Row Stack: Top = [TING][FX], Bottom = [TOOL] */}
            <div className="flex-1 min-w-0 h-full flex flex-col">
              {/* Row 1: [TING] and [FX] Theme Picker Blocks */}
              <div
                className="h-[25px] grid grid-cols-2 sm:grid-cols-[75px_1fr] border-b border-te-edge"
                role="group"
                aria-label="Theme selector"
              >
                {/* [TING] Block (Green) */}
                <button
                  type="button"
                  onClick={() => onChangeTheme('ting')}
                  className="bg-[#00503a] hover:bg-[#006348] border-r border-te-edge relative flex items-center justify-center cursor-pointer transition-colors group focus:outline-none"
                  title="Switch to TING theme (Original EP–2350)"
                  aria-pressed={isTing}
                >
                  <span
                    className={`w-[11px] h-[11px] rounded-full border absolute left-[7px] top-[6px] transition-all shrink-0 ${
                      isTing
                        ? 'bg-te-accent border-te-edge'
                        : 'border-white/40 group-hover:border-white/70'
                    }`}
                  />
                  <span
                    className={`font-te-medium text-te-sm tracking-wider uppercase leading-none pl-3.5 transition-colors ${
                      isTing ? 'text-white' : 'text-white/75 group-hover:text-white'
                    }`}
                  >
                    TING
                  </span>
                </button>

                {/* [FX] Block (Black) */}
                <button
                  type="button"
                  onClick={() => onChangeTheme('fx')}
                  className="bg-te-edge hover:bg-[#272a2c] relative flex items-center justify-center cursor-pointer transition-colors group focus:outline-none"
                  title="Switch to FX theme (EP–2350 FX)"
                  aria-pressed={!isTing}
                >
                  <span
                    className={`font-te-medium text-te-sm tracking-wider uppercase leading-none pr-3.5 transition-colors ${
                      !isTing ? 'text-white' : 'text-white/75 group-hover:text-white'
                    }`}
                  >
                    FX
                  </span>
                  <span
                    className={`w-[11px] h-[11px] rounded-full border absolute right-[7px] top-[6px] transition-all shrink-0 ${
                      !isTing
                        ? 'bg-te-accent border-te-edge'
                        : 'border-white/40 group-hover:border-white/70'
                    }`}
                  />
                </button>
              </div>

              {/* Row 2: [TOOL] Block */}
              <div
                className={`flex-1 flex items-center justify-center relative transition-colors ${
                  'bg-te-face'
                }`}
              >
                {/* 4 Corner Modular Circles */}
                <span
                  className={`w-[11px] h-[11px] rounded-full border absolute top-[7px] left-[7px] ${
                    'border-te-ink/40'
                  }`}
                />
                <span
                  className={`w-[11px] h-[11px] rounded-full border absolute top-[7px] right-[7px] ${
                    'border-te-ink/40'
                  }`}
                />
                <span
                  className={`w-[11px] h-[11px] rounded-full border absolute bottom-[7px] left-[7px] ${
                    'border-te-ink/40'
                  }`}
                />
                <span
                  className={`w-[11px] h-[11px] rounded-full border absolute bottom-[7px] right-[7px] ${
                    'border-te-ink/40'
                  }`}
                />

                <span
                  className={`font-te-regular text-te-md tracking-wider uppercase leading-none ${
                    'text-te-ink'
                  }`}
                >
                  TOOL
                </span>
              </div>
            </div>
          </div>
        </div>

      </div>


      {/* 2. Main navigation: the dock buttons that used to switch the right card, now switching the whole view */}
      <nav
        aria-label="Main"
        className="flex items-end self-stretch md:self-auto md:h-[76px] mt-[19px] md:mt-0 md:mr-auto max-sm:relative max-sm:-left-[5px] max-sm:w-[calc(100%-5px)]"
      >
        {TABS.map((tab) => {
          const isActive = view === tab.id;
          const disabled = tab.id === 'samples' && !isDeviceConnected;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeView(tab.id)}
              disabled={disabled}
              aria-current={isActive ? 'page' : undefined}
              aria-label={tab.label}
              title={disabled ? 'Connect the mic to manage its samples' : tab.title}
              className={`te-dock-btn h-[30px] flex-1 md:flex-none md:w-[100px] px-[5px] flex items-center justify-center gap-[5px] font-mono text-te-sm font-bold tracking-normal uppercase bg-te-control text-te-ink cursor-pointer disabled:cursor-not-allowed disabled:text-te-muted ${
                isActive ? 'te-dock-btn--pressed z-0' : 'z-10 hover:brightness-105'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full border shrink-0 ${
                  isActive ? 'bg-te-accent border-te-edge' : 'bg-transparent border-te-muted'
                }`}
              />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* 3. Right group: Device Connector block ("Plug in") + Help */}
      <div className="w-full sm:w-auto mt-[19px] md:mt-0 flex flex-row items-stretch sm:items-start gap-[19px] max-sm:w-[calc(100%-5px)] sm:mr-[5px]">
        <div className="flex-1 sm:flex-none">{deviceConnector}</div>
        <button
          type="button"
          onClick={() => onChangeView('help')}
          data-testid="help-button"
          aria-current={view === 'help' ? 'page' : undefined}
          title="How the library, editor, mic and AI connector work"
          className={`te-dock-btn relative -top-[5px] -left-[5px] w-[76px] h-[76px] shrink-0 flex flex-col items-center justify-center gap-1 bg-te-control text-te-ink hover:brightness-105 font-mono text-te-sm font-bold uppercase cursor-pointer ${
            view === 'help' ? 'te-dock-btn--pressed' : ''
          }`}
        >
          <HelpCircle className={`w-5 h-5 ${view === 'help' ? 'text-te-accent' : ''}`} />
          Help
        </button>
      </div>
    </div>
  );
};
