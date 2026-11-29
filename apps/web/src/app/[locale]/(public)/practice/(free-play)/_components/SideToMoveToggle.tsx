import type { SideToMove } from '../_lib/board-editor-constants';

type Props = {
  value: SideToMove;
  onChange: (side: SideToMove) => void;
  labels: { group: string; white: string; black: string };
};

const SIDES = ['w', 'b'] as const satisfies readonly SideToMove[];

/** The white-to-move / black-to-move switch above an editable board. */
export function SideToMoveToggle({ value, onChange, labels }: Props) {
  return (
    <div
      role="radiogroup"
      aria-label={labels.group}
      className="inline-flex rounded-md border border-border overflow-hidden text-sm"
    >
      {SIDES.map((side) => (
        <button
          key={side}
          type="button"
          role="radio"
          aria-checked={value === side}
          onClick={() => onChange(side)}
          className={`px-3 py-1.5 transition-colors ${
            value === side
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-muted'
          }`}
        >
          {side === 'w' ? labels.white : labels.black}
        </button>
      ))}
    </div>
  );
}
