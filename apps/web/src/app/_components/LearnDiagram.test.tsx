import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LearnDiagram } from './LearnDiagram';

vi.mock('@/i18n/use-safe-locale', () => ({ useSafeLocale: () => 'ja' }));
afterEach(cleanup);
describe('LearnDiagram controls', () => {
  it('updates the knight range on selection and preserves coordinates when flipped', () => {
    render(<LearnDiagram kind="knight" />);
    fireEvent.click(screen.getByRole('button', { name: 'a1' }));
    expect(screen.getByText('選択: a1 · 強調したマス: b3, c2')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: '盤面を反転' }));
    expect(screen.getByRole('button', { name: 'a1 ♘' })).toBeDefined();
  });
  it('hides memory pieces and answer text, then restores them', () => {
    render(<LearnDiagram kind="memory" />);
    expect(screen.getByRole('button', { name: 'g1 ♔' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: '駒を隠す' }));
    expect(screen.queryByRole('button', { name: 'g1 ♔' })).toBeNull();
    expect(screen.getByRole('button', { name: 'g1' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '駒を表示' }));
    expect(screen.getByRole('button', { name: 'g1 ♔' })).toBeDefined();
  });
});
