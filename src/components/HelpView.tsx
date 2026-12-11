import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { EFFECTS_REGISTRY, MAX_EFFECTS_PER_PRESET } from '../constants/effectsRegistry';
import type { EffectMeta } from '../types/config';
import { DEFAULT_MCP_URL } from '../utils/presetUrl';
import { TE_GUIDE_URL } from '../mcp/formatGuide';
import type { AppView } from './TopBanner';

/**
 * The HELP tab: the whole guide to the tool, at /guide. The build also renders this component
 * to static HTML for /guide (scripts/build-worker.mjs), so search engines read every word without
 * running the app. Keep it free of browser-only code during render.
 *
 * Effect controls, ranges and defaults come from EFFECTS_REGISTRY, shown as the editor's knobs show them.
 */

const GITHUB_URL = 'https://github.com/MaksimVerzakov/EP-2350-FX-Tool';

/**
 * The MCP endpoint for this deployment: the same origin when the app is served by the Cloudflare
 * Worker (or `vite dev`), which answer /mcp next to the app; the public Worker otherwise
 * (GitHub Pages is static and has no /mcp).
 */
export function resolveMcpUrl(): string {
  if (typeof window !== 'undefined' && window.location) {
    const { protocol, hostname, origin } = window.location;
    if ((protocol === 'http:' || protocol === 'https:') && !hostname.endsWith('github.io')) return `${origin}/mcp`;
  }
  return DEFAULT_MCP_URL;
}

interface HelpViewProps {
  isDeviceConnected: boolean;
  onChangeView: (view: AppView) => void;
  /** The MCP endpoint to show: this deployment's /mcp. */
  mcpUrl: string;
}

/** Browser tab title for the working views: the same as index.html's <title>. */
export const APP_TITLE = 'EP-2350 FX Tool — Unofficial Preset Editor for the Teenage Engineering EP-2350 (Ting)';

/** Browser tab title while HELP is open (the pre-rendered /guide page uses the same). */
export const GUIDE_TITLE = 'EP-2350 FX Tool Guide: Effects, BUS, Import/Export & MCP';

export const HELP_SECTIONS = [
  { id: 'views', short: 'The app', title: 'Library, editor, samples & help' },
  { id: 'effects', short: 'Effects', title: 'Effects & their controls' },
  { id: 'bus', short: 'BUS 1 & BUS 2', title: 'How BUS 1 and BUS 2 work' },
  { id: 'limits', short: 'Limits', title: 'Limits' },
  { id: 'import-export', short: 'Import & export', title: 'Import, export & share' },
  { id: 'connect', short: 'Connect the mic', title: 'Connect the mic: save & eject' },
  { id: 'mcp', short: 'AI design (MCP)', title: 'Design presets with AI (MCP)' }
] as const;

const num = (v: number) => String(Math.round(v * 1000) / 1000);
const pad2 = (n: number) => String(n).padStart(2, '0');

/** A control's value as the FX Tool's knob shows it. */
function shown(p: EffectMeta['params'][number], v: number): string {
  if (p.displayScale) return p.displayScale(v);
  const n = num(v);
  return p.unit === '%' ? `${n}%` : p.unit ? `${n} ${p.unit}` : n;
}

const cardClass = 'te-card-3d w-full border border-te-ink bg-te-surface p-3 flex flex-col gap-2 relative rounded-none';
// Text styles are the ones the library and editor already use, so the guide reads as part of the app:
// prose in the TechnoType body face (pack descriptions), labels in uppercase mono (pack meta lines).
const bodyText = 'text-te-md leading-snug text-te-ink';
const mutedText = 'text-te-md leading-snug text-te-ink/80';
const metaText = 'font-mono text-te-xs uppercase tracking-wide text-te-muted';
const linkClass = 'underline underline-offset-2 hover:text-te-accent-deep';
const tagClass = 'inline-block px-1.5 py-px border border-te-edge font-mono text-te-xs font-bold uppercase tracking-wider';

const Tag: React.FC<{ accent?: boolean; children: React.ReactNode }> = ({ accent, children }) => (
  <span className={`${tagClass} ${accent ? 'bg-te-accent text-white' : 'bg-te-surface text-te-ink'}`}>{children}</span>
);

