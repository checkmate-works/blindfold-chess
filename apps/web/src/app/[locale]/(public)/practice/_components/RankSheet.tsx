'use client';

import type { ReactNode } from 'react';

import Link from 'next/link';

import { Button } from '@/app/_components/Button';
import type { RankSlug } from '@blindfold-chess/features/dojo-ranks';

import { rankSheetHeadingId } from '@/app/[locale]/(public)/practice/_lib/practice-rank-filter';
import { Modal } from '@/app/[locale]/_components/Modal';

/**
 * A rank's introduction over the practice list, opened from a practice
 * card's rank badge, as the app's rank sheet: what the rank certifies and
 * where the viewer stands on it (`RankGoalCard`, rendered on the server and
 * handed in as `cards`), with a button on to the rank's page.
 *
 * @description
 * The list is where a reader first meets a rank's name, usually before they
 * have opened the dojo, so the badge answers "what is 5kyu?" where it is
 * asked without leaving the list. On a phone-width screen it is a
 * bottom sheet, as in the app; on a wider one, a centered dialog.
 *
 * `slug` undefined keeps it closed.
 */
export function RankSheet({
  slug,
  cards,
  locale,
  openRankLabel,
  closeLabel,
  onClose,
}: {
  readonly slug: RankSlug | undefined;
  /** Each rank's card, keyed by rank. */
  readonly cards: Readonly<Partial<Record<RankSlug, ReactNode>>>;
  readonly locale: string;
  readonly openRankLabel: string;
  readonly closeLabel: string;
  readonly onClose: () => void;
}) {
  return (
    <Modal
      isOpen={slug !== undefined}
      onClose={onClose}
      maxWidth="max-w-md"
      trapFocus
      sheetOnMobile
      aria-labelledby={slug && rankSheetHeadingId(slug)}
    >
      {slug && (
        <div className="space-y-4 sm:p-4">
          {cards[slug]}
          <div className="space-y-2">
            <Link href={`/${locale}/dojo/ranks/${slug}`} onClick={onClose} className="block">
              <Button asChild variant="primary" size="md" fullWidth>
                {openRankLabel}
              </Button>
            </Link>
            <Button variant="outline" size="md" fullWidth onClick={onClose}>
              {closeLabel}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
