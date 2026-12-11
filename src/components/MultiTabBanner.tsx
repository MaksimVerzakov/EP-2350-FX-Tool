import React from 'react';
import { Dialog } from './ui';
import { ThemeMode } from '../types/config';

interface MultiTabBannerProps {
  theme: ThemeMode;
}

/**
 * Centered Teenage Engineering modular alert displayed over the dimmed workbench
 * whenever another same-origin tab holds the active session/serial lock.
 */
const CORNER_SCREW = 'w-[11px] h-[11px] rounded-full border absolute pointer-events-none border-te-ink/35';

export const MultiTabBanner: React.FC<MultiTabBannerProps> = () => (
  <Dialog
    role="alertdialog"
    title="MULTIPLE TABS DETECTED"
    titleId="multi-tab-banner-title-bar"
    describedBy="multi-tab-banner-title"
    testId="multi-tab-warning"
    bodyClassName="px-8 py-6 relative flex items-center justify-center text-center bg-te-field"
  >
    <span className={`${CORNER_SCREW} top-[7px] left-[7px]`} />
    <span className={`${CORNER_SCREW} top-[7px] right-[7px]`} />
    <span className={`${CORNER_SCREW} bottom-[7px] left-[7px]`} />
    <span className={`${CORNER_SCREW} bottom-[7px] right-[7px]`} />
    <h2 id="multi-tab-banner-title" className="font-te-regular text-te-lg tracking-wider uppercase leading-snug">
      EP-2350 FX TOOL IS OPEN IN ANOTHER TAB OR BROWSER
    </h2>
  </Dialog>
);
