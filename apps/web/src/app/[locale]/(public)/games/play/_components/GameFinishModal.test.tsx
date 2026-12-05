import { renderWithIntl } from '@/i18n/__test-support__/render-with-intl';
import jaMessages from '@/messages/ja.json';
import { act, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { GameFinishModal } from './GameFinishModal';

vi.mock('@/app/[locale]/_components/HelpTourButton', () => ({
  HelpTourButton: () => null,
}));

vi.mock('@/app/[locale]/(public)/games/play/result/_components/CompactResultHeader', () => ({
  CompactResultHeader: ({ result }: { result: string }) => <div data-testid="result">{result}</div>,
}));

function renderModal(props: Partial<Parameters<typeof GameFinishModal>[0]> = {}) {
  const ui = (
    <GameFinishModal
      isOpen
      onClose={vi.fn()}
      result="win"
      onReview={vi.fn()}
      onRecall={vi.fn()}
      onRepertoireCheck={vi.fn()}
      {...props}
    />
  );
  // `Modal` portals only after its mount effect runs, so a bare render()
  // returns nothing to query.
  act(() => {
    renderWithIntl(ui, { locale: 'ja' });
  });
}

const ACHIEVED_TITLE = jaMessages.rankAchievement.title;
const RANKS_HREF = '/ja/dojo/ranks';
const KYU_1 = { slug: '1kyu', level: 6, color: 'brown' };
const DAN_1 = { slug: '1dan', level: 7, color: 'black' };

describe('GameFinishModal — rank granted by the result report', () => {
  it('announces the promotion with the achievement copy and keeps the cards', () => {
    renderModal({ grantedRanks: [KYU_1], ranksHref: RANKS_HREF });

    expect(screen.getByText(ACHIEVED_TITLE)).toBeInTheDocument();
    expect(screen.getByText(jaMessages.rankAchievement.rankNames['1kyu'])).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: jaMessages.rankAchievement.viewRanks })
    ).toHaveAttribute('href', RANKS_HREF);
    // The rank is already earned, so nothing replaces the next steps.
    expect(screen.getByText(jaMessages.play.finishModal.recall.title)).toBeInTheDocument();
    expect(screen.queryByText(jaMessages.play.finishModal.title)).not.toBeInTheDocument();
  });

  it('headlines the highest rank when several arrive together', () => {
    renderModal({ grantedRanks: [KYU_1, DAN_1], ranksHref: RANKS_HREF });

    expect(screen.getByText(jaMessages.rankAchievement.rankNames['1dan'])).toBeInTheDocument();
    expect(
      screen.queryByText(jaMessages.rankAchievement.rankNames['1kyu'])
    ).not.toBeInTheDocument();
  });

  it('shows the ordinary header while no rank has been granted', () => {
    renderModal({ grantedRanks: [], ranksHref: RANKS_HREF });

    expect(screen.queryByText(ACHIEVED_TITLE)).not.toBeInTheDocument();
    expect(screen.getByText(jaMessages.play.finishModal.title)).toBeInTheDocument();
  });

  it('keeps the share invitation below the announcement', () => {
    renderModal({ grantedRanks: [KYU_1], ranksHref: RANKS_HREF, onShare: vi.fn() });

    expect(screen.getByText(ACHIEVED_TITLE)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: jaMessages.play.result.publish })
    ).toBeInTheDocument();
  });
});

