'use client';

import { Field, Select } from '@/app/admin/_components/forms';
import { parseAsInteger, parseAsString, useQueryStates } from 'nuqs';

type Props = {
  /** The URL parameter the choice is kept in, e.g. `status` for `?status=`. */
  param: string;
  /** The select's id, which the field label targets. */
  id: string;
  label: string;
  /** Label of the empty option that lifts the filter. */
  allLabel: string;
  /** The values on offer, in display order; `value` is what the parameter carries. */
  options: ReadonlyArray<{ value: string; label: string }>;
};

/**
 * A select that filters an admin list through one URL parameter: choosing a
 * value pushes it into the URL and resets `?page=` so the list restarts from
 * its first page; choosing "all" clears the parameter.
 *
 * A value in the URL that is not among `options` shows as "all": the server
 * ignores it too, so the select never claims a filter that is not applied.
 */
export function QuerySelectFilter({ param, id, label, allLabel, options }: Props) {
  const [params, setParams] = useQueryStates({
    [param]: parseAsString.withDefault(''),
    page: parseAsInteger.withDefault(1),
  });
  const raw = params[param];
  const value = options.some((option) => option.value === raw) ? raw : '';

  return (
    <Field label={label} htmlFor={id}>
      <Select
        surface="card"
        fullWidth={false}
        id={id}
        value={value}
        onChange={(e) => {
          setParams(
            { [param]: e.target.value || null, page: null },
            { history: 'push', shallow: false }
          );
        }}
      >
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}
