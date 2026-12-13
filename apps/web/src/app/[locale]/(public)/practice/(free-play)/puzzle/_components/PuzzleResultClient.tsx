'use client';

import { type ReactNode, useEffect, useMemo, useState } from 'react';

import { Button } from '@/app/_components';
import { Link, useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { formatMovesToPgn, formatPgnToText } from '@blindfold-chess/features/chess-core/pgn-format';
import type { ExpInfo } from '@blindfold-chess/features/exp';
import { parseFenMeta } from '@blindfold-chess/features/game-play';
import { computeAttemptStatus } from '@blindfold-chess/features/puzzle';
import type { Attempt } from '@blindfold-chess/features/puzzle';
import { FaEye } from 'react-icons/fa';

import type { PuzzleSolutionMove } from '@/lib/db/schema/positions';
import { captureError } from '@/lib/sentry/capture-error';
import { readSessionItem } from '@/lib/storage/session-storage';
import { buildProfileHref } from '@/lib/users/author-profile';

import { toggleLike } from '@/app/[locale]/(public)/practice/(free-play)/_actions/toggleLike';
import type { ProfileLike } from '@/app/[locale]/(public)/practice/(free-play)/_components/PositionAuthorHeader';
import { ExpGainDisplay } from '@/app/[locale]/(public)/practice/_components/ExpGainDisplay';
import { SignUpBanner } from '@/app/[locale]/(public)/practice/_components/SignUpBanner';
import { SectionTitle } from '@/app/[locale]/_components';
import { LichessAnalysisControl } from '@/app/[locale]/_components/LichessAnalysisControl';
import { UserAvatar } from '@/app/[locale]/_components/UserAvatar';
import { lichessAnalysisUrlsAt } from '@/app/[locale]/_lib/lichess-analysis-urls';
import type { Locale } from '@/app/[locale]/_lib/types';

import { ResultLikeCta } from '../../_components/ResultLikeCta';
import { savePuzzleResult } from '../_actions/savePuzzleResult';
import { puzzleResultStorageKey, takePendingPuzzleSave } from '../_lib/puzzle-result-storage';
import { AttemptHistoryPanel, AttemptStatusBadge } from './AttemptHistoryPanel';
import { PuzzleSolutionReplay } from './PuzzleSolutionReplay';

type Props = {
  locale: Locale;
  positionId: string;
  fen: string;
  solutionLines: string[];
  solutionMoveLists: PuzzleSolutionMove[][];
  /**
   * EXP info fetched server-side via `getExpInfoBySource` from the
   * `?grant=<expEventId>` query param the session client appends on solve.
   * `null` when unauthenticated, when the param is missing, or when the
   * event was not found — in which case `<ExpGainDisplay>` renders nothing.
   */
  expInfo: ExpInfo | null;
  initialLikeCount: number;
  initialLikedByMe: boolean;
  /** Puzzle author's profile. May be null for anonymous / deleted users. */
  profile: ProfileLike;
  /** Pre-resolved display name (use `resolveAuthorName(profile, ...)` at the call site). */
  displayName: string;
  /**
   * Server-rendered "next puzzle" tile grid (`<NextPositionsSection>`), slotted
   * in directly above the action buttons. Built by the page so the candidate
   * query and its result stay out of this client bundle; `null` when there
   * are no candidates.
   */
  nextPuzzles?: ReactNode;
};

export function PuzzleResultClient({
  locale,
  positionId,
  fen,
  solutionLines,
  solutionMoveLists,
  expInfo,
  initialLikeCount,
  initialLikedByMe,
  profile,
  displayName,
  nextPuzzles,
}: Props) {
  const t = useTranslations('practice.puzzle.result');
  const tPuzzle = useTranslations('practice.puzzle');
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [solutionLine, setSolutionLine] = useState<string>(solutionLines[0] ?? '');
  const [peekCount, setPeekCount] = useState(0);
  const router = useRouter();

  // Sends the EXP grant the session page could not: it stashes the save and
  // loads this page afresh when its own call hit a deployment that no longer
  // knows the action, or was answered by a Bot Protection challenge
  // (`usePuzzleCompletion` explains both). This page was loaded as a document,
  // so it runs the current build and has passed any challenge, and the call
  // goes through; on a grant, re-requesting the
  // page with `?grant=` has the server render the EXP banner as it would
  // have on the normal path.
  useEffect(() => {
    const pending = takePendingPuzzleSave(positionId);
    if (!pending) return;
    savePuzzleResult(pending.input, pending.timeZone)
      .then((result) => {
        if (result.success && result.expEventId) {
          router.replace(
            `/practice/puzzle/${positionId}/result?grant=${encodeURIComponent(result.expEventId)}`,
            { scroll: false }
          );
        }
      })
      .catch((err) => {
        captureError(err, '[PuzzleResultClient] savePuzzleResult (resend)');
      });
  }, [positionId, router]);

  useEffect(() => {
    try {
      const stored = readSessionItem(puzzleResultStorageKey(positionId));
      if (stored) {
        const data = JSON.parse(stored) as {
          attempts: Attempt[];
          solutionLine: string;
          peekCount?: number;
        };
        // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
        setAttempts(data.attempts);
        if (data.solutionLine) {
          setSolutionLine(data.solutionLine);
        }
        if (typeof data.peekCount === 'number') {
          setPeekCount(data.peekCount);
        }
      }
    } catch {
      // sessionStorage may be unavailable or data malformed
    }
  }, [positionId]);

  // Resolve the locked solution back to its server-side `{san, note}[]` shape
  // by matching the stored `solutionLine` string against each candidate's
  // joined SAN tokens. sessionStorage carries only the line string (to keep
  // the session → result handoff compact + backward-compatible), so the
  // per-move note metadata has to be looked up from the prop the page
  // passed in. If no list matches (schema drift, cache miss), fall back to
  // the first line with null notes — the chip list still renders.
  const lockedMoves = useMemo<PuzzleSolutionMove[]>(() => {
    if (!solutionLine) return [];
    const hit = solutionMoveLists.find((list) => list.map((m) => m.san).join(' ') === solutionLine);
    if (hit) return hit;
    return solutionLine
      .split(/\s+/)
      .filter(Boolean)
      .map((san) => ({ san, note: null }));
  }, [solutionLine, solutionMoveLists]);

  const lockedSans = useMemo(() => lockedMoves.map((m) => m.san), [lockedMoves]);

  // The solution line, sent from the puzzle's own start and opened there:
  // the result screen has no move cursor (the replay above only animates),
  // and the start is where a puzzle is analysed from. Off, the switch sends
  // the puzzle position alone, as the old button did.
  const lichessAnalysisUrls = useMemo(
    () => lichessAnalysisUrlsAt({ moves: lockedSans, startingFen: fen, plies: 0, shownFen: fen }),
    [lockedSans, fen]
  );
  const getPgnText = () => {
    const { startsAsBlack, startMoveNumber } = parseFenMeta(fen);
    return formatPgnToText(formatMovesToPgn(lockedSans, startsAsBlack, startMoveNumber), fen);
  };
  const attemptStatus = useMemo(
    () => computeAttemptStatus(attempts, lockedSans),
    [attempts, lockedSans]
  );

  return (
    <div className="space-y-6">
      <PuzzleSolutionReplay
        fen={fen}
        solutionMoves={lockedMoves}
        showSectionTitle
        showMoveList={attempts.length === 0}
      />

      {/* (B) Attempt history — laid out in PGN-style W/B rows so the
       *     numbering matches the puzzle's actual move sequence (derived
       *     from the FEN's fullmove number + side-to-move). Each player
       *     turn cell shows wrong attempts as struck-through chips followed
       *     by the correct move; opponent auto-replies render as plain SAN.
       */}
      {attempts.length > 0 && (
        <div className="space-y-3">
          <SectionTitle>{t('historySection')}</SectionTitle>
          <AttemptHistoryPanel
            fen={fen}
            solutionSans={lockedSans}
            attempts={attempts}
            notes={lockedMoves.map((m) => m.note)}
          />
          <div className="flex justify-end">
            <AttemptStatusBadge status={attemptStatus} />
          </div>
        </div>
      )}

      {/* (C) Peek count */}
      {peekCount > 0 && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <FaEye className="w-4 h-4" />
          <span>{t('peekCount', { count: peekCount })}</span>
        </div>
      )}

      {/* EXP gained banner — renders nothing if `expInfo` is null (guest user,
       *  no `?grant=` param, or event not found). Placed just above the Try
       *  Again button so the EXP card sits directly over the primary CTA,
       *  matching position-memory's layout. */}
      <ExpGainDisplay expInfo={expInfo} />

      {/* Sign-up nudge for anonymous solvers (renders nothing when signed in).
          Sits in the same slot as the EXP card — directly above the action
          buttons — so guests who just solved a community puzzle see the prompt
          to create an account before the retry / back-to-list buttons can carry
          them away. (EXP and this banner are mutually exclusive: expInfo is
          null for guests.) */}
      <SignUpBanner locale={locale} />

      {/* Like nudge — sits directly above the action buttons, right where
          the user's attention already is after solving. Only shown for a
          puzzle the viewer hadn't already liked when the page loaded; once
          shown it toggles in place instead of disappearing on click. */}
      <ResultLikeCta
        initialLikeCount={initialLikeCount}
        initialLikedByMe={initialLikedByMe}
        onToggle={() => toggleLike(positionId, locale)}
        label={t('likeCta')}
        likedLabel={t('likedCta')}
      />

      {/* Single-line "Created by [avatar] name" attribution, right below the
          like CTA — the pre-panel inline style, not the SNS-style
          PositionAuthorHeader panel (that reserves space for a "⋯" menu
          this screen never has, so it reads as unbalanced empty space). */}
      <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
        <span>{tPuzzle('detail.createdBy')}</span>
        <UserAvatar
          profileHref={buildProfileHref(profile)}
          avatarUrl={profile?.avatarUrl}
          displayName={displayName}
          locale={locale}
          size="xs"
          layout="inline"
        />
      </div>

      {/* Next-puzzle tiles, directly above the action buttons: solving
          puzzles is a streak activity, so the strongest "what now" answer
          belongs where the eye lands after the like / attribution rows. The
          same-author list link that used to stand alone here now renders as
          the section's header action (the tiles are author-first, so the two
          read as one unit). */}
      {nextPuzzles}

      {/* (D) Action buttons */}
      <div className="flex flex-col gap-3 pt-4">
        <Link href={`/practice/puzzle/${positionId}`}>
          <Button asChild variant="primary" size="lg" fullWidth>
            {t('tryAgain')}
          </Button>
        </Link>
        <Link href="/practice/puzzle">
          <Button asChild variant="secondary" size="lg" fullWidth>
            {t('backToList')}
          </Button>
        </Link>
        <LichessAnalysisControl urls={lichessAnalysisUrls} getPgnText={getPgnText} size="lg" />
      </div>
    </div>
  );
}
