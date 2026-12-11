import React from 'react';

type PlateProps = Omit<React.HTMLAttributes<HTMLDivElement>, 'onSubmit'> & {
  /** Colour of the 24px title strip, which the right bevel continues: accent (orange) or ink. */
  tone?: 'accent' | 'ink';
  /** Render the face as a form. */
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
};

const FACE = 'relative z-10 border border-te-edge bg-te-surface text-te-ink';

/**
 * A floating plate: a face with a 5px 45° extrusion on the right and bottom, the right one
 * coloured beside a 24px title strip. Dialog and Toast are built on it. Put the strip (24px tall)
 * and the content in children; give the width in className (max-w-[420px]).
 */
export const Plate: React.FC<PlateProps> = ({ tone = 'accent', className = '', onSubmit, children, ...rest }) => (
  <div className={`relative w-full pr-[5px] pb-[5px] ${className}`.trim()} {...rest}>
    <div
      aria-hidden="true"
      className="absolute top-0 right-0 bottom-[5px] w-[5px] origin-top-left skew-y-[45deg] flex flex-col border-t border-r border-b border-te-edge"
    >
      <div className={`h-[24px] border-b border-te-edge ${tone === 'accent' ? 'bg-te-accent-deep' : 'bg-te-ink-deep'}`} />
      <div className="flex-1 bg-te-bevel" />
    </div>
    <div
      aria-hidden="true"
      className="absolute left-0 right-[5px] bottom-0 h-[5px] origin-top-left skew-x-[45deg] border-l border-b border-r border-te-edge bg-te-bevel"
    />
    {onSubmit ? (
      <form onSubmit={onSubmit} className={FACE}>
        {children}
      </form>
    ) : (
      <div className={FACE}>{children}</div>
    )}
  </div>
);
