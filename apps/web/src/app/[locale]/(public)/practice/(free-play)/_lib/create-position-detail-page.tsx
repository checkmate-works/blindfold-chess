import type { ComponentProps, ReactNode } from 'react';

import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { FiEdit2, FiFlag, FiGitBranch } from 'react-icons/fi';

import { resolveNativeThumbCreatives } from '@/lib/ads/ad';
import type { AdSlot } from '@/lib/ads/registry';
import { getOptionalUser } from '@/lib/auth';
import { buildReportHref } from '@/lib/moderation/reports/report-href';
import { loadNextPositions } from '@/lib/positions/next-positions';
import type { getPositionWithProfileById } from '@/lib/positions/queries';
import { resolveAuthorName } from '@/lib/users/display-name';

import { RankAchievementModal } from '@/app/[locale]/(public)/practice/_components/RankAchievementModal';
import { MoveNotationText } from '@/app/[locale]/(public)/topics/_components/MoveNotationText';
import { validateSort } from '@/app/[locale]/(public)/topics/_lib/pagination';
import { SectionTitle } from '@/app/[locale]/_components';
import { ActionsMenu, type ActionsMenuItem } from '@/app/[locale]/_components/ActionsMenu';
import { RelatedTags } from '@/app/[locale]/_components/RelatedTags';
import { generateCanonicalMetadata, resolveTitle } from '@/app/[locale]/_lib/metadata';
import type { Locale } from '@/app/[locale]/_lib/types';

import { ForkProvenanceNote } from '../_components/ForkProvenanceNote';
import { NextPositionsSection } from '../_components/NextPositionsSection';
import { PositionAuthorHeader } from '../_components/PositionAuthorHeader';
import { PositionCommentSection } from '../_components/PositionCommentSection';
import { PositionCoverBoard } from '../_components/PositionCoverBoard';
import { PositionDetailLayout } from '../_components/PositionDetailLayout';
import { PositionEngagementRow } from '../_components/PositionEngagementRow';
import { PositionEditRequestSuggestLink } from '../_components/edit-request/PositionEditRequestLinks';
import type { PositionRouteKind } from './create-position-route-pages';
import { loadPositionDetailPage } from './load-position-detail-page';

type DetailRow = NonNullable<Awaited<ReturnType<typeof getPositionWithProfileById>>>;
type DetailPosition = DetailRow['position'];

/** The translator for the route's own namespace (`practice.puzzle`, …). */
type RouteTranslator = Awaited<ReturnType<typeof getTranslations>>;

