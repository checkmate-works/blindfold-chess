'use client';

import { useId } from 'react';

import Link from 'next/link';

import { Button } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import type { ExpInfo } from '@blindfold-chess/features/exp';
import type { FinalGameOutcome } from '@blindfold-chess/types';
import { FaBook, FaBrain, FaClipboardList, FaCloudUploadAlt, FaRedo } from 'react-icons/fa';

import { BELT_COLOR_HEX } from '@/lib/db/data/ranks';
import type { GrantedRank } from '@/lib/db/data/ranks';
import type { GuestPromotionQualification } from '@/lib/games/guest-promotion';

import { CompactResultHeader } from '@/app/[locale]/(public)/games/play/result/_components/CompactResultHeader';
import { ExpGainDisplay } from '@/app/[locale]/(public)/practice/_components/ExpGainDisplay';
import { CloseButton } from '@/app/[locale]/_components/CloseButton';
import { type HelpStep, HelpTourButton } from '@/app/[locale]/_components/HelpTourButton';
import { Modal } from '@/app/[locale]/_components/Modal';
import { TEXT_LINK_CLASSES } from '@/app/[locale]/_lib/link-classes';

import { FinishChoiceCard } from './FinishChoiceCard';

/** Shared title/body layout for the two guest-pitch header variants. */
function PitchHeader({ title, body }: { title: string; body: string }) {
  return (
    <>
      <p className="text-center font-semibold text-foreground">{title}</p>
      <p className="text-center text-sm text-muted-foreground">{body}</p>
    </>
  );
}

/**
 * The promotion this game's result report just granted, in the words and belt
 * colour of `RankAchievementModal` (the `rankAchievement.*` copy), so a rank
 * earned at the board reads the same as one earned in a challenge or an exam.
 * Headlines the highest rank: a 1dan-grade win also clears 1kyu's looser bar,
 * and both arrive together.
 */
function RankAchievedHeader({
  grantedRanks,
  ranksHref,
}: {
  grantedRanks: GrantedRank[];
  ranksHref: string;
}) {
  const t = useTranslations('rankAchievement');
  const rank = grantedRanks.reduce((highest, r) => (r.level > highest.level ? r : highest));
  const beltColor = BELT_COLOR_HEX[rank.color ?? ''] ?? '#6b7280';

  return (
    <>
      <p className="text-center font-semibold text-foreground">{t('title')}</p>
      <div className="h-2 w-24 rounded-full" style={{ backgroundColor: beltColor }} />
      <p className="text-center text-lg font-bold text-foreground">
        {/* rankAchievement.rankNames.<RankSlug>: rankAchievement.rankNames.mukyu, rankAchievement.rankNames.5kyu, rankAchievement.rankNames.4kyu, rankAchievement.rankNames.3kyu, rankAchievement.rankNames.2kyu, rankAchievement.rankNames.1kyu, rankAchievement.rankNames.1dan (ALL_RANK_SLUGS) */}
        {t(`rankNames.${rank.slug}`)}
      </p>
      <Link href={ranksHref} className={`text-sm ${TEXT_LINK_CLASSES}`}>
        {t('viewRanks')}
      </Link>
    </>
  );
}

