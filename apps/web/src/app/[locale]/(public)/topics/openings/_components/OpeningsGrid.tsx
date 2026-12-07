import { getOpeningDisplayName } from '../_lib/get-opening-display-name';
import type { OpeningWithChildren } from '../_lib/queries';
import { OpeningCard } from './OpeningCard';

type Props = {
  openings: OpeningWithChildren[];
  locale: string;
  /**
   * Translator for `topics.openings.names`, from either `getTranslations` or
   * `useTranslations` — see {@link getOpeningDisplayName}.
   */
  nameT: (key: never) => string;
};

/**
 * The openings catalogue grid: one card per opening, with its variations as
 * compact cards indented beneath it.
 *
 * Deliberately not marked `'use client'`: the openings page renders it as a
 * Server Component (passing the server translator, a function, which could
 * not cross into a Client Component), and `OpeningsListByCategory` renders
 * it on the client after filtering by category.
 */
export function OpeningsGrid({ openings, locale, nameT }: Props) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {openings.map((opening) => (
        <div key={opening.id}>
          <OpeningCard
            opening={opening}
            displayName={getOpeningDisplayName(nameT, opening.slug, opening.name)}
            locale={locale}
          />
          {opening.children.length > 0 && (
            <div className="border-l-2 border-border ml-4 pl-2 mt-1 space-y-1">
              {opening.children.map((child) => (
                <OpeningCard
                  key={child.id}
                  opening={child}
                  displayName={getOpeningDisplayName(nameT, child.slug, child.name)}
                  locale={locale}
                  compact
                />
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
