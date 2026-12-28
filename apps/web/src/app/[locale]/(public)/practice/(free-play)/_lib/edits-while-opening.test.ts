import { emptyPositionDraftPayload } from '@blindfold-chess/features/position-draft';
import { describe, expect, it } from 'vitest';

import { withEditsWhileOpening } from './edits-while-opening';

const shown = { ...emptyPositionDraftPayload(), title: 'Shown', themeIds: ['a'] };
const opened = { ...shown, title: 'Newer', description: 'Newer', themeIds: ['a', 'b'] };

describe('withEditsWhileOpening', () => {
  it('gives the opened copy itself when nothing was changed on screen', () => {
    expect(withEditsWhileOpening(opened, shown, { ...shown, themeIds: ['a'] })).toBe(opened);
  });

  it('takes the changed fields from the screen and the rest from the opened copy', () => {
    expect(withEditsWhileOpening(opened, shown, { ...shown, title: 'Typed' })).toEqual({
      ...opened,
      title: 'Typed',
    });
  });

  it('keeps a field emptied on screen empty', () => {
    expect(withEditsWhileOpening(opened, shown, { ...shown, themeIds: [] }).themeIds).toEqual([]);
  });
});
