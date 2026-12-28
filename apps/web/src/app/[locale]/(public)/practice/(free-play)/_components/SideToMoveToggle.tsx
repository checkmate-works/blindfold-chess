import { useId } from 'react';

import { SideMark } from '@/app/_components/ToneIcons';

import type { SideToMove } from '../_lib/board-editor-constants';

type Props = {
  value: SideToMove;
  onChange: (side: SideToMove) => void;
  labels: { group: string; white: string; black: string };
};

const SIDES = ['w', 'b'] as const satisfies readonly SideToMove[];

/**
 * The white-to-move / black-to-move switch above an editable board, with its
 * name in view: "White" and "Black" alone do not say what is being chosen,
 * and could as well be the colour of the pieces to place. The app draws the
 * same row in the same place (its `PositionSetupFields`).
 */
export function SideToMoveToggle({ value, onChange, labels }: Props) {
  const labelId = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span id={labelId} className="text-sm font-medium">
        {labels.group}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className="flex min-w-48 flex-1 rounded-lg bg-secondary p-1"
      >
        {SIDES.map((side) => (
          <button
            key={side}
            type="button"
            role="radio"
            aria-checked={value === side}
            onClick={() => onChange(side)}
            className={`flex flex-1 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              value === side
                ? 'bg-card text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <SideMark side={side} />
            {side === 'w' ? labels.white : labels.black}
          </button>
        ))}
      </div>
    </div>
  );
}
