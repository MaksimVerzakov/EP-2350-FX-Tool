import React from 'react';
import { CARD, TAG } from '../../theme/recipes';

type CardProps = React.HTMLAttributes<HTMLElement> & { as?: 'div' | 'article' | 'section' | 'li' };

/** A tile inside a block, with the 3px extruded edge (guide cards, sample slots). Title it with CARD_TITLE. */
export const Card: React.FC<CardProps> = ({ as: El = 'div', className = '', ...rest }) => (
  <El className={`${CARD} ${className}`.trim()} {...rest} />
);

/** Small outlined label chip. `accent` makes it orange. */
export const Tag: React.FC<{ accent?: boolean; children: React.ReactNode }> = ({ accent, children }) => (
  <span className={`${TAG} ${accent ? 'bg-te-accent text-white' : 'bg-te-surface text-te-ink'}`}>{children}</span>
);
