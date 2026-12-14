import React, { useRef, useState, useCallback, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';

interface KnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  displayScale?: (val: number) => string;
  onChange: (val: number) => void;
  onReset?: () => void;
  accentColor?: string;
  size?: number;
  isModulated?: boolean;
  modulationSource?: string;
  /** Optional parameter left out of config.json: drawn dimmed, the mic uses its own default. */
  inactive?: boolean;
  /** Extra line for the hover title, e.g. firmware requirements. */
  hint?: string;
  /** Shown but not adjustable (e.g. settings a factory sample cannot take). */
  disabled?: boolean;
}

/** Pixels of drag for the full range: a finger moves further and less precisely than a mouse. */
const TRAVEL_MOUSE = 160;
const TRAVEL_TOUCH = 240;
/** Shift slows dragging, scrolling and arrow keys down this much. */
const FINE = 5;
/** Movement under this many px counts as a tap, not a drag. */
const TAP_SLOP = 4;
/** Two taps inside this window reset the knob (double-tap on touch, like double-click on desktop). */
const DOUBLE_TAP_MS = 320;
/** Wheel delta that counts as one notch (mouse wheels send ~100, trackpads many small deltas). */
const WHEEL_NOTCH = 40;
/** Extruded edge depth, matching the 3px keys. */
const DEPTH = 2.5;
/** Arc radius past the cap: clears the extruded edge, which reaches DEPTH·√2 (~3.5px) out at 4:30. */
const ARC_GAP = 6;
/** Value arc stroke width. */
const ARC_STROKE = 2;
/** Room around the cap for the value arc. */
const PAD = ARC_GAP + ARC_STROKE / 2;
/** Smallest touch target (WCAG 2.5.5 / Apple HIG). */
const MIN_HIT = 44;

const DARK_ACCENTS = new Set(['#231f20', '#000000', '#141617', '#181a1b', '#00503a']);

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Point on a circle for a knob angle in degrees (0 = straight up, clockwise). */
const polar = (c: number, r: number, deg: number) => {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: c + r * Math.cos(rad), y: c + r * Math.sin(rad) };
};

const arcPath = (c: number, r: number, from: number, to: number) => {
  if (Math.abs(to - from) < 0.01) return '';
  const a = polar(c, r, Math.min(from, to));
  const b = polar(c, r, Math.max(from, to));
  const large = Math.abs(to - from) > 180 ? 1 : 0;
  return `M ${a.x} ${a.y} A ${r} ${r} 0 ${large} 1 ${b.x} ${b.y}`;
};