/** A control's name in running text, set like the app's own button labels. */
const B: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <b className="font-mono text-te-sm font-bold uppercase">{children}</b>
);
const Code: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <code className="font-mono text-te-xs bg-te-field border border-te-rule px-1 normal-case tracking-normal break-words">
    {children}
  </code>
);

/** A term and its explanation, as in the guide's definition lists. */
const Defs: React.FC<{ items: Array<{ tag: string; accent?: boolean; sub?: string; body: React.ReactNode }> }> = ({ items }) => (
  <dl className="flex flex-col divide-y divide-te-rule border-y border-te-rule">
    {items.map((item) => (
      <div key={item.tag} className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-x-4 gap-y-1 py-2.5">
        <dt className="flex flex-col items-start gap-1">
          <Tag accent={item.accent}>{item.tag}</Tag>
          {item.sub && <small className={metaText}>{item.sub}</small>}
        </dt>
        <dd className={`${bodyText} m-0`}>{item.body}</dd>
      </div>
    ))}
  </dl>
);

const Steps: React.FC<{ children: React.ReactNode[] }> = ({ children }) => (
  <ol className="flex flex-col gap-2">
    {children.map((child, i) => (
      <li key={i} className="flex items-start gap-2">
        <span className="te-btn-3d shrink-0 w-[22px] h-[22px] flex items-center justify-center font-mono text-te-xs font-bold bg-te-control text-te-ink">
          {i + 1}
        </span>
        <span className={bodyText}>{child}</span>
      </li>
    ))}
  </ol>
);

/** A numbered block with an orange header plate that links to itself. */
const Section: React.FC<{ id: (typeof HELP_SECTIONS)[number]['id']; children: React.ReactNode }> = ({ id, children }) => {
  const i = HELP_SECTIONS.findIndex((s) => s.id === id);
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="te-bevel-frame w-full scroll-mt-4">
      <div className="relative z-10 bg-te-surface border border-te-edge">
        <h2
          id={`${id}-h`}
          className="flex items-center gap-2 bg-te-accent text-white px-3 py-1.5 font-mono text-te-sm font-bold uppercase tracking-wider"
        >
          <span className="opacity-80">{pad2(i + 1)}</span>
          <span className="mr-auto">{HELP_SECTIONS[i].title}</span>
          <a href={`#${id}`} aria-label="Link to this section" className="opacity-70 hover:opacity-100 no-underline">
            #
          </a>
        </h2>
        <div className="p-3 sm:p-4 flex flex-col gap-3">{children}</div>
      </div>
    </section>
  );
};

