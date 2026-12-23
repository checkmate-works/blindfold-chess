import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ActiveMemberMap } from './ActiveMemberMap';

const COUNTRIES = [
  { country: 'US', count: 400, href: '/us' },
  { country: 'JP', count: 100, href: '/jp' },
  { country: 'TO', count: 1, href: '/to' },
] as const;

function renderMap() {
  return render(<ActiveMemberMap countries={COUNTRIES} label="Map" membersLabel="active" />)
    .container;
}

describe('ActiveMemberMap', () => {
  it('scales circles by area and keeps a single member visible', () => {
    const container = renderMap();
    // The first circle of a country is its pointer target, the second the mark.
    const radius = (country: string) =>
      Number(container.querySelectorAll(`[data-country="${country}"] circle`)[1].getAttribute('r'));
    expect(radius('JP')).toBe(radius('US') / 2);
    expect(radius('TO')).toBeGreaterThanOrEqual(5);
  });

  it('names the country and its members on hover', () => {
    const container = renderMap();
    fireEvent.pointerEnter(container.querySelector('[data-country="TO"]')!);
    expect(screen.getByText(/Tonga/)).toBeInTheDocument();
    expect(screen.getByText('1 active')).toBeInTheDocument();
  });

  it('links each circle to the members behind it', () => {
    const link = renderMap().querySelector('[data-country="TO"]');
    expect(link).toHaveAttribute('href', '/to');
  });
});
