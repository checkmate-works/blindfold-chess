'use client';

import {
  Fragment,
  type ReactNode,
  type RefObject,
  Suspense,
  useEffect,
  useRef,
  useState,
} from 'react';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import { FilterChips } from '@/app/_components/FilterChips';
import { type RankSlug, isRankSlug } from '@blindfold-chess/features/dojo-ranks';

import {
  DojoEntry,
  type DojoEntryContent,
} from '@/app/[locale]/(public)/practice/_components/DojoEntry';
import { RankSheet } from '@/app/[locale]/(public)/practice/_components/RankSheet';
import { PracticeViewerProvider } from '@/app/[locale]/(public)/practice/_components/practice-viewer';
import { PRACTICE_RANK_PARAM } from '@/app/[locale]/(public)/practice/_lib/practice-rank-filter';
import { SectionTitle } from '@/app/[locale]/_components/SectionTitle';
import { SubsectionTitle } from '@/app/[locale]/_components/SubsectionTitle';

/** One card, already rendered on the server, and what the list sorts it by. */
export type PracticeListItem = {
  readonly key: string;
  /** The rank the practice belongs to, or `null` when no rank asks for it. */
  readonly rank: RankSlug | null;
  /** A timed challenge (recorded, on the leaderboard) rather than free play. */
  readonly challenge: boolean;
  readonly card: ReactNode;
};

type Props = {
  /** The dojo's row, between the list's heading and the chips. */
  readonly dojo: DojoEntryContent;
  readonly items: readonly PracticeListItem[];
  /** The ranks that get a chip, lowest first, each with its name. */
  readonly ranks: readonly { readonly slug: RankSlug; readonly label: string }[];
  /** Wording of the chip that lists every practice. */
  readonly allLabel: string;
  /** Accessible name of the chip row ("段級位で絞り込む"). */
  readonly filterLabel: string;
  /** The list's heading, at the top of the panel ("練習メニュー一覧"). */
  readonly listHeading: string;
  readonly challengeHeading: string;
  readonly freePlayHeading: string;
  /** Each rank's introduction (its `RankGoalCard`), for the rank sheet. */
  readonly rankSheet: {
    readonly cards: Readonly<Partial<Record<RankSlug, ReactNode>>>;
    /** Each rank's "show only its practices" button. */
    readonly showPracticesLabels: Readonly<Partial<Record<RankSlug, string>>>;
    readonly locale: string;
    readonly openRankLabel: string;
    readonly closeLabel: string;
  };
};

/** The value of the chip that lists every practice. */
const ALL = 'all';

type ListProps = Props & {
  /** The rank in the URL, or `undefined` for the whole list. */
  readonly selected: RankSlug | undefined;
};

/**
 * Puts the list's rank in the URL, or takes it out for `ALL`. The list is on
 * this same page, so a filter change does not throw the reader back to the
 * top of it.
 */
function useSelectRank(): (value: string) => void {
  const router = useRouter();
  const pathname = usePathname();
  return (value) => {
    const query = value === ALL ? '' : `?${PRACTICE_RANK_PARAM}=${value}`;
    router.replace(`${pathname}${query}`, { scroll: false });
  };
}

/**
 * The rank the URL narrows the list to, or `undefined` for the whole list.
 *
 * @description
 * A rank without a chip, or a value that is no rank, shows everything rather
 * than an empty list, as the app does with the same parameter. An old
 * `?level=` link (the list was narrowed by difficulty band until 2026-12)
 * lands on the whole list the same way.
 *
 * Reads `useSearchParams`, so its caller sits under a `Suspense`.
 */
function useSelectedRank(ranks: Props['ranks']): RankSlug | undefined {
  const rank = useSearchParams().get(PRACTICE_RANK_PARAM);
  return rank !== null && isRankSlug(rank) && ranks.some((option) => option.slug === rank)
    ? rank
    : undefined;
}

function FilteredList({
  items,
  ranks,
  allLabel,
  filterLabel,
  challengeHeading,
  freePlayHeading,
  selected,
}: Omit<ListProps, 'rankSheet' | 'dojo' | 'listHeading'>) {
  const select = useSelectRank();

  const shown = selected ? items.filter((item) => item.rank === selected) : items;
  const sections = [
    { heading: challengeHeading, items: shown.filter((item) => item.challenge) },
    { heading: freePlayHeading, items: shown.filter((item) => !item.challenge) },
  ];

  return (
    <div className="space-y-6">
      <FilterChips
        options={[
          { value: ALL, label: allLabel },
          ...ranks.map((rank) => ({ value: rank.slug, label: rank.label })),
        ]}
        selected={selected ?? ALL}
        onSelect={select}
        ariaLabel={filterLabel}
      />
      {sections.map(
        (section) =>
          // A section the filter leaves empty is not drawn, as in the app.
          section.items.length > 0 && (
            <section key={section.heading} className="space-y-3">
              <SubsectionTitle>{section.heading}</SubsectionTitle>
              <div className="grid gap-3 sm:grid-cols-2">
                {section.items.map((item) => (
                  <Fragment key={item.key}>{item.card}</Fragment>
                ))}
              </div>
            </section>
          )
      )}
    </div>
  );
}