const EffectCard: React.FC<{ meta: EffectMeta; index: number }> = ({ meta, index }) => {
  const id = `fx-${meta.type.toLowerCase()}`;
  return (
    <article id={id} aria-labelledby={`${id}-h`} className={`${cardClass} scroll-mt-4`}>
      <header className="flex items-center gap-2 border-b border-te-rule pb-1.5">
        <h3 id={`${id}-h`} className="mr-auto font-te-bold text-te-md uppercase tracking-tight text-te-ink">
          <span className="font-mono text-te-sm font-bold text-te-accent mr-1.5">{pad2(index + 1)}.</span>
          {meta.displayName}
        </h3>
        {meta.singleInstance ? <Tag accent>One per preset</Tag> : <Tag>Repeatable</Tag>}
      </header>
      <p className={bodyText}>{meta.description}</p>
      {meta.params.length === 0 ? (
        <p className={mutedText}>
          No controls. It marks where the trigger-button sample joins the chain: effects above it shape only your voice, effects
          below it shape your voice and the sample together. A preset without one gets it added at the end when you save or
          export.
        </p>
      ) : (
        <table className="w-full border-collapse font-mono text-te-xs">
          <thead>
            <tr className="text-left text-te-muted uppercase tracking-wider">
              <th scope="col" className="py-1 pr-2 font-bold">Control</th>
              <th scope="col" className="py-1 pr-2 font-bold">Range</th>
              <th scope="col" className="py-1 font-bold">Default</th>
            </tr>
          </thead>
          <tbody>
            {meta.params.map((p) => (
              <tr key={p.name} className="border-t border-te-rule align-top">
                <th scope="row" className="py-1 pr-2 text-left font-bold text-te-ink">
                  {p.label}
                  {p.optional && (
                    <span className="block font-normal uppercase tracking-wide text-te-muted">Optional: the mic uses its own default until you set it.</span>
                  )}
                </th>
                <td className="py-1 pr-2 tabular-nums">
                  {shown(p, p.min)} to {shown(p, p.max)}
                </td>
                <td className="py-1 tabular-nums">{shown(p, p.defaultVal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </article>
  );
};

const CopyField: React.FC<{ label: string; value: string; testId?: string }> = ({ label, value, testId }) => {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard refused: the text stays selectable.
    }
  };
  return (
    <div className="flex flex-col gap-1" data-testid={testId}>
      <span className="font-mono text-te-xs font-bold uppercase tracking-wider text-te-muted">{label}</span>
      <div className="flex items-center gap-2">
        <code className="flex-1 min-w-0 min-h-[26px] px-2 py-1 flex items-center font-mono text-te-xs break-all select-text border bg-te-field text-te-ink border-te-ink/25">
          {value}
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
    </div>
  );
};

/** In-page links (contents, effect chips, section #) scroll to their section without changing the view. */
function handleInPageLink(e: React.MouseEvent<HTMLElement>) {
  const a = (e.target as HTMLElement).closest('a');
  const href = a?.getAttribute('href');
  if (!href?.startsWith('#')) return;
  const el = document.getElementById(href.slice(1));
  if (!el) return;
  e.preventDefault();
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  window.history.replaceState(null, '', href);
}

export const HelpView: React.FC<HelpViewProps> = ({ isDeviceConnected, onChangeView, mcpUrl }) => {
  // The section being read, highlighted in the contents: the last one whose top has passed the upper third
  const [activeId, setActiveId] = useState<string>(HELP_SECTIONS[0].id);
  useEffect(() => {
    let ticking = false;
    const mark = () => {
      ticking = false;
      const line = window.innerHeight / 3;
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      let current: string = HELP_SECTIONS[0].id;
      for (const sec of HELP_SECTIONS) {
        const el = document.getElementById(sec.id);
        if (el && el.getBoundingClientRect().top <= line) current = sec.id;
      }
      setActiveId(atEnd ? HELP_SECTIONS[HELP_SECTIONS.length - 1].id : current);
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(mark);
      }
    };
    mark();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Opened at /guide#section: go to that section once the view is on screen
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    const go = () => document.getElementById(id)?.scrollIntoView();
    go();
    // Again once the web fonts are in: they change the height of everything above the section
    void document.fonts?.ready.then(go);
  }, []);

  const effects = Object.values(EFFECTS_REGISTRY);
  const singleInstance = effects.filter((e) => e.singleInstance).map((e) => e.type);
  const openButton =
    'self-start h-8 px-3 border border-te-edge bg-te-ink text-white font-mono text-te-sm font-bold uppercase tracking-wider hover:bg-te-ink-hover cursor-pointer disabled:cursor-not-allowed disabled:bg-te-face disabled:text-te-muted disabled:border-te-line-strong';

  return (
    <div
      className="flex flex-col lg:flex-row items-stretch lg:items-start justify-between gap-[25px] w-full"
      data-testid="help-view"
      onClick={handleInPageLink}
    >
      {/* Contents: floats beside the guide on wide screens, like the mic beside the FX card in the editor */}
      <aside className="w-full lg:w-[275px] shrink-0 lg:sticky lg:top-4 self-start">
        <nav aria-label="Guide sections" className="te-bevel-frame w-full" data-testid="help-contents">
          <div className="relative z-10 bg-te-surface border border-te-edge flex flex-col">
            <span className="bg-te-header border-b border-te-edge px-3 py-2 font-mono text-te-sm font-bold uppercase tracking-wider text-white">
              Contents
            </span>
            <ol className="flex flex-col py-1">
              {HELP_SECTIONS.map((s, i) => {
                const isActive = activeId === s.id;
                return (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      aria-current={isActive ? 'location' : undefined}
                      className={`flex gap-2 px-3 py-1 font-mono text-te-sm font-bold uppercase no-underline border-l-2 ${
                        isActive ? 'border-te-accent bg-te-face text-te-ink' : 'border-transparent text-te-ink hover:text-te-accent-deep'
                      }`}
                    >
                      <span className="text-te-accent font-bold">{pad2(i + 1)}</span>
                      {s.short}
                    </a>
                  </li>
                );
              })}
            </ol>
            <div className="border-t border-te-rule px-3 py-2 flex flex-col gap-1.5">
              <span className="font-mono text-te-xs font-bold uppercase tracking-wider text-te-muted">Jump to effect</span>
              <div className="flex flex-wrap gap-1">
                {effects.map((e) => (
                  <a
                    key={e.type}
                    href={`#fx-${e.type.toLowerCase()}`}
                    className="px-1.5 py-px border border-te-line-strong font-mono text-te-xs uppercase text-te-ink hover:border-te-edge no-underline"
                  >
                    {e.type}
                  </a>
                ))}
              </div>
            </div>
          </div>
        </nav>
      </aside>

      <div className="te-bevel-frame flex-1 min-w-0 max-w-[756px] w-full">
      <div className="te-ledger-card w-full flex flex-col relative z-10">
        <div className="bg-te-header border-b border-te-edge px-3 py-2 flex flex-wrap items-center gap-2 min-h-[48px]">
          <h1 className="font-mono text-te-md font-bold uppercase tracking-wider text-white mr-auto">Help</h1>
          <a
            href={TE_GUIDE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="h-8 px-3 flex items-center gap-1.5 border border-te-edge bg-te-surface text-te-ink font-mono text-te-sm font-bold uppercase tracking-wider hover:bg-te-face"
          >
            TE's mic guide <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className="flex flex-col gap-[25px] p-4 sm:p-5 bg-te-canvas">
          {/* Intro */}
          <div>
            <div className={cardClass}>
              <p className="font-mono text-te-xs font-bold uppercase tracking-wider text-te-accent-deep">
                Unofficial · for the Teenage Engineering EP-2350 (Ting)
              </p>
              <h2 className="font-mono text-te-md font-bold uppercase tracking-wide text-te-ink">EP-2350 FX Tool guide</h2>
              <p className={bodyText}>
                How to use the FX Tool: what every effect and control does, how the two buses work, the limits to keep in mind,
                how to import and export packs, how to save to the mic, and how to design presets with an AI assistant.
              </p>
              <p className={`${mutedText} border-l-2 border-te-accent pl-2`}>
                The FX Tool and this guide are a free, independent fan project. They are not made by, affiliated with or endorsed
                by Teenage Engineering. For the mic itself, see{' '}
                <a href={TE_GUIDE_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  the official guide
                </a>
                .
              </p>
              <dl className="grid grid-cols-4 gap-2 pt-1">
                {[
                  ['4', 'Preset slots'],
                  [String(MAX_EFFECTS_PER_PRESET), 'Effects per preset'],
                  [String(effects.length), 'Effects'],
                  ['2', 'Buses']
                ].map(([n, label]) => (
                  <div key={label} className="flex flex-col-reverse border-t border-te-rule pt-1">
                    <dt className={metaText}>{label}</dt>
                    <dd className="m-0 font-mono text-te-md font-bold text-te-ink">{n}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <Section id="views">
            <p className={bodyText}>
              The top bar has four tabs. <B>LIBRARY</B>, <B>EDITOR</B> and <B>SAMPLES</B> are where you work; <B>HELP</B> is
              this guide.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-[25px]">
              {(
                [
                  {
                    id: 'library',
                    title: 'LIBRARY',
                    text: 'Start here. Your packs, the official Teenage Engineering packs and packs shared by the community, with search. Open a pack in the editor, download it or save it straight to the mic. IMPORT and NEW PACK add packs to YOUR PACKS.'
                  },
                  {
                    id: 'editor',
                    title: 'EDITOR',
                    text: 'The 4 presets of the open pack: the effect chain on each bus, and what the handle, a shake and the LFO do. Press PLAY to hear it through the effects.'
                  },
                  {
                    id: 'samples',
                    title: 'SAMPLES',
                    text: "Swap the mic's 4 sample sounds for your own WAV files. They are converted and fitted into the mic's disk for you. Needs the mic.",
                    needsMic: true
                  }
                ] as Array<{ id: AppView; title: string; text: string; needsMic?: boolean }>
              ).map((v) => {
                const disabled = v.needsMic && !isDeviceConnected;
                return (
                  <div key={v.id} className={cardClass}>
                    <h3 className="border-b border-te-rule pb-1.5 font-te-bold text-te-md uppercase tracking-tight text-te-ink">{v.title}</h3>
                    <p className={`${mutedText} flex-1`}>{v.text}</p>
                    <button
                      type="button"
                      onClick={() => onChangeView(v.id)}
                      disabled={disabled}
                      title={disabled ? 'Connect the mic first' : undefined}
                      className={openButton}
                    >
                      {disabled ? 'Needs the mic' : `Open ${v.title.toLowerCase()}`}
                    </button>
                  </div>
                );
              })}
            </div>
          </Section>

          <Section id="effects">
            <p className={bodyText}>
              Add effects to a preset with <B>ADD EFFECT</B> under the chain. Controls are listed as the editor's knobs show them.
              Effects marked <Tag accent>One per preset</Tag> can be used once per preset; the rest can repeat.
            </p>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-[25px]">
              {effects.map((e, i) => (
                <EffectCard key={e.type} meta={e} index={i} />
              ))}
            </div>
          </Section>

          <Section id="bus">
            <p className={bodyText}>
              Each preset has two lanes, switched with the <B>BUS 1</B> and <B>BUS 2</B> tabs above the chain. Effects run top to
              bottom within a lane, and each effect's bus button moves it to the other lane.
            </p>
            <Defs
              items={[
                { tag: 'BUS 1', accent: true, sub: 'Main chain', body: 'Where you build a preset. If BUS 2 is empty, BUS 1 is the whole preset: one chain in series.' },
                { tag: 'BUS 2', sub: 'Parallel chain', body: 'Add effects here and both buses get the mic signal at the same time. Their outputs are mixed back together.' },
                {
                  tag: 'MIX',
                  sub: 'After both buses',
                  body: (
                    <>
                      Effects with a <B>MIX</B> badge come after both buses and process the mixed signal, for example a final balance.
                    </>
                  )
                }
              ]}
            />
            <h3 className="font-mono text-te-sm font-bold uppercase tracking-wider text-te-ink pt-1">
              Example: dry voice on one side, effects on the other
            </h3>
            <Steps>
              {[
                <>
                  On <B>BUS 2</B>, add a <B>BALANCE</B> turned fully right: your dry voice.
                </>,
                <>
                  On <B>BUS 1</B>, add your effects, then a <B>BALANCE</B> turned fully left.
                </>,
                <>The left channel now carries the effect and the right channel your dry voice, so you can mix them separately.</>
              ]}
            </Steps>
          </Section>

          <Section id="limits">
            <Defs
              items={[
                { tag: '4 presets', accent: true, sub: 'Per pack', body: 'One for each preset slot on the mic. An empty slot plays only samples.' },
                {
                  tag: `${MAX_EFFECTS_PER_PRESET} effects`,
                  accent: true,
                  sub: 'Per preset',
                  body: (
                    <>
                      Both buses together, with the <Code>SAMPLE</Code> row included.
                    </>
                  )
                },
                { tag: 'One of each', sub: singleInstance.join(', '), body: 'These can be used once per preset, on either bus. The other effects can repeat.' },
                {
                  tag: 'SAMPLE on BUS 1',
                  body: 'The trigger-button sample does not play from BUS 2.'
                },
                {
                  tag: 'WAV only',
                  sub: 'Samples',
                  body: "Files the mic can't play (over 96 kHz, compressed, 32-bit integer, more than two channels) are converted to 16-bit automatically."
                },
                {
                  tag: 'About 1 MB',
                  sub: 'For samples',
                  body: (
                    <>
                      All four sample slots and the pack share the mic's small disk. The <B>SAMPLES</B> tab shows how much is used.
                    </>
                  )
                },
                { tag: 'Chrome or Edge', sub: 'To connect', body: 'On a desktop computer. Every other feature, including import and export, works in any browser.' },
                { tag: 'One tab', sub: 'At a time', body: "Only one FX Tool tab can be open, so two tabs can't overwrite each other's packs." }
              ]}
            />
          </Section>

          <Section id="import-export">
            <Defs
              items={[
                {
                  tag: 'Import',
                  accent: true,
                  sub: 'Load a file',
                  body: (
                    <>
                      <B>IMPORT</B> in the library takes a <Code>config.json</Code>. The tool checks it and adds it to <B>YOUR PACKS</B>.
                      If you already have a pack with that name, choose <B>REPLACE</B> or <B>SAVE AS COPY</B>.
                    </>
                  )
                },
                {
                  tag: 'Export',
                  accent: true,
                  sub: 'Download',
                  body: (
                    <>
                      The download button next to the pack name, or on a pack in the library, saves the pack as <Code>config.json</Code>.
                      If it uses your own samples, you get a ZIP with <Code>config.json</Code> and the WAV files instead.
                    </>
                  )
                },
                {
                  tag: 'Without USB',
                  sub: 'Any browser',
                  body: 'Plug in the mic so it shows up as a USB drive, copy the exported files to its top folder, then eject the drive before unplugging.'
                },
                {
                  tag: 'Share',
                  sub: 'Community packs',
                  body: (
                    <>
                      <B>SUBMIT TO LIBRARY</B> next to the pack name publishes it to the community packs in the library, with a name, an
                      author and a description.
                    </>
                  )
                },
                {
                  tag: 'Your packs',
                  sub: 'Kept in this browser',
                  body: (
                    <>
                      Packs you create, import or open from a link are saved in your browser as you edit. Edits to an official pack are
                      kept only when you export it or save it to the mic; then a copy goes to <B>YOUR PACKS</B>.
                    </>
                  )
                }
              ]}
            />
          </Section>

          <Section id="connect">
            <Steps>
              {[
                <>Open the FX Tool in Chrome or Edge on a desktop computer.</>,
                <>
                  Connect the mic with a USB-C cable that carries data, then press <B>CONNECT THE MIC</B> and pick it in the list.
                </>,
                <>
                  The pack on the mic opens under <B>ON THE MIC</B>. Switching presets on the mic follows along in the tool.
                </>
              ]}
            </Steps>
            <Defs
              items={[
                {
                  tag: 'Save',
                  accent: true,
                  sub: 'Write to the mic',
                  body: (
                    <>
                      <B>SAVE TO MIC</B> next to the pack name writes the open pack to the mic, along with any of your own samples, and
                      reloads the current preset so you hear it straight away. The tool checks the mic has enough free space first. It
                      is greyed out when the mic already has this pack.
                    </>
                  )
                },
                {
                  tag: 'Eject',
                  sub: 'Disconnect',
                  body: (
                    <>
                      <B>EJECT</B> in the top bar disconnects the tool from the mic. If the mic also shows up as a USB drive on your
                      computer, eject that drive too before unplugging the cable.
                    </>
                  )
                }
              ]}
            />
          </Section>

          <Section id="mcp">
            <p className={bodyText}>
              The FX Tool runs a free remote MCP server, with no account needed. Add it to your AI assistant, describe the sound you
              want, and it designs the pack, checks it, and sends back a link that opens it in the FX Tool.
            </p>
            <CopyField label="Server URL" value={mcpUrl} testId="mcp-url" />
            <Defs
              items={[
                { tag: 'Claude', body: 'Settings › Connectors › Add custom connector.' },
                { tag: 'ChatGPT', body: 'Settings › Apps & Connectors › Developer mode › Create.' },
                {
                  tag: 'Claude Code',
                  sub: 'Cursor, Gemini CLI',
                  body: <CopyField label="Terminal" value={`claude mcp add --transport http ep2350 ${mcpUrl}`} />
                }
              ]}
            />
          </Section>

          <nav aria-label="More" className="flex flex-wrap gap-x-5 gap-y-2 font-mono text-te-xs uppercase tracking-wider text-te-muted">
            <a href={GITHUB_URL} className={linkClass}>GitHub</a>
            <a href="llms.txt" className={linkClass}>llms.txt</a>
            <a href="llms-full.txt" className={linkClass}>llms-full.txt</a>
            <a href="privacy/" className={linkClass}>Privacy</a>
            <a href="terms/" className={linkClass}>Terms</a>
            <span className="basis-full">
              Unofficial fan project. Not made by, affiliated with or endorsed by Teenage Engineering. Teenage Engineering, EP-2350
              and Ting are trademarks of Teenage Engineering, used here only to say which product the tool works with.
            </span>
          </nav>
        </div>
      </div>
      </div>
    </div>
  );
};
