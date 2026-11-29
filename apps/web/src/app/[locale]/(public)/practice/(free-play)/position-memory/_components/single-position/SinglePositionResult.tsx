'use client';

import { type ReactNode, useMemo } from 'react';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { Button } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { fenToLichessUrl } from '@blindfold-chess/features/chess-core/fen';
import type { ExpInfo } from '@blindfold-chess/features/exp';
import { FaExternalLinkAlt } from 'react-icons/fa';

import { sanitizeNext } from '@/lib/safe-next';
import { buildProfileHref } from '@/lib/users/author-profile';

import { toggleLike } from '@/app/[locale]/(public)/practice/(free-play)/_actions/toggleLike';
import { RecreationComparison } from '@/app/[locale]/(public)/practice/(free-play)/_components/RecreationComparison';
import { ResultLikeCta } from '@/app/[locale]/(public)/practice/(free-play)/_components/ResultLikeCta';
import { ExpGainDisplay } from '@/app/[locale]/(public)/practice/_components/ExpGainDisplay';
import { PieceRecreationProgress } from '@/app/[locale]/(public)/practice/_components/PieceRecreationProgress';
import { ResultStatLine } from '@/app/[locale]/(public)/practice/_components/ResultStatLine';
import { SignUpBanner } from '@/app/[locale]/(public)/practice/_components/SignUpBanner';
import { CardLink, Divider, PagePanel, PageTitle, SectionTitle } from '@/app/[locale]/_components';
import { UserAvatar } from '@/app/[locale]/_components/UserAvatar';
import { useGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';
import type { Locale } from '@/app/[locale]/_lib/types';

import { parseResults, parseStats } from '../../_lib/result-serde';
import type { PositionAccuracy } from '../../_lib/types';

const EMPTY_BOARD_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';

type ProfileLike = {
  username?: string | null;
  avatarUrl?: string | null;
} | null;

type Props = {
  locale: Locale;
  /**
   * Locale-relative session route the "try again" button restarts (without
   * query), e.g. `/practice/position-memory/<id>/session` or
   * `/practice/position-memory/custom/<token>/session`. Decouples this view
   * from whether the run came from a saved position or an instant one.
   */
  sessionPath: string;
  breadcrumb?: ReactNode;
  expInfo?: ExpInfo | null;
  /**
   * The saved position's id/author, for the like CTA + Created-by row.
   * Undefined for runs with no backing DB position (e.g. the token-based
   * `custom/[token]/result` route), in which case that whole block is
   * omitted — there's no position to like or attribute.
   */
  positionId?: string;
  profile?: ProfileLike;
  displayName?: string;
  initialLikeCount?: number;
  initialLikedByMe?: boolean;
  /**
   * Server-rendered "next problems" tile grid (`<NextPositionsSection>`),
   * slotted in directly above the action buttons. Built by the page so the
   * candidate query and its result stay out of this client bundle; `null`
   * when there are no candidates.
   */
  nextPositions?: ReactNode;
};

export function SinglePositionResult({
  locale,
  sessionPath,
  breadcrumb,
  expInfo,
  positionId,
  profile,
  displayName,
  initialLikeCount,
  initialLikedByMe,
  nextPositions,
}: Props) {
  const searchParams = useSearchParams();
  const t = useTranslations('practice.positionMemory');
  const { preferences } = useGamePreferences();

  const score = parseFloat(searchParams.get('score') || '0');
  const timeLimit = searchParams.get('timeLimit') || '30';
  // In-game position-check run (see the custom session page): the run skipped
  // the memorize phase and carries the game's URL to return to. Both are read
  // straight off this page's own params — `returnTo` is untrusted, so it is
  // re-validated here (same-origin absolute paths only) even though the
  // session page validated it on write.
  const skipMemorize = searchParams.get('skipMemorize') === '1';
  const returnTo = sanitizeNext(searchParams.get('returnTo'));
  // Passed through untouched: the session page validates it before use.
  const startFen = searchParams.get('start');

  // "Try again" restarts the same kind of run, so the skip-memorize mode and
  // the return path both survive the retry.
  const tryAgainParams = new URLSearchParams({ timeLimit });
  if (skipMemorize) tryAgainParams.set('skipMemorize', '1');
  if (returnTo) tryAgainParams.set('returnTo', returnTo);
  if (startFen) tryAgainParams.set('start', startFen);

  const resultItem = useMemo(() => {
    const parsed = parseResults(searchParams.get('data'));
    return parsed.length > 0 ? parsed[0] : null;
  }, [searchParams]);
  const stats = useMemo(() => parseStats(searchParams.get('stats')), [searchParams]);

  const isSkipped = resultItem ? resultItem.skipped : false;

  const accuracy: PositionAccuracy | null = stats
    ? {
        correctPieces: stats.correctPieces,
        totalPieces: stats.totalPieces,
        incorrectPieces: stats.incorrectPieces,
        missingPieces: stats.missingPieces,
        extraPieces: stats.extraPieces,
        netScore: stats.correctPieces - (stats.incorrectPieces + stats.extraPieces) * 0.5,
        accuracy: score,
        details: [],
      }
    : null;

  return (
    <div className="space-y-8">
      <PageTitle>{t('title')}</PageTitle>

      <PagePanel>
        <div className="space-y-6">
          <SectionTitle>{t('result')}</SectionTitle>

          {/* Progress bar + accuracy line. A skipped run has no recreation to
              break down, so it gets the skip notice and the accuracy alone. */}
          {accuracy && !isSkipped ? (
            <PieceRecreationProgress accuracy={accuracy} namespace="practice.positionMemory" />
          ) : (
            <div className="space-y-1">
              {isSkipped && <ResultStatLine>{t('skipped')}</ResultStatLine>}
              <ResultStatLine>
                {t('accuracy')}: {score.toFixed(1)}%
                {stats && ` (${stats.correctPieces}/${stats.totalPieces})`}
              </ResultStatLine>
            </div>
          )}

          {/* Board comparison. A skipped run serialises no recreation, and
              an empty string parses to the same all-empty board as the empty
              FEN, so the diff overlay marks every original piece as missing
              either way. */}
          {resultItem && (
            <RecreationComparison
              namespace="practice.positionMemory"
              originalPosition={resultItem}
              recreatedPosition={resultItem.recreatedFen || EMPTY_BOARD_FEN}
              boardTheme={preferences.boardTheme}
              showCoordinates={preferences.showCoordinates}
            />
          )}

          {/* EXP gained — placed after the board comparison (all result
              content) and immediately before the action buttons, per user
              preference for the position-memory single-position layout. */}
          {expInfo && <ExpGainDisplay expInfo={expInfo} />}

          {/* Sign-up nudge for anonymous solvers (renders nothing when signed
              in). Sits in the same slot as the EXP card — directly above the
              action buttons — so guests who just finished a community puzzle /
              position see the prompt to create an account before the retry /
              back-to-list buttons can carry them away. (EXP and this banner are
              mutually exclusive: expInfo is null for guests.) */}
          <SignUpBanner locale={locale} />

          {/* Like CTA + Created-by attribution — only for a run backed by a
              saved position (positionId set); the token-based custom-FEN
              result has no position to like or attribute. Same slot/order as
              the puzzle result screen: like nudge directly above the action
              buttons, attribution row right below it. */}
          {positionId &&
            typeof initialLikeCount === 'number' &&
            typeof initialLikedByMe === 'boolean' && (
              <>
                <ResultLikeCta
                  initialLikeCount={initialLikeCount}
                  initialLikedByMe={initialLikedByMe}
                  onToggle={() => toggleLike(positionId, locale)}
                  label={t('likeCta')}
                  likedLabel={t('likedCta')}
                />
                <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
                  <span>{t('detail.createdBy')}</span>
                  <UserAvatar
                    profileHref={buildProfileHref(profile)}
                    avatarUrl={profile?.avatarUrl}
                    displayName={displayName ?? ''}
                    locale={locale}
                    size="xs"
                    layout="inline"
                  />
                </div>
              </>
            )}

          {/* Next problems, between the attribution and the action buttons:
              the tiles are author-first, so they read as a continuation of
              the row that just named the author, and they are the thing to
              offer before Try Again and Back to list carry the reader away.
              The same-author list link used to stand alone under the
              attribution and is now this section's header action, so the two
              read as one unit — the same move the puzzle result screen
              made. */}
          {nextPositions}

          {/* Action Buttons */}
          <div className="space-y-3">
            <Link href={`/${locale}${sessionPath}?${tryAgainParams.toString()}`} className="block">
              <Button variant="primary" size="lg" fullWidth>
                {t('detail.tryAgain')}
              </Button>
            </Link>
            {/* Back to the live game the position check was launched from.
                `returnTo` is already locale-prefixed (the play screen's own
                URL), so no `/${locale}` prefix here. */}
            {returnTo && (
              <Link href={returnTo} className="block">
                <Button variant="secondary" size="lg" fullWidth>
                  {t('backToGame')}
                </Button>
              </Link>
            )}
            <Link href={`/${locale}/practice/position-memory`} className="block">
              <Button variant="secondary" size="lg" fullWidth>
                {t('detail.backToList')}
              </Button>
            </Link>
            {resultItem && (
              <Button
                onClick={() => window.open(fenToLichessUrl(resultItem.fen), '_blank')}
                variant="secondary"
                size="lg"
                fullWidth
                icon={<FaExternalLinkAlt className="w-4 h-4" />}
              >
                {t('analyzeOnLichess')}
              </Button>
            )}
          </div>

          {/* Required Knowledge */}
          <div className="mt-8 space-y-4">
            <SectionTitle>{t('requiredKnowledge')}</SectionTitle>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <CardLink
                href="/learn/memory/position-memory"
                icon="🧠"
                title={t('articles.positionMemory.title')}
                description={t('articles.positionMemory.description')}
                locale={locale}
              />
              <CardLink
                href="/learn/memory/de-groot-experiment"
                icon="🧪"
                title={t('articles.deGrootExperiment.title')}
                description={t('articles.deGrootExperiment.description')}
                locale={locale}
              />
            </div>
          </div>
        </div>

        {breadcrumb && (
          <div className="!mt-4 space-y-4">
            <Divider />
            {breadcrumb}
          </div>
        )}
      </PagePanel>
    </div>
  );
}