function FilterFromQuery(props: Props) {
  return <FilteredList {...props} selected={useSelectedRank(props.ranks)} />;
}

/**
 * The rank sheet, wired to the list's filter. Its "show only this rank"
 * button closes it, narrows the list and scrolls back up to the chips: the
 * badge pressed may be far down a list that has just become short, and the
 * chips are what says the list is narrowed and how to undo it.
 */
function ListRankSheet({
  slug,
  ranks,
  rankSheet,
  listRef,
  onClose,
}: Pick<Props, 'ranks' | 'rankSheet'> & {
  readonly slug: RankSlug | undefined;
  /** The filtered list, whose top is the chips. */
  readonly listRef: RefObject<HTMLDivElement | null>;
  readonly onClose: () => void;
}) {
  const selected = useSelectedRank(ranks);
  const select = useSelectRank();
  const { cards, showPracticesLabels, ...labels } = rankSheet;

  // Scrolled only once the narrowed list is drawn: the page getting shorter
  // under a smooth scroll already on its way stops it past the chips.
  const scrollOnceNarrowed = useRef(false);
  useEffect(() => {
    if (!scrollOnceNarrowed.current) return;
    scrollOnceNarrowed.current = false;
    listRef.current?.scrollIntoView();
  }, [selected, listRef]);

  const showPractices = (rank: RankSlug) => {
    scrollOnceNarrowed.current = true;
    onClose();
    select(rank);
  };

  return (
    <RankSheet
      slug={slug}
      cards={cards}
      showPracticesLabel={slug && showPracticesLabels[slug]}
      onShowPractices={slug && slug !== selected ? () => showPractices(slug) : undefined}
      {...labels}
      onClose={onClose}
    />
  );
}

/**
 * The practice list, as the app's practice tab draws it: chips that narrow
 * it to one rank, over the timed challenges and the free-play drills in a
 * section each. Over the chips, outside the filter, is the way into the dojo
 * (`DojoEntry`). Unlike the app's tab, a section title comes before all of
 * it, which is how every page's main panel on the web opens.
 *
 * @description
 * The chips are "All" and then only the ranks at least one practice belongs
 * to (`practiceFilterRanks`). Narrowing keeps the two sections — whether a
 * practice is a recorded challenge is independent of its rank — and a
 * section left empty is not drawn. A practice no rank asks for is listed
 * under "All" only.
 *
 * A card's rank badge opens the rank's introduction over the list
 * (`RankSheet`), from where the list can be narrowed to that rank, and its
 * footer shows the viewer's progress, both read
 * after hydration (`PracticeViewerProvider`).
 *
 * The rank lives in the URL (`?rank=5kyu`) rather than in component state,
 * so the dojo's practice stage can open the list already narrowed to the
 * rank it is about, and a narrowed list can be linked to.
 *
 * Reading it with `useSearchParams` rather than the page's `searchParams`
 * prop is what keeps `/practice` a static route; the cards are built on the
 * server and passed in as nodes, and the `Suspense` fallback is the whole
 * list, so the prerendered HTML — the one a search engine indexes — carries
 * every practice module rather than a skeleton.
 */
export function PracticeList(props: Props) {
  const { rankSheet, ranks, dojo, listHeading } = props;
  const listRef = useRef<HTMLDivElement>(null);
  // The rank whose introduction is open, if any.
  const [sheetRank, setSheetRank] = useState<RankSlug>();

  return (
    <PracticeViewerProvider openRankSheet={setSheetRank}>
      <div className="space-y-6">
        {/* A web page's main panel opens with its section title, as on every
            other page here, so the dojo's row goes under it; the chips and
            the two sections follow, the sections as its subsections. */}
        <SectionTitle>{listHeading}</SectionTitle>
        <DojoEntry content={dojo} />
        <div ref={listRef} className="scroll-mt-20">
          <Suspense fallback={<FilteredList {...props} selected={undefined} />}>
            <FilterFromQuery {...props} />
          </Suspense>
        </div>
      </div>
      <Suspense fallback={null}>
        <ListRankSheet
          slug={sheetRank}
          ranks={ranks}
          rankSheet={rankSheet}
          listRef={listRef}
          onClose={() => setSheetRank(undefined)}
        />
      </Suspense>
    </PracticeViewerProvider>
  );
}