type Props = {
  isOpen: boolean;
  onClose: () => void;
  /** The player's terminal result, shown at the top of the modal. */
  result?: FinalGameOutcome | null;
  /**
   * Go to the result screen — review the game, comment reflections, see stats.
   * Labelled "Game Review".
   */
  onReview: () => void;
  /**
   * Open Recall — reconstruct the whole game from memory. Labelled "Recall".
   */
  onRecall: () => void;
  /**
   * Open the Kata check — compare the game's opening against the player's
   * registered repertoires (型). Labelled "Kata".
   */
  onRepertoireCheck: () => void;
  /**
   * Open the new-game setup prefilled with this game's side, engine + level
   * and settings, to play another game. Labelled "Play Again"; not offered
   * without it.
   */
  onPlayAgain?: () => void;
  /**
   * Whether this game has already been published/shared (from this browser).
   * When true, a small "published" mark rides in the Game Review card's
   * top-right corner so the player can see at a glance it is already shared.
   */
  published?: boolean;
  /**
   * Ranks this game's result report granted (signed-in players only). They
   * arrive a moment after the modal opens, when the report lands, and the
   * header then announces the promotion.
   */
  grantedRanks?: GrantedRank[];
  /**
   * The Exp this game earned (signed-in players only), shown under the
   * result. Like the ranks, it arrives a moment after the modal opens, when
   * the report lands; nothing is shown until then.
   */
  expInfo?: ExpInfo | null;
  /**
   * The locale-prefixed /dojo/ranks URL the announcement links to (built by
   * the caller). The announcement is not shown without it.
   */
  ranksHref?: string;
  /**
   * The rank requirement this win satisfies, for a signed-out player — see
   * {@link useGuestPromotion}. A guest's game is not reported, so this only
   * invites them to sign up.
   */
  guestPromotionRankSlug?: GuestPromotionQualification | null;
  /**
   * Sign-up URL for the guest pitch's CTA (a plain, locale-prefixed /sign-up
   * — built by the caller). Deliberately carries no `next`: the
   * email-confirmation hop makes a post-registration hand-off unreliable.
   */
  guestSignUpHref?: string;
  /**
   * Open this game's publish form. With it, an unpublished game gets a
   * share invitation below the cards. Publishing is about sharing the game
   * with other players; it plays no part in earning a rank.
   */
  onShare?: () => void;
  /**
   * Whether a publish would be anonymous (the viewer is signed out), so the
   * share button can say so.
   */
  publishesAnonymously?: boolean;
};

/**
 * Shown when a game ends in live play, in place of the old auto-redirect to the
 * result screen. Leads with the win/loss/draw result, then offers three next
 * steps as cards — Game Review (result screen: stats + reflections), Recall
 * (memory reconstruction), and Kata (repertoire opening check) — and below
 * them a "Play Again" button back to the setup with this game's choices, each
 * with a help-tour explanation. Dismissing it leaves the
 * player on the finished board (reopen via the board's "Next action" button).
 *
 * A signed-in player's win is graded when its result report lands, and a rank
 * that report grants (`grantedRanks`) takes the place of the "What's next?"
 * line. The cards stay: the rank is already earned, so there is nothing left
 * for the player to do about it. The Exp the same report granted (`expInfo`)
 * sits under the header, so the player sees what the game earned without
 * opening the review.
 *
 * A signed-out player's game is never reported, so when it satisfies the
 * 1kyu / 1dan game requirement (`guestPromotionRankSlug`) the header says so
 * and a sign-up button sits above the cards: once signed in, a win like this
 * one is recorded toward the rank. 1dan is pitched as the black belt.
 *
 * On a phone it is a bottom sheet, as in the app, kept compact: it fits without
 * scrolling, and a tall phone still shows part of the final position above it.
 *
 * An unpublished game, signed in or not, also gets a quiet invitation to
 * publish it below the cards (`onShare`), worded as sharing the game with
 * other players. It is deliberately separate from the rank copy: publishing
 * is welcome because it adds games for others to watch and discuss, but no
 * rank asks for it. A signed-out player's publish is anonymous, and the
 * button says so.
 */
