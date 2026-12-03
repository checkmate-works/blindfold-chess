import { describe, expect, it } from 'vitest';

import { buildQrCodePath } from './qr-code-path';

describe('buildQrCodePath', () => {
  it('emits one 1×1 square per dark module', () => {
    const { size, d } = buildQrCodePath('https://apps.apple.com/app/id6837850874');

    expect(size).toBeGreaterThan(0);
    const squares = d.match(/M\d+ \d+h1v1h-1z/g) ?? [];
    expect(squares.length).toBeGreaterThan(0);
    // Every dark module sits inside the matrix: no coordinate may reach `size`.
    for (const square of squares) {
      const [, col, row] = /M(\d+) (\d+)/.exec(square) ?? [];
      expect(Number(col)).toBeLessThan(size);
      expect(Number(row)).toBeLessThan(size);
    }
  });

  it('places the three finder patterns at the corners', () => {
    const { size, d } = buildQrCodePath('https://apps.apple.com/app/id6837850874');
    const isDark = (col: number, row: number) => d.includes(`M${col} ${row}h1v1h-1z`);

    // The centre of each finder pattern is dark; the ring around it, light.
    expect(isDark(3, 3)).toBe(true);
    expect(isDark(size - 4, 3)).toBe(true);
    expect(isDark(3, size - 4)).toBe(true);
    expect(isDark(5, 1)).toBe(false);
  });

  it('encodes different URLs as different shapes', () => {
    const a = buildQrCodePath('https://apps.apple.com/app/id6837850874');
    const b = buildQrCodePath('https://apps.apple.com/jp/app/id6837850874');

    expect(a.d).not.toBe(b.d);
  });
});
