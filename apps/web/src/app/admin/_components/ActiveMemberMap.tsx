'use client';

import { useState } from 'react';

import Link from 'next/link';

import { countryName } from '@/app/admin/_lib/country-name';

import { countryCodeToFlag } from '@/lib/countries';

import type { CountryMembers } from '../_lib/active-members';
import {
  BORDERS_PATH,
  COUNTRY_POINTS,
  LAND_PATH,
  WORLD_MAP_HEIGHT,
  WORLD_MAP_WIDTH,
} from '../_lib/world-map.data';

/** A country's members, and the admin page that lists them. */
type CountryLink = CountryMembers & { href: string };

type Props = {
  /** Countries with at least one member, most members first. */
  countries: readonly CountryLink[];
  /** Describes the map to assistive technology. */
  label: string;
  /** Follows the count in the hover card, e.g. "active in this period". */
  membersLabel: string;
};

/** Radii in map pixels: of the country with most members, and the least any circle gets. */
const MAX_RADIUS = 26;
const MIN_RADIUS = 5;
/** A small circle still takes the pointer within this distance of its centre. */
const HIT_RADIUS = 12;

/**
 * Active members on a world map, one circle per country, its area in
 * proportion to the members there.
 *
 * Circles rather than coloured countries: shading gives Russia and Canada
 * the most ink whoever is there, and a member in Tonga or Samoa could not be
 * seen at all. A circle has the same size wherever its country is, and the
 * smallest is held at {@link MIN_RADIUS} so that a single member stays
 * visible beside a country with hundreds.
 *
 * The country list below the map gives every number in text with the same
 * links, so the circles are for the pointer only and stay out of the tab
 * order.
 */
export function ActiveMemberMap({ countries, label, membersLabel }: Props) {
  const [hovered, setHovered] = useState<CountryMembers | null>(null);
  const max = countries[0]?.count ?? 1;
  const radiusOf = ({ count }: CountryMembers) =>
    Math.max(MIN_RADIUS, Math.sqrt(count / max) * MAX_RADIUS);

  const [hoveredX, hoveredY] = hovered ? COUNTRY_POINTS[hovered.country] : [0, 0];
  const hoveredRadius = hovered ? radiusOf(hovered) : 0;
  // The card opens towards the middle of the map, so it is not cut at its edge.
  const opensLeft = hoveredX > WORLD_MAP_WIDTH / 2;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${WORLD_MAP_WIDTH} ${WORLD_MAP_HEIGHT}`}
        className="block h-auto w-full"
        role="img"
        aria-label={label}
      >
        <path d={LAND_PATH} fill="var(--color-border)" />
        <path d={BORDERS_PATH} fill="none" stroke="var(--color-card)" strokeWidth={0.75} />
        {/* Most members first, so a small circle lies on top of a large one. */}
        {countries.map((entry) => {
          const [cx, cy] = COUNTRY_POINTS[entry.country];
          const r = radiusOf(entry);
          return (
            <Link
              key={entry.country}
              href={entry.href}
              prefetch={false}
              tabIndex={-1}
              data-country={entry.country}
              onPointerEnter={() => setHovered(entry)}
              onPointerLeave={() => setHovered(null)}
            >
              <circle cx={cx} cy={cy} r={Math.max(r, HIT_RADIUS)} fill="transparent" />
              <circle
                cx={cx}
                cy={cy}
                r={r}
                fill="var(--color-chart-1)"
                fillOpacity={hovered?.country === entry.country ? 1 : 0.75}
                stroke="var(--color-card)"
                strokeWidth={1.5}
              />
            </Link>
          );
        })}
      </svg>
      {hovered && (
        <div
          className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg border border-border bg-card px-3 py-2 text-foreground"
          style={{
            left: `${((hoveredX + (opensLeft ? -hoveredRadius : hoveredRadius)) / WORLD_MAP_WIDTH) * 100}%`,
            top: `${(hoveredY / WORLD_MAP_HEIGHT) * 100}%`,
            transform: `translate(${opensLeft ? 'calc(-100% - 6px)' : '6px'}, -50%)`,
          }}
        >
          <div className="font-semibold">
            {countryCodeToFlag(hovered.country)} {countryName(hovered.country)}
          </div>
          <div className="text-sm text-muted-foreground">
            {hovered.count.toLocaleString('en')} {membersLabel}
          </div>
        </div>
      )}
    </div>
  );
}
