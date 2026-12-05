'use client';

type Option<T extends string> = {
  value: T;
  label: string;
};

type Props<T extends string> = {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Names the group for assistive technology when no visible label is tied to it. */
  ariaLabel?: string;
};

/**
 * A single-choice row of equal-width buttons on one track, for a few short,
 * fixed options that should all stay in view (a select would hide the
 * others behind a click). A label too long for its share of the row wraps
 * inside its button rather than widening it.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: Props<T>) {
  return (
    <div className="flex rounded-lg bg-secondary p-1" role="radiogroup" aria-label={ariaLabel}>
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => onChange(option.value)}
            className={`flex-1 rounded-md px-2 py-2 text-sm font-medium leading-tight transition-colors sm:px-4 ${
              isSelected ? 'bg-card text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
