// @vitest-environment jsdom
/**
 * The player's board offers its FEN only when it is a legal position, with
 * the castling rights the rebuilt pieces support; otherwise a line names the
 * reason. Translations resolve through the mocked safe-translations fallback
 * (echoes the key), so assertions use the keys.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { FenActions, RecreationFenActions } from './RecreationFenActions';

vi.mock('@/i18n/use-safe-translations');

const lichessLink = () => screen.queryByRole('link', { name: /analyzeOnLichess/ });

describe('RecreationFenActions', () => {
  it('links a legal recreation to Lichess with the rights its pieces support', () => {
    // The original's KQ came along, but the h1 rook was rebuilt on g1.
    render(<RecreationFenActions fen="4k3/8/8/8/8/8/8/R3K1R1 w KQ - 0 1" />);
    expect(lichessLink()?.getAttribute('href')).toBe(
      'https://lichess.org/analysis/4k3/8/8/8/8/8/8/R3K1R1_w_Q_-_0_1'
    );
    expect(screen.getByRole('button', { name: /copyFen/ })).toBeTruthy();
  });

  it('says why instead of offering anything when a king is left out', () => {
    render(<RecreationFenActions fen="8/8/8/8/8/8/4P3/4K3 w - - 0 1" />);
    expect(lichessLink()).toBeNull();
    expect(screen.queryByRole('button', { name: /copyFen/ })).toBeNull();
    expect(screen.getByText(/unanalyzable\.kings/)).toBeTruthy();
  });
});

describe('FenActions', () => {
  it('copies the FEN and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    render(<FenActions fen={fen} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /copyFen/ }));
    });
    expect(writeText).toHaveBeenCalledWith(fen);
    expect(screen.getByRole('button', { name: /fenCopied/ })).toBeTruthy();
  });

  it('says so when the browser refuses the copy', async () => {
    const writeText = vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<FenActions fen="4k3/8/8/8/8/8/4P3/4K3 w - - 0 1" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /copyFen/ }));
    });
    expect(screen.getByRole('button', { name: /copyFailed/ })).toBeTruthy();
  });
});
