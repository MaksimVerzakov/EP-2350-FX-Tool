import React from 'react';
import { BLOCK, BLOCK_CARD, BLOCK_HEADER, BLOCK_PANEL, BLOCK_TITLE } from '../../theme/recipes';

type BlockProps = Omit<React.HTMLAttributes<HTMLElement>, 'title'> & {
  /** Outer element. */
  as?: 'div' | 'section' | 'nav' | 'aside';
  /** `ledger` (default): outlined in the theme's ink, like the FX card. `panel`: always outlined in te-edge. */
  face?: 'ledger' | 'panel';
  /** Title in the header bar. Without it, render your own header as the first child. */
  title?: React.ReactNode;
  /** Heading level of the title: h1 for a tab's page, h2 inside one. */
  titleAs?: 'h1' | 'h2';
  /** Buttons at the right of the header bar. */
  actions?: React.ReactNode;
  /** Extra classes for the header bar (e.g. a min height). */
  headerClassName?: string;
  /** Extra classes for the face (size, overflow). */
  cardClassName?: string;
  /** data-testid on the face. */
  cardTestId?: string;
};

/**
 * A page-level panel on the grid: the 5px extruded frame, its face, and an optional header bar.
 * Every tab's view is one Block (see LibraryView). Props other than the ones above go on the frame.
 */
export const Block: React.FC<BlockProps> = ({
  as: Outer = 'div',
  face = 'ledger',
  title,
  titleAs: Title = 'h1',
  actions,
  headerClassName = '',
  className = '',
  cardClassName = '',
  cardTestId,
  children,
  ...rest
}) => (
  <Outer className={`${BLOCK} ${className}`.trim()} {...rest}>
    <div className={`${face === 'panel' ? BLOCK_PANEL : BLOCK_CARD} ${cardClassName}`.trim()} data-testid={cardTestId}>
      {title !== undefined && (
        <div className={`${BLOCK_HEADER} ${headerClassName}`.trim()}>
          <Title className={BLOCK_TITLE}>{title}</Title>
          {actions}
        </div>
      )}
      {children}
    </div>
  </Outer>
);