export function GameFinishModal({
  isOpen,
  onClose,
  result,
  onReview,
  onRecall,
  onRepertoireCheck,
  onPlayAgain,
  published = false,
  grantedRanks = [],
  expInfo = null,
  ranksHref,
  guestPromotionRankSlug = null,
  guestSignUpHref,
  onShare,
  publishesAnonymously = false,
}: Props) {
  const t = useTranslations('play');
  const titleId = useId();

  const showRankAchieved = grantedRanks.length > 0 && !!ranksHref;
  // The two never meet in practice (a guest's game is not reported, so it
  // grants nothing); the announcement wins regardless.
  const showGuestPromotion = !showRankAchieved && !!guestPromotionRankSlug && !!guestSignUpHref;

  let pitchHeader: { title: string; body: string } | null = null;
  if (showGuestPromotion) {
    pitchHeader =
      guestPromotionRankSlug === '1dan'
        ? {
            title: t('finishModal.dan.title'),
            body: t('finishModal.dan.signUpBody'),
          }
        : {
            title: t('finishModal.guestPromotion.title1kyu'),
            body: t('finishModal.guestPromotion.body1kyu'),
          };
  }

  const tourSteps: HelpStep[] = [
    {
      targetId: 'finish-card-review',
      title: t('finishModal.review.title'),
      description: t('finishModal.review.description'),
    },
    {
      targetId: 'finish-card-recall',
      title: t('finishModal.recall.title'),
      description: t('finishModal.recall.description'),
    },
    {
      targetId: 'finish-card-repertoire-check',
      title: t('finishModal.repertoireCheck.title'),
      description: t('finishModal.repertoireCheck.description'),
    },
    ...(onPlayAgain
      ? [
          {
            targetId: 'finish-play-again',
            title: t('finishModal.playAgain.title'),
            description: t('finishModal.playAgain.description'),
          },
        ]
      : []),
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="max-w-lg"
      sheetOnMobile
      aria-labelledby={titleId}
    >
      <div className="relative space-y-4">
        <CloseButton
          onClick={onClose}
          size="w-5 h-5"
          className="absolute top-0 right-0 text-muted-foreground hover:text-foreground transition-colors"
        />

        <div id={titleId} className="flex flex-col items-center gap-2 pr-8">
          {result && <CompactResultHeader result={result} />}
          {showRankAchieved ? (
            <RankAchievedHeader grantedRanks={grantedRanks} ranksHref={ranksHref!} />
          ) : pitchHeader ? (
            <PitchHeader {...pitchHeader} />
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">{t('finishModal.title')}</span>
              <HelpTourButton steps={tourSteps} label={t('finishModal.help')} />
            </div>
          )}
        </div>

        <ExpGainDisplay expInfo={expInfo} className="" />

        {showGuestPromotion && (
          <Link href={guestSignUpHref!} className="block w-full">
            <Button asChild variant="primary" size="lg" fullWidth>
              {t('finishModal.guestPromotion.signUp')}
            </Button>
          </Link>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
          <FinishChoiceCard
            tourId="finish-card-review"
            icon={<FaClipboardList aria-hidden />}
            title={t('finishModal.review.title')}
            description={t('finishModal.review.description')}
            onClick={onReview}
            badge={
              published ? (
                <span
                  title={t('finishModal.publishedBadge')}
                  className="inline-flex items-center rounded-full bg-success/15 p-1 text-success"
                >
                  <FaCloudUploadAlt className="h-3 w-3" aria-hidden />
                  <span className="sr-only">{t('finishModal.publishedBadge')}</span>
                </span>
              ) : undefined
            }
          />
          <FinishChoiceCard
            tourId="finish-card-recall"
            icon={<FaBrain aria-hidden />}
            title={t('finishModal.recall.title')}
            description={t('finishModal.recall.description')}
            onClick={onRecall}
          />
          <FinishChoiceCard
            tourId="finish-card-repertoire-check"
            icon={<FaBook aria-hidden />}
            title={t('finishModal.repertoireCheck.title')}
            description={t('finishModal.repertoireCheck.description')}
            onClick={onRepertoireCheck}
          />
        </div>

        {onPlayAgain && (
          <Button
            type="button"
            onClick={onPlayAgain}
            variant="outline"
            size="md"
            fullWidth
            icon={<FaRedo aria-hidden />}
            data-tour-id="finish-play-again"
          >
            {t('finishModal.playAgain.title')}
          </Button>
        )}

        {onShare && !published && (
          <div className="flex flex-col items-center gap-2 border-t border-border pt-4">
            <p className="text-center text-sm text-muted-foreground">
              {t('finishModal.share.body')}
            </p>
            <Button type="button" onClick={onShare} variant="outline" size="md">
              {publishesAnonymously ? t('finishModal.share.anonymously') : t('result.publish')}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
