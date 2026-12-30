import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CountrySelect } from './CountrySelect';

function search(locale: string, query: string): string[] {
  render(<CountrySelect value="" onChange={vi.fn()} locale={locale} searchPlaceholder="Search" />);
  fireEvent.click(screen.getByRole('button'));
  fireEvent.change(screen.getByPlaceholderText('Search'), { target: { value: query } });
  return screen
    .getAllByRole('button')
    .slice(1)
    .map((option) => option.textContent ?? '');
}

describe('CountrySelect search', () => {
  it('finds a country typed without its accents', () => {
    expect(search('es', 'japon')).toEqual([expect.stringContaining('Japón')]);
  });

  it('finds a country typed with its accents, in any case', () => {
    expect(search('es', 'JAPÓN')).toEqual([expect.stringContaining('Japón')]);
  });

  it('finds a country by its code', () => {
    expect(search('en', 'jp')).toEqual([expect.stringContaining('Japan')]);
  });
});
