import React, { forwardRef } from 'react';
import { BTN_ACCENT, BTN_DISABLED, BTN_PRIMARY, BTN_SECONDARY, KEY, KEY_ACCENT, KEY_DARK, KEY_ICON } from '../../theme/recipes';

const BUTTON_VARIANTS = { primary: BTN_PRIMARY, secondary: BTN_SECONDARY, accent: BTN_ACCENT } as const;

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /** primary: the main action. secondary: Cancel, Import. accent: writes to the mic or replaces data. */
  variant?: keyof typeof BUTTON_VARIANTS;
};

/**
 * Button: a 3D key that presses in, in block headers, cards and dialogs. Give it a size and layout in `className`:
 * `h-8 px-3` in headers and cards, `h-[30px] px-4` in dialogs. Disabled styling is built in.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ variant = 'secondary', type = 'button', className = '', ...rest }, ref) => (
  <button ref={ref} type={type} className={`${BUTTON_VARIANTS[variant]} ${BTN_DISABLED} ${className}`.trim()} {...rest} />
));
Button.displayName = 'Button';

const KEY_VARIANTS = { light: KEY, dark: KEY_DARK, accent: KEY_ACCENT, icon: KEY_ICON } as const;

type KeyProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /** light: a control key. dark: PLAY-style key. accent: orange (PLAY while playing). icon: a square arrow key (add w-[22px] h-[22px]). */
  variant?: keyof typeof KEY_VARIANTS;
  /** Latched on: the key sits pressed down with no bevel. */
  pressed?: boolean;
};

/**
 * 3D hardware key with a 3px 45° bevel that presses in on click (FX card, samples, mic).
 * Size goes in `className`: `h-[22px] px-2` (small) or `h-[26px]` (mic).
 */
export const Key = forwardRef<HTMLButtonElement, KeyProps>(({ variant = 'light', pressed, type = 'button', className = '', ...rest }, ref) => (
  <button
    ref={ref}
    type={type}
    aria-pressed={pressed}
    className={`${KEY_VARIANTS[variant]} ${pressed ? 'te-btn-3d--pressed' : ''} ${className}`.replace(/\s+/g, ' ').trim()}
    {...rest}
  />
));
Key.displayName = 'Key';
