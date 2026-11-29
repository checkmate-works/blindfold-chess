import type { Side } from '@blindfold-chess/types';

/**
 * The white / black side radio group of the repertoire forms. The caller owns
 * the copy because the forms read it from different translators: `legend` is
 * the group label and `sideLabel` turns a side into its radio label.
 */
export function RepertoireSideField({
  legend,
  side,
  onChange,
  sideLabel,
}: {
  legend: string;
  side: Side;
  onChange: (side: Side) => void;
  sideLabel: (side: Side) => string;
}) {
  return (
    <fieldset>
      <legend className="block text-sm font-medium text-foreground">{legend}</legend>
      <div className="mt-2 flex gap-4">
        {(['white', 'black'] as const).map((value) => (
          <label key={value} className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="radio"
              name="side"
              value={value}
              checked={side === value}
              onChange={() => onChange(value)}
            />
            {sideLabel(value)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
