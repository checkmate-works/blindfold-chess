'use client';

type FilterChipOption<T extends string> = {
  value: T;
  label: string;
};

type Props<T extends string> = {
  options: FilterChipOption<T>[];
  /** The `value` of the chip that is on. */
  selected: T;
  onSelect: (value: T) => void;
  /** Names the row as a whole ("Period"). */
  ariaLabel: string;
};

/**
 * A row of single-choice chips that narrows the content under it.
 *
 * @description
 * The web side of the app's `FilterChips`, drawn the same way so a filter
 * looks alike on both: separate pill-shaped chips, 36px tall, in one row
 * that scrolls sideways once it no longer fits, so a long label never wraps
 * or squeezes its neighbours. The chip on is filled in `primary`; the others
 * take the fill of the card they sit on with a hairline and grey type, so
 * the row reads as a set of filters rather than as buttons. Exactly one chip
 * is on at a time.
 */
export function FilterChips<T extends string>({
  options,
  selected,
  onSelect,
  ariaLabel,
}: Props<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="flex gap-2 overflow-x-auto [scrollbar-width:none]"
    >
      {options.map((option) => {
        const on = option.value === selected;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onSelect(option.value)}
            className={`h-9 min-w-11 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              on
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-muted-foreground hover:bg-muted'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
