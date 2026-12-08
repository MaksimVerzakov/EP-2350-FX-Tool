import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { DEFAULT_MCP_URL } from '../utils/presetUrl';
import type { AppView } from './TopBanner';

interface HelpViewProps {
  isDeviceConnected: boolean;
  onChangeView: (view: AppView) => void;
}

/**
 * The MCP endpoint for this deployment: the same origin when the app is served by the Cloudflare
 * Worker (or `vite dev`), which answer /mcp next to the app; the public Worker otherwise
 * (GitHub Pages is static and has no /mcp).
 */
function resolveMcpUrl(): string {
  if (typeof window !== 'undefined' && window.location) {
    const { protocol, hostname, origin } = window.location;
    if ((protocol === 'http:' || protocol === 'https:') && !hostname.endsWith('github.io')) {
      return `${origin}/mcp`;
    }
  }
  return DEFAULT_MCP_URL;
}

const TE_GUIDE_URL = 'https://teenage.engineering/guides/ep-2350';

const VIEWS: Array<{ id: AppView; title: string; text: string; needsMic?: boolean }> = [
  {
    id: 'library',
    title: 'LIBRARY',
    text: 'Start here. Your packs, the official TE packs and packs shared by the community. Open one in the editor, download it or save it straight to the mic.'
  },
  {
    id: 'editor',
    title: 'EDITOR',
    text: 'Shape the 4 presets of the open pack: the effect chain on each bus, and what the handle, a shake and the LFO do. Press PLAY to hear it through the effects.'
  },
  {
    id: 'samples',
    title: 'SAMPLES',
    text: "Swap the mic's 4 sample sounds for your own WAVs. Files are converted and fitted into the mic's 1 MB for you.",
    needsMic: true
  }
];

const MIC_STEPS = [
  ['CONNECT', 'Plug the mic in over USB-C and press CONNECT THE MIC (Chrome or Edge on a computer).'],
  ['EDIT', "The mic's pack opens as ON THE MIC. Change it, or pick any other pack."],
  ['SAVE', 'SAVE TO MIC writes config.json and reloads the preset. Press EJECT before unplugging.']
] as const;

const AI_STEPS = [
  ['DESCRIBE', 'Ask your AI for the effects you want.'],
  ['LISTEN & TWEAK', 'Open the link it gives you, test the pack and adjust it if needed.'],
  ['SAVE TO DEVICE', 'Upload it to your EP-2350 mic over USB-C.']
] as const;

const APPS = [
  ['CLAUDE', 'Settings › Connectors › Add custom connector'],
  ['CHATGPT', 'Settings › Apps & Connectors › Developer mode › Create'],
  ['AGENTS', 'Claude Code, Cursor, Gemini CLI and others: add it as a remote MCP server']
] as const;

const cardClass = 'te-card-3d w-full border border-te-ink bg-te-surface p-3 flex flex-col gap-2 relative rounded-none';
const mutedText = 'font-mono text-te-xs leading-snug text-te-muted';

const CardHeader: React.FC<{ num: string; title: string }> = ({ num, title }) => (
  <div className="flex items-center gap-2 border-b border-te-rule pb-1.5">
    <span className="font-mono text-te-sm font-bold text-te-accent">{num}.</span>
    <span className="font-te-bold text-te-md uppercase tracking-tight text-te-ink">{title}</span>
  </div>
);

const Steps: React.FC<{ steps: ReadonlyArray<readonly [string, string]> }> = ({ steps }) => (
  <ol className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-2">
    {steps.map(([title, text], i) => (
      <li key={title} className="flex items-start gap-2">
        <span className="te-btn-3d shrink-0 w-[22px] h-[22px] flex items-center justify-center font-mono text-te-xs font-bold bg-te-control text-te-ink">
          {i + 1}
        </span>
        <span className="flex flex-col">
          <span className="font-mono text-te-xs font-bold uppercase tracking-wider text-te-ink">{title}</span>
          <span className={mutedText}>{text}</span>
        </span>
      </li>
    ))}
  </ol>
);

const SectionTitle: React.FC<{ title: string }> = ({ title }) => (
  <h2 className="font-mono text-te-sm font-bold uppercase tracking-wider text-te-accent-deep">{title}</h2>
);