type Props = {
  params: Promise<{
    locale: Locale;
    id: string;
  }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** What the route-specific slots get to build their part from. */
type SlotArgs = {
  position: DetailPosition;
  locale: Locale;
  t: RouteTranslator;
};

/** The wiring of the comment thread that differs per route. */
type CommentWiring = Pick<
  ComponentProps<typeof PositionCommentSection>,
  'sortTranslationKey' | 'commentsNamespace' | 'loadMoreAction' | 'thread' | 'newPostForm'
>;

export interface PositionDetailPageOptions {
  /** Load the row for the page and its metadata. `null` renders a 404. Each
   * route passes the loader its other pages share, so the request-scoped
   * `cache()` keeps it to one read. */
  loadRow: (id: string) => Promise<DetailRow | null>;
  /** Native-ad slot feeding the "other positions" grid. */
  nativeAdSlot: AdSlot;
  /** Whether the piece summary names the side to move. */
  showSideToMove: boolean;
  /** `ForkProvenanceNote` wording for a parent of another kind. */
  crossTypeLabels: (t: RouteTranslator) => { crossTypeFrom: string; crossTypeFromDeleted: string };
  /** Fork-derived menu items beyond "Fork", shown alongside it when forking is allowed. */
  extraForkMenuItems?: (args: SlotArgs) => ActionsMenuItem[];
  /** The owner-only delete action inside the menu. */
  renderDeleteButton: (args: { positionId: string; locale: Locale }) => ReactNode;
  /** The body under the tags: how the reader starts working on this position. */
  renderPlay: (args: SlotArgs) => ReactNode;
  /** Heading and turn labels for the "other positions" grid. */
  nextPositionsLabels: (
    t: RouteTranslator
  ) => ComponentProps<typeof NextPositionsSection>['labels'];
  /** The author's list of this kind, under `/u/<username>/problems/`, and its link label. */
  authorList: { pathSegment: string; label: (t: RouteTranslator) => string };
  comments: (args: {
    positionId: string;
    locale: Locale;
    sortBy: ReturnType<typeof validateSort>;
  }) => CommentWiring;
}

/**
 * Build the `generateMetadata` + `Page` pair for a position's detail page
 * (`/practice/<slug>/[id]`), shared by the puzzle and position-memory routes.
 *
 * The page shape is the same for both: canonical metadata from the row's
 * title, the fork provenance note, the masked board leading the page with the
 * piece summary under it, the description,
 * related tags with the edit-request link, the author header with its
 * edit/fork/delete menu, engagement, the "other positions" grid and the
 * comment thread. What differs — how the reader starts (a memorize form, or a
 * solve button with alternatives), the fork menu's extras, labels, ad slot and
 * comment wiring — is injected via {@link PositionDetailPageOptions}.
 *
 * The concrete `page.tsx` keeps its TSDoc and `export const dynamic`
 * literally (Next.js reads route-segment config from the file's own source)
 * and re-exports what this returns.
 */
export function createPositionDetailPage(
  route: PositionRouteKind,
  options: PositionDetailPageOptions
) {
  const { slug, namespace, positionType } = route;
  const {
    loadRow,
    nativeAdSlot,
    showSideToMove,
    crossTypeLabels,
    extraForkMenuItems,
    renderDeleteButton,
    renderPlay,
    nextPositionsLabels,
    authorList,
    comments,
  } = options;

  async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { locale, id } = await params;
    const t = await getTranslations({ locale, namespace });

    const row = await loadRow(id);

    if (!row) {
      return { title: t('detail.title') };
    }

    return {
      ...generateCanonicalMetadata({
        locale,
        path: `practice/${slug}/${id}`,
        title: row.position.title,
        description: t('description'),
      }),
      title: resolveTitle(row.position.title, locale),
    };
  }

  async function Page({ params, searchParams }: Props) {
    const { locale, id } = await params;
    const sortBy = validateSort(((await searchParams).sort as string | undefined) ?? 'new');
    const t = await getTranslations({ locale, namespace });
    const tTags = await getTranslations({ locale, namespace: 'practice.tags' });
    const tNav = await getTranslations({ locale, namespace: 'navigation' });
    const tReport = await getTranslations({ locale, namespace: 'report' });

    const row = await loadRow(id);

    if (!row) {
      notFound();
    }

    const { position, profile } = row;
    const tCommon = await getTranslations({ locale, namespace: 'Common' });
    const displayName = resolveAuthorName(profile, { fallback: tCommon('deletedUser') });

    const currentUser = await getOptionalUser();
    const {
      likeMeta,
      relatedChunks,
      relatedThemes,
      commentCount,
      comments: loadedComments,
      hasMoreComments,
      forkParent,
      forkCount,
      canFork,
      attachments,
      hasTrackedHistory,
      edited,
    } = await loadPositionDetailPage({
      position,
      kind: positionType,
      currentUserId: currentUser?.id,
      locale,
      sortBy,
    });

    // The same grid the result screen carries, ranked the same way (this
    // author first, then the newest) and scoped to this catalog: a position
    // of the other kind offered here would be a different task under the same
    // heading. The thumb pool is empty for an ad-free reader, which puts the
    // grid back to four positions.
    const [otherPositions, nativeAdCreatives] = await Promise.all([
      loadNextPositions(position, positionType),
      resolveNativeThumbCreatives(nativeAdSlot, currentUser?.id ?? null, locale),
    ]);

    const forkedFromNote = (
      <ForkProvenanceNote
        positionId={position.id}
        forkedFromId={position.forkedFromId}
        forkParent={forkParent}
        forkCount={forkCount}
        pathPrefix={`practice/${slug}`}
        labels={{
          forkedFrom: t('detail.forkedFrom'),
          forkedFromDeleted: t('detail.forkedFromDeleted'),
          forksSection: (count) => t('detail.forksSection', { count }),
          ...crossTypeLabels(t),
        }}
      />
    );

    const isOwner = currentUser?.id === position.userId;
    const slotArgs: SlotArgs = { position, locale, t };

    const menuItems: ActionsMenuItem[] = [
      ...(isOwner
        ? [
            {
              key: 'edit',
              label: t('detail.editAction'),
              href: `/${locale}/practice/${slug}/${position.id}/edit`,
              icon: <FiEdit2 className="h-4 w-4" aria-hidden />,
            },
          ]
        : []),
      ...(canFork
        ? [
            {
              key: 'fork',
              label: t('detail.forkAction'),
              href: `/${locale}/practice/${slug}/new?from=${position.id}`,
              icon: <FiGitBranch className="h-4 w-4" aria-hidden />,
            },
            ...(extraForkMenuItems?.(slotArgs) ?? []),
          ]
        : []),
      // Anyone but the owner may report the position, signed-out visitors
      // included: the report page sends them to sign in and back.
      ...(isOwner
        ? []
        : [
            {
              key: 'report',
              label: tReport('entryLabel'),
              href: buildReportHref(
                locale,
                'position',
                position.id,
                `/${locale}/practice/${slug}/${position.id}`
              ),
              icon: <FiFlag className="h-4 w-4" aria-hidden />,
            },
          ]),
    ];

    return (
      <PositionDetailLayout
        title={position.title}
        locale={locale}
        headerNote={forkedFromNote}
        breadcrumbItems={[
          { label: tNav('practice'), href: '/practice' },
          { label: t('list.title'), href: `/practice/${slug}` },
          { label: position.title },
        ]}
        aside={
          <>
            {renderPlay(slotArgs)}

            <PositionAuthorHeader
              profile={profile}
              displayName={displayName}
              createdByLabel={t('detail.createdBy')}
              locale={locale}
              createdAt={position.createdAt}
              edited={edited}
              editedLabel={t('detail.edited')}
              editedHref={
                hasTrackedHistory ? `/${locale}/practice/${slug}/${position.id}/history` : undefined
              }
              menu={
                isOwner || menuItems.length > 0 ? (
                  <ActionsMenu ariaLabel={t('detail.moreActions')} items={menuItems}>
                    {isOwner && renderDeleteButton({ positionId: position.id, locale })}
                  </ActionsMenu>
                ) : undefined
              }
            />

            <PositionEngagementRow
              positionId={position.id}
              kind={positionType}
              locale={locale}
              likeMeta={likeMeta}
            />

            {/* Above the comments, not below them: a reader who has scrolled past
                the whole thread has already decided this is not the position
                they want, and the grid is how they leave for one that is. On a
                desktop it is beside them, under the actions. */}
            <NextPositionsSection
              positions={otherPositions}
              nativeAdCreatives={nativeAdCreatives}
              locale={locale}
              basePath={`/practice/${slug}`}
              labels={nextPositionsLabels(t)}
              inSideColumn
              authorLink={
                profile?.username
                  ? {
                      href: `/u/${profile.username}/problems/${authorList.pathSegment}`,
                      label: authorList.label(t),
                    }
                  : undefined
              }
            />
          </>
        }
        discussion={
          <PositionCommentSection
            locale={locale}
            currentUserId={currentUser?.id}
            detail={{ commentCount, comments: loadedComments, hasMoreComments, attachments }}
            sortBy={sortBy}
            basePath={`/practice/${slug}/${position.id}`}
            {...comments({ positionId: position.id, locale, sortBy })}
          />
        }
      >
        {/* The position first: it is what the page is about. The board is
            masked, and the piece list on its glass is the position as text. */}
        <PositionCoverBoard fen={position.fen} showSideToMove={showSideToMove} />

        <SectionTitle>{t('detail.descriptionSection')}</SectionTitle>

        {position.description && (
          <p className="text-foreground whitespace-pre-wrap">
            <MoveNotationText text={position.description} locale={locale} fen={position.fen} />
          </p>
        )}

        <RelatedTags
          themes={relatedThemes}
          chunks={relatedChunks}
          locale={locale}
          labels={{
            sectionTitle: (count) => t('detail.usefulSection', { count }),
            badgeTheme: tTags('badge.theme'),
            badgeChunk: tTags('badge.chunk'),
          }}
          action={
            <PositionEditRequestSuggestLink
              positionId={position.id}
              positionType={positionType}
              viewerId={currentUser?.id ?? null}
              ownerId={position.userId}
              locale={locale}
            />
          }
        />

        <RankAchievementModal locale={locale} />
      </PositionDetailLayout>
    );
  }

  return { generateMetadata, Page };
}
