import { Link } from '@/i18n/routing';
import type { PracticeLevel } from '@blindfold-chess/features/practice-registry';
import { PracticeIcon } from '@blindfold-chess/icons';
import { HiChevronRight } from 'react-icons/hi2';

import type { RankSlug } from '@/lib/db/data/ranks';
import type { PracticeMenuType } from '@/lib/db/practice-menu-types';

import { PracticeCardVisual } from '@/app/[locale]/(public)/practice/_components/PracticeCardVisual';
import { PracticeLevelDots } from '@/app/[locale]/(public)/practice/_components/PracticeLevelDots';
import { PracticeProgressChip } from '@/app/[locale]/(public)/practice/_components/PracticeProgressChip';
import { PracticeRankBadge } from '@/app/[locale]/(public)/practice/_components/PracticeRankBadge';

type Props = {
  title: string;
  /**
   * Which module this is — the card draws the line icon before the title and
   * its example band from it.
   *
   * The card carries no description. The band shows the question and the
   * shape of its answer, and once it is next to the title a sentence like
   * "マスが明るいか暗いかを素早く識別する能力を鍛えます" has nothing left to add.
   */
  menuType: PracticeMenuType;
  /** Practice route, locale-prefixed by `Link`. */
  href: string;
  /**
   * The module's difficulty band and its name, drawn as a small line above
   * the title. The list is narrowed by rank, so this is what tells a reader
   * how hard a practice is — above all one that no rank asks for.
   */
  level: { readonly band: PracticeLevel; readonly label: string };
  /**
   * The rank this practice belongs to, or `null` when no rank asks for it —
   * then no badge is drawn. A "no rank" label is not worth the space:
   * leaving the corner empty makes the cards that do carry a rank easier to
   * pick out.
   */
  rank: { readonly slug: RankSlug; readonly label: string; readonly pressLabel: string } | null;
  /** The footer's words: the link's "Details" and the progress chip's. */
  labels: {
    readonly details: string;
    readonly tried: string;
    /** "Tried {done} / {total}", placeholders left in. */
    readonly triedCount: string;
  };
  locale: string;
  /**
   * The title's heading level: `h3` under a section title (a module's
   * related practice), `h4` under the practice list's subsections.
   */
  headingLevel?: 'h3' | 'h4';
};

/**
 * A practice module's entry in the practice list, laid out as the app's
 * practice card: the difficulty band over the title, the title with the
 * rank's belt badge beside it, the worked
 * example, then one footer line — the progress chip on the left ("Tried",
 * or "Tried n / N" while several challenges on its rank are under way) and
 * "Details ›" on the right, which says the card opens a page rather than
 * starting a run.
 *
 * The whole card goes to the practice. The rank badge inside it is a target
 * of its own (it opens the rank's introduction on the list), and a control
 * cannot be nested in a link, so the card's link is not a wrapper around its
 * content: it is an empty anchor stretched over the card (`absolute
 * inset-0`), and the badge is raised above it (`relative z-10`) so a tap on
 * the badge reaches the badge. The stretched anchor has no text, so it takes
 * its accessible name from the title.
 */
export function PracticeMenuCard({
  title,
  menuType,
  href,
  level,
  rank,
  labels,
  locale,
  headingLevel: Heading = 'h3',
}: Props) {
  // Stable and unique per page: every module is listed exactly once.
  const titleId = `practice-card-${menuType}-title`;

  return (
    <div className="relative flex h-full flex-col gap-2.5 rounded-2xl border border-border bg-card px-4 py-3.5 transition-colors hover:border-primary/30 focus-within:border-primary/30">
      <p className="-mb-1.5 flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <PracticeLevelDots level={level.band} />
        <span className="truncate">{level.label}</span>
      </p>
      <div className="flex items-start gap-2">
        {/* `min-w-0`: without it the title's own content is the card's
            minimum width, and on a 320px phone a long title beside the rank
            badge made the card wider than the screen. */}
        <Heading
          id={titleId}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-base font-bold leading-[22px] text-foreground"
        >
          <PracticeIcon
            name={menuType}
            size={20}
            aria-hidden="true"
            className="shrink-0 text-primary"
          />
          <span>{title}</span>
        </Heading>
        {rank && (
          <div className="relative z-10 shrink-0">
            <PracticeRankBadge
              slug={rank.slug}
              label={rank.label}
              pressLabel={rank.pressLabel}
              locale={locale}
            />
          </div>
        )}
      </div>
      <PracticeCardVisual menuType={menuType} />
      <div className="mt-auto flex min-h-6 items-center justify-between gap-2">
        <PracticeProgressChip
          menuType={menuType}
          triedLabel={labels.tried}
          triedCountLabel={labels.triedCount}
        />
        <span className="ml-auto flex shrink-0 items-center text-sm font-semibold text-link-primary">
          {labels.details}
          <HiChevronRight aria-hidden="true" className="size-4" />
        </span>
      </div>
      <Link
        href={href}
        locale={locale}
        aria-labelledby={titleId}
        className="absolute inset-0 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      />
    </div>
  );
}
