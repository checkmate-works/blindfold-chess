import { VISUAL_QUADRANT_AXES, type VisualQuadrant } from '@blindfold-chess/features/quadrants';

import { QuadrantGridBoard } from './QuadrantGridBoard';

type MiniBoardProps = {
  highlightedSquares?: string[];
  quadrant?: VisualQuadrant;
};

export function MiniBoard({ highlightedSquares = [], quadrant = 'top-left' }: MiniBoardProps) {
  const { files, ranks } = VISUAL_QUADRANT_AXES[quadrant];

  return (
    <QuadrantGridBoard
      files={files}
      ranks={ranks}
      fileOffset={quadrant.endsWith('right') ? 4 : 0}
      rankOffset={quadrant.startsWith('bottom') ? 4 : 0}
      highlightedSquares={highlightedSquares}
    />
  );
}