describe('GameFinishModal — share invitation', () => {
  it('offers to publish an unpublished game alongside the cards, without rank copy', () => {
    const onShare = vi.fn();
    renderModal({ onShare });

    expect(screen.getByText(jaMessages.play.finishModal.share.body)).toBeInTheDocument();
    expect(screen.getByText(jaMessages.play.finishModal.recall.title)).toBeInTheDocument();
    expect(screen.queryByText(/昇級|昇格|黒帯/)).not.toBeInTheDocument();

    screen.getByRole('button', { name: jaMessages.play.result.publish }).click();
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it('says the publish is anonymous for a signed-out player', () => {
    renderModal({ onShare: vi.fn(), publishesAnonymously: true });

    expect(
      screen.getByRole('button', { name: jaMessages.play.finishModal.share.anonymously })
    ).toBeInTheDocument();
  });

  it('is not offered for a game already published, or without a way to publish', () => {
    renderModal({ onShare: vi.fn(), published: true });
    expect(screen.queryByText(jaMessages.play.finishModal.share.body)).not.toBeInTheDocument();

    renderModal({ onShare: undefined });
    expect(screen.queryByText(jaMessages.play.finishModal.share.body)).not.toBeInTheDocument();
  });
});

describe('GameFinishModal — guest promotion view', () => {
  const GUEST_1KYU_TITLE = jaMessages.play.finishModal.guestPromotion.title1kyu;
  const DAN_TITLE = jaMessages.play.finishModal.dan.title;
  const SIGN_UP_HREF = '/ja/sign-up';

  function renderGuest(props: Partial<Parameters<typeof GameFinishModal>[0]> = {}) {
    renderModal({
      guestPromotionRankSlug: '1dan',
      guestSignUpHref: SIGN_UP_HREF,
      ...props,
    });
  }

  it('pitches 1dan as the black belt with the sign-up promise and the perk', () => {
    renderGuest();

    expect(screen.getByText(DAN_TITLE)).toBeInTheDocument();
    expect(screen.getByText(jaMessages.play.finishModal.dan.signUpBody)).toBeInTheDocument();
    expect(screen.getByText(jaMessages.play.finishModal.dan.perk)).toBeInTheDocument();
    expect(screen.queryByText(GUEST_1KYU_TITLE)).not.toBeInTheDocument();
  });

  it('pitches 1kyu with its one-line sign-up promise (no perk line)', () => {
    renderGuest({ guestPromotionRankSlug: '1kyu' });

    expect(screen.getByText(GUEST_1KYU_TITLE)).toBeInTheDocument();
    expect(
      screen.getByText(jaMessages.play.finishModal.guestPromotion.body1kyu)
    ).toBeInTheDocument();
    expect(screen.queryByText(jaMessages.play.finishModal.dan.perk)).not.toBeInTheDocument();
  });

  it('offers sign-up above the cards, with anonymous sharing as a separate option', () => {
    renderGuest({ onShare: vi.fn(), publishesAnonymously: true });

    expect(
      screen.getByRole('link', { name: jaMessages.play.finishModal.guestPromotion.signUp })
    ).toHaveAttribute('href', SIGN_UP_HREF);
    expect(screen.getByText(jaMessages.play.finishModal.recall.title)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: jaMessages.play.finishModal.share.anonymously })
    ).toBeInTheDocument();
  });

  it('yields to a granted rank when both are set', () => {
    renderGuest({ grantedRanks: [KYU_1], ranksHref: RANKS_HREF });

    expect(screen.getByText(ACHIEVED_TITLE)).toBeInTheDocument();
    expect(screen.queryByText(DAN_TITLE)).not.toBeInTheDocument();
  });

  it('does not pitch without a sign-up URL', () => {
    renderGuest({ guestSignUpHref: undefined });

    expect(screen.queryByText(DAN_TITLE)).not.toBeInTheDocument();
  });
});

describe('GameFinishModal — earned Exp', () => {
  const EXP = { earnedExp: 42, totalExp: 1042, level: 6, levelUp: false, progressPercent: 10 };

  it('shows what the game earned once the report lands', () => {
    renderModal({ expInfo: EXP });

    expect(screen.getByText('+42 EXP')).toBeInTheDocument();
    expect(screen.getByText('Lv.6')).toBeInTheDocument();
    // The next steps stay.
    expect(screen.getByText(jaMessages.play.finishModal.recall.title)).toBeInTheDocument();
  });

  it('shows no Exp before the report lands, or for a guest', () => {
    renderModal({ expInfo: null });

    expect(screen.queryByText(/EXP$/)).not.toBeInTheDocument();
  });
});

describe('GameFinishModal — play again', () => {
  const PLAY_AGAIN = jaMessages.play.finishModal.playAgain.title;

  it('offers another game alongside the next steps', () => {
    const onPlayAgain = vi.fn();
    renderModal({ onPlayAgain });

    expect(screen.getByText(jaMessages.play.finishModal.recall.title)).toBeInTheDocument();
    screen.getByRole('button', { name: PLAY_AGAIN }).click();
    expect(onPlayAgain).toHaveBeenCalledTimes(1);
  });

  it('is not offered without a way to start one', () => {
    renderModal({ onPlayAgain: undefined });

    expect(screen.queryByRole('button', { name: PLAY_AGAIN })).not.toBeInTheDocument();
  });
});
