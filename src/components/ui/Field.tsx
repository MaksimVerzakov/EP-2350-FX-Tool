import React, { forwardRef } from 'react';
import { FIELD, FIELD_LABEL } from '../../theme/recipes';

type TextFieldProps = React.InputHTMLAttributes<HTMLInputElement> & { label: React.ReactNode };

/** A labelled one-line text input: the uppercase label above, the field below. */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(({ label, className = '', ...rest }, ref) => (
  <label className={FIELD_LABEL}>
    {label}
    <input ref={ref} className={`${FIELD} h-[32px] placeholder:text-te-muted ${className}`.trim()} {...rest} />
  </label>
));
TextField.displayName = 'TextField';

type TextAreaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: React.ReactNode };

/** A labelled multi-line text input. */
export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(({ label, className = '', ...rest }, ref) => (
  <label className={FIELD_LABEL}>
    {label}
    <textarea ref={ref} className={`${FIELD} py-2 resize-none placeholder:text-te-muted ${className}`.trim()} {...rest} />
  </label>
));
TextArea.displayName = 'TextArea';

type SearchFieldProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { icon?: React.ReactNode };

/** A one-line search box with a leading icon, as in the Library's top row. Name it with aria-label. */
export const SearchField: React.FC<SearchFieldProps> = ({ icon, className = '', ...rest }) => (
  <label className={`h-8 flex-1 min-w-[200px] flex items-center gap-1.5 px-2 border border-te-edge bg-te-field ${className}`.trim()}>
    {icon}
    <input
      type="search"
      className="flex-1 min-w-0 bg-transparent font-mono text-te-sm text-te-ink placeholder:text-te-muted focus:outline-none"
      {...rest}
    />
  </label>
);