/** How the tool works, how to use the mic, and how to connect an AI assistant (MCP). */
export const HelpView: React.FC<HelpViewProps> = ({ isDeviceConnected, onChangeView }) => {
  const [copied, setCopied] = useState(false);
  const mcpUrl = useMemo(() => resolveMcpUrl(), []);

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(mcpUrl);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      // Ignore clipboard permission errors in restricted contexts
    }
  };

  const linkClass =
    'font-mono text-te-sm font-bold uppercase tracking-wider text-te-ink underline underline-offset-2 hover:text-te-accent inline-flex items-center gap-1';

  return (
    <div className="te-bevel-frame w-full" data-testid="help-view">
      <div className="te-ledger-card w-full flex flex-col relative z-10">
        <div className="bg-te-header border-b border-te-edge px-3 py-2 flex flex-wrap items-center gap-2 min-h-[48px]">
          <h1 className="font-mono text-te-md font-bold uppercase tracking-wider text-white mr-auto">Help</h1>
          <a
            href="guide"
            className="h-8 px-3 flex items-center gap-1.5 border border-te-edge bg-te-surface text-te-ink font-mono text-te-sm font-bold uppercase tracking-wider hover:bg-te-face"
          >
            Full guide <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className="flex flex-col gap-6 p-4 sm:p-5 bg-te-canvas">
          <section className="flex flex-col gap-3" data-testid="help-views">
            <SectionTitle title="How the tool works" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-[25px]">
              {VIEWS.map((v, i) => {
                const disabled = v.needsMic && !isDeviceConnected;
                return (
                  <section key={v.id} className={cardClass}>
                    <CardHeader num={`0${i + 1}`} title={v.title} />
                    <p className={`${mutedText} flex-1`}>{v.text}</p>
                    <button
                      type="button"
                      onClick={() => onChangeView(v.id)}
                      disabled={disabled}
                      title={disabled ? 'Connect the mic first' : undefined}
                      className="self-start h-8 px-3 border border-te-edge bg-te-ink text-white font-mono text-te-sm font-bold uppercase tracking-wider hover:bg-te-ink-hover cursor-pointer disabled:cursor-not-allowed disabled:bg-te-face disabled:text-te-muted disabled:border-te-line-strong"
                    >
                      {disabled ? 'Needs the mic' : `Open ${v.title.toLowerCase()}`}
                    </button>
                  </section>
                );
              })}
            </div>
          </section>

          <section className="flex flex-col gap-3" data-testid="help-mic">
            <SectionTitle title="Your mic" />
            <div className={cardClass}>
              <CardHeader num="04" title="Load packs onto the EP-2350" />
              <Steps steps={MIC_STEPS} />
            </div>
          </section>

          <section className="flex flex-col gap-3" data-testid="help-ai">
            <SectionTitle title="Make packs with your AI" />
            <div className={cardClass} data-testid="mcp-how-it-works">
              <CardHeader num="05" title="HOW IT WORKS" />
              <Steps steps={AI_STEPS} />
            </div>
            <div className={cardClass} data-testid="mcp-how-to-connect">
              <CardHeader num="06" title="HOW TO CONNECT" />
              <p className={mutedText}>Add this link to your AI as a connector (remote MCP server).</p>
              <div className="flex items-center gap-2" data-testid="mcp-url">
                <code
                  className="flex-1 min-w-0 h-[26px] px-2 flex items-center font-mono text-te-xs truncate select-text border bg-te-field text-te-ink border-te-ink/25"
                  title={mcpUrl}
                >
                  {mcpUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="te-btn-3d te-btn-3d--pressable te-btn-3d--dark shrink-0 h-[26px] w-[96px] flex items-center justify-center gap-1.5 font-mono text-te-xs font-bold tracking-widest uppercase cursor-pointer text-white bg-te-ink hover:bg-te-ink-hover"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? 'COPIED' : 'COPY'}</span>
                </button>
              </div>
              <ul className="flex flex-col gap-1.5 pt-1" data-testid="mcp-apps">
                {APPS.map(([app, where]) => (
                  <li key={app} className="flex flex-col sm:flex-row sm:items-baseline gap-0.5 sm:gap-2">
                    <span className="sm:w-[112px] shrink-0 font-mono text-te-xs font-bold uppercase tracking-wider text-te-ink">
                      {app}
                    </span>
                    <span className={mutedText}>{where}</span>
                  </li>
                ))}
              </ul>
              <p className={mutedText}>No account needed. The server never stores your packs.</p>
            </div>
          </section>

          <section className="flex flex-col gap-2" data-testid="help-more">
            <SectionTitle title="More" />
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <a href="guide" className={linkClass}>
                Every effect and parameter
              </a>
              <a href={TE_GUIDE_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
                Teenage Engineering's EP-2350 guide <ExternalLink className="w-3 h-3" />
              </a>
              <a href="privacy/" className={linkClass}>
                Privacy policy
              </a>
              <a href="terms/" className={linkClass}>
                Terms
              </a>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