export const Knob: React.FC<KnobProps> = ({
  label,
  value,
  min,
  max,
  step = 0.01,
  unit = '',
  displayScale,
  onChange,
  onReset,
  accentColor = '#f15a22',
  size = 36,
  isModulated = false,
  modulationSource,
  inactive = false,
  hint,
  disabled = false
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [inputText, setInputText] = useState(value.toString());
  const [bubblePos, setBubblePos] = useState<{ left: number; top: number } | null>(null);

  const dialRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const drag = useRef({ id: -1, x: 0, y: 0, startX: 0, startY: 0, raw: value, moved: false, touch: false });
  const lastTap = useRef(0);
  const lastPointerType = useRef<string>('mouse');
  const wheelAcc = useRef(0);
  // Latest props for the native wheel listener, which is bound once.
  const live = useRef({ value, min, max, step, disabled });
  live.current = { value, min, max, step, disabled };

  const formatVal = useCallback((val: number): string => {
    if (displayScale) {
      return displayScale(val);
    }
    const formatted = Number.isInteger(val) ? `${val}` : `${Number(val.toFixed(2))}`;
    if (unit === '%') {
      if (min < 0 && val > 0) {
        return `+${formatted}%`;
      }
      return `${formatted}%`;
    }
    return formatted;
  }, [displayScale, min, unit]);

  // Keep internal input text in sync with value when not focused / dragging
  useEffect(() => {
    if (!isDragging && !isFocused) {
      setInputText(formatVal(value));
    }
  }, [value, isDragging, isFocused, formatVal]);

  const quantize = useCallback(
    (raw: number) => {
      let v = clamp(raw, min, max);
      if (step) v = Math.round(v / step) * step;
      return Math.round(clamp(v, min, max) * 1000) / 1000;
    },
    [min, max, step]
  );

  const commit = useCallback(
    (next: number) => {
      if (next !== live.current.value) onChange(next);
      setInputText(formatVal(next));
    },
    [onChange, formatVal]
  );

  /** One keyboard press or wheel notch: the step, or 1% of the range when the step is finer. */
  const nudgeSize = (max - min) / 100 > step ? (max - min) / 100 : step || (max - min) / 100;

  // ── Pointer: one path for mouse, touch and pen ────────────────────────────────────────────
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
    lastPointerType.current = e.pointerType;
    if (drag.current.id !== -1) return; // ignore a second finger
    // No preventDefault: the browser focuses the dial itself (keys work next, no focus ring for a
    // mouse). select-none stops text selection; touch-action: none stops scrolling.
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone (or synthetic): moves still reach the dial directly.
    }
    drag.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      raw: value,
      moved: false,
      touch: e.pointerType !== 'mouse'
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (e.pointerId !== d.id) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < TAP_SLOP) return;
    d.moved = true;
    // Up or right raises the value, so a finger can slide whichever way the thumb finds easier.
    const travel = (d.touch ? TRAVEL_TOUCH : TRAVEL_MOUSE) * (e.shiftKey ? FINE : 1);
    const px = d.y - e.clientY + (e.clientX - d.x);
    d.x = e.clientX;
    d.y = e.clientY;
    d.raw = clamp(d.raw + (px / travel) * (max - min), min, max);
    commit(quantize(d.raw));
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (e.pointerId !== d.id) return;
    d.id = -1;
    setIsDragging(false);
    if (d.touch && !d.moved && e.type === 'pointerup') {
      const now = performance.now();
      if (now - lastTap.current < DOUBLE_TAP_MS) {
        lastTap.current = 0;
        onReset?.();
      } else {
        lastTap.current = now;
      }
    }
  };

  // ── Wheel: bound natively so preventDefault stops the page scrolling under the cursor ──────
  useEffect(() => {
    const el = dialRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const { value: v, min: lo, max: hi, step: s, disabled: off } = live.current;
      if (off) return;
      e.preventDefault();
      wheelAcc.current += e.deltaY + e.deltaX * -1;
      const notches = Math.trunc(wheelAcc.current / WHEEL_NOTCH);
      if (!notches) return;
      wheelAcc.current -= notches * WHEEL_NOTCH;
      const unitStep = (hi - lo) / 100 > s ? (hi - lo) / 100 : s || (hi - lo) / 100;
      const fine = e.shiftKey ? 1 / FINE : 1;
      commit(quantize(v - notches * unitStep * fine));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [commit, quantize]);

  // ── Keyboard: a real slider ───────────────────────────────────────────────────────────────
  const handleDialKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const fine = e.shiftKey ? 1 / FINE : 1;
    let next: number | null = null;
    switch (e.key) {
      case 'ArrowUp':
      case 'ArrowRight':
        next = value + nudgeSize * fine;
        break;
      case 'ArrowDown':
      case 'ArrowLeft':
        next = value - nudgeSize * fine;
        break;
      case 'PageUp':
        next = value + nudgeSize * 10;
        break;
      case 'PageDown':
        next = value - nudgeSize * 10;
        break;
      case 'Home':
        next = min;
        break;
      case 'End':
        next = max;
        break;
      case 'Delete':
      case 'Backspace':
        e.preventDefault();
        onReset?.();
        return;
      default:
        return;
    }
    e.preventDefault();
    commit(quantize(next));
  };

  // ── Value bubble while dragging: the finger covers the readout below the knob ─────────────
  useLayoutEffect(() => {
    if (!isDragging || !dialRef.current || !bubbleRef.current) {
      setBubblePos(null);
      return;
    }
    const a = dialRef.current.getBoundingClientRect();
    const t = bubbleRef.current.getBoundingClientRect();
    const left = clamp(a.left + a.width / 2 - t.width / 2, 8, window.innerWidth - t.width - 8);
    const above = a.top - 8 - t.height;
    setBubblePos({ left: Math.round(left), top: Math.round(above >= 8 ? above : a.bottom + 8) });
  }, [isDragging, inputText]);

  const commitValue = (textToCommit: string) => {
    const cleanLower = textToCommit.trim().toLowerCase();
    if (!cleanLower) {
      setInputText(formatVal(value));
      return;
    }

    if (cleanLower === 'ctr') {
      const mid = Math.round(((min + max) / 2) * 1000) / 1000;
      onChange(mid);
      setInputText(formatVal(mid));
      return;
    }

    if (displayScale) {
      const stepVal = step || 0.01;
      const numSteps = Math.min(4000, Math.round((max - min) / stepVal));
      for (let i = 0; i <= numSteps; i++) {
        const testVal = Math.round((min + i * stepVal) * 1000) / 1000;
        if (displayScale(testVal).toLowerCase() === cleanLower) {
          onChange(testVal);
          setInputText(formatVal(testVal));
          return;
        }
      }
    }

    const cleanText = textToCommit.replace(/[^\d.-]/g, '');
    let parsed = parseFloat(cleanText);
    if (!isNaN(parsed)) {
      // Invert scaled display units when user types formatted values (e.g. 350ms, 500Hz, +6dB, 3.0s)
      if (cleanLower.endsWith('ms') && unit === 's') {
        parsed = parsed / 1000;
      } else if (unit === 's' && max <= 1.2 && Math.abs(parsed) > max) {
        parsed = parsed / 1000;
      } else if (unit === 'Hz' && min === 0 && max === 1 && parsed >= 20) {
        parsed = Math.log(Math.max(20, Math.min(20000, parsed)) / 20) / Math.log(1000);
      } else if (unit === 'dB' && min === -1 && max === 1 && (cleanLower.includes('db') || Math.abs(parsed) > 1)) {
        parsed = parsed / 15;
      } else if (unit === 's' && min === 0 && max === 1 && displayScale && displayScale(1) === '6.0s' && parsed > 1) {
        parsed = parsed / 6;
      }

      const clamped = Math.max(min, Math.min(max, parsed));
      const rounded = step ? Math.round(clamped / step) * step : clamped;
      const finalVal = Math.round(rounded * 1000) / 1000;
      onChange(finalVal);
      setInputText(formatVal(finalVal));
    } else {
      setInputText(formatVal(value));
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      setIsFocused(false);
      commitValue(inputText);
      (e.target as HTMLInputElement).blur();
    } else if (e.key === 'Escape') {
      setIsFocused(false);
      setInputText(formatVal(value));
      (e.target as HTMLInputElement).blur();
    }
  };

  // ── Geometry ──────────────────────────────────────────────────────────────────────────────
  const normalized = clamp((value - min) / (max - min || 1), 0, 1);
  const angle = -135 + normalized * 270;
  // Bipolar ranges (pan, pitch, gain) fill the arc from 12 o'clock; the rest from the minimum.
  const arcFrom = min < 0 && max > 0 ? -135 + ((0 - min) / (max - min)) * 270 : -135;

  const box = size + PAD * 2;
  const c = box / 2;
  const rOuter = size / 2;
  const rInner = rOuter * 0.72;
  const rCenter = rOuter * 0.28;
  const rArc = rOuter + ARC_GAP;
  const hit = Math.max(box, MIN_HIT);
  const pressed = isDragging;
  const isDarkAccent = DARK_ACCENTS.has(accentColor.toLowerCase());

  // 45° extruded edge: the cap's silhouette swept DEPTH px down-right, like the 3D keys.
  const k = rOuter / Math.SQRT2;
  const extrusion =
    `M ${c + k} ${c - k} L ${c + k + DEPTH} ${c - k + DEPTH} ` +
    `A ${rOuter} ${rOuter} 0 0 1 ${c - k + DEPTH} ${c + k + DEPTH} ` +
    `L ${c - k} ${c + k} Z`;

  const valueText = formatVal(value);
  const title = disabled
    ? `${label}: not available here.${hint ? ` ${hint}` : ''}`
    : inactive
    ? `${label}: not set, the mic uses its own default. Turn the dial to set it.${hint ? ` ${hint}` : ''}`
    : `${label}: ${valueText} (Drag up or right, scroll, or type in the box. Double-click to reset)${hint ? `. ${hint}` : ''}`;

  return (
    <div
      className={`flex flex-col items-center select-none group w-[68px] min-w-[68px] px-0.5 py-0.5 transition-opacity ${
        disabled ? 'opacity-35 pointer-events-none' : inactive ? 'opacity-45 hover:opacity-80 focus-within:opacity-80' : ''
      }`}
      data-inactive={inactive ? 'true' : undefined}
      aria-disabled={disabled || undefined}
      title={title}
    >
      {/* Parameter Label + Mod Indicator */}
      <div className="flex items-center justify-between w-full px-0.5">
        <span className="font-te-bold text-te-xs tracking-wider text-te-muted uppercase truncate leading-none text-center w-full">
          {label}
        </span>
        {isModulated && (
          <span
            className={`font-te-bold text-te-xs px-0.5 py-[0.5px] text-white leading-none uppercase shrink-0 ${
              modulationSource === 'LFO'
                ? 'bg-[#00a69c]'
                : modulationSource === 'SHK'
                ? 'bg-te-edge'
                : 'bg-te-accent'
            }`}
            title={`Modulated by ${modulationSource || 'source'}`}
          >
            {modulationSource ? modulationSource.slice(0, 3) : 'MOD'}
          </span>
        )}
      </div>

      {/* Dial: drag (mouse, touch, pen), wheel, keyboard. touch-action none only here, so the page still scrolls elsewhere. */}
      <div
        ref={dialRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={inactive ? `${valueText}, not set` : valueText}
        aria-disabled={disabled || undefined}
        data-dragging={isDragging ? 'true' : undefined}
        className="relative flex items-center justify-center cursor-ns-resize outline-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-te-accent"
        style={{ width: hit, height: hit, touchAction: 'none', WebkitTapHighlightColor: 'transparent' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onKeyDown={handleDialKey}
        onDoubleClick={() => {
          if (lastPointerType.current === 'mouse') onReset?.();
        }}
        onContextMenu={(e) => {
          if (lastPointerType.current !== 'mouse') e.preventDefault();
        }}
      >
        <svg width={box} height={box} viewBox={`0 0 ${box} ${box}`} aria-hidden="true" className="overflow-visible">
          {/* Value arc: the whole travel as a hairline, the set part in ink */}
          <path
            d={arcPath(c, rArc, -135, 135)}
            fill="none"
            style={{ stroke: 'rgb(var(--te-line))' }}
            strokeWidth="1.5"
          />
          {!inactive && (
            <path
              d={arcPath(c, rArc, arcFrom, angle)}
              fill="none"
              style={{ stroke: 'rgb(var(--te-ink))' }}
              strokeWidth={ARC_STROKE}
            />
          )}

          {/* The cap: drops into its 45° edge while held, like a pressed key */}
          <g
            style={{
              transform: pressed ? `translate(${DEPTH}px, ${DEPTH}px)` : undefined,
              transition: 'transform 75ms ease'
            }}
          >
            {!pressed && (
              <>
                <path d={extrusion} fill={accentColor} stroke="#141617" strokeWidth="0.8" strokeLinejoin="round" />
                <path d={extrusion} fill="#000000" fillOpacity="0.32" />
              </>
            )}

            {/* Outer drop ring */}
            <circle cx={c} cy={c} r={rOuter - 0.4} fill="#e2e4e2" stroke="#141617" strokeWidth="0.8" />

            {/* Colour-coded bevel ring */}
            <circle cx={c} cy={c} r={rInner} fill={accentColor} stroke="#141617" strokeWidth="0.75" />

            {/* Centre cap dimple */}
            <circle
              cx={c}
              cy={c}
              r={rCenter}
              fill={isDarkAccent ? '#141617' : '#231f20'}
              stroke={isDarkAccent ? '#424548' : undefined}
              strokeWidth={isDarkAccent ? '0.5' : undefined}
            />

            {/* Pointer: white on dark caps, dark on light caps */}
            <g transform={`rotate(${angle} ${c} ${c})`}>
              <line
                x1={c}
                y1={c - rCenter}
                x2={c}
                y2={c - rOuter + 1.5}
                stroke={isDarkAccent ? '#ffffff' : '#231f20'}
                strokeWidth={isDarkAccent ? '1.6' : '1.4'}
                strokeLinecap="round"
              />
            </g>
          </g>
        </svg>
      </div>

      {/* Always-visible direct numeric input field */}
      <div className="w-full flex items-center justify-center">
        <input
          type="text"
          value={inputText}
          aria-label={`${label} value`}
          enterKeyHint="done"
          autoComplete="off"
          spellCheck={false}
          onFocus={(e) => {
            setIsFocused(true);
            e.target.select();
          }}
          onChange={handleInputChange}
          onBlur={() => {
            setIsFocused(false);
            commitValue(inputText);
          }}
          onKeyDown={handleKeyDown}
          onDoubleClick={onReset}
          disabled={disabled}
          className="w-[54px] h-[18px] font-mono text-te-xs font-bold text-te-ink text-center bg-te-field border border-te-edge hover:bg-te-surface focus:bg-te-surface focus:outline-none focus:ring-2 focus:ring-te-accent/60 rounded-none px-0.5 py-0 leading-none transition-colors"
        />
      </div>

      {isDragging &&
        createPortal(
          <div
            ref={bubbleRef}
            role="status"
            data-testid="knob-bubble"
            style={{ left: bubblePos?.left ?? 0, top: bubblePos?.top ?? 0, visibility: bubblePos ? 'visible' : 'hidden' }}
            className="fixed z-50 pointer-events-none whitespace-nowrap px-1.5 py-[3px] border border-te-edge bg-te-ink text-white font-mono text-te-xs font-bold tracking-wider uppercase leading-none shadow-[2px_2px_0_0_rgb(var(--te-edge)/0.35)]"
          >
            {label} <span className="text-te-accent">{inputText}</span>
          </div>,
          document.body
        )}
    </div>
  );
};
