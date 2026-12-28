import { expect, it } from 'vitest';

import { formatEvaluation } from './format-evaluation';

it.each([
  [{ score: 132 }, '+1.3'],
  [{ score: -50 }, '-0.5'],
  [{ score: -4 }, '0.0'],
  [{ score: 10000, mate: 3 }, '#3'],
  [{ score: -10000, mate: -2 }, '#-2'],
])('writes %o as %s', (evaluation, expected) => {
  expect(formatEvaluation(evaluation)).toBe(expected);
});
