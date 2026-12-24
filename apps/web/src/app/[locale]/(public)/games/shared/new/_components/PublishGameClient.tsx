'use client';

import { useEffect, useState } from 'react';

import { useRouter, useSearchParams } from 'next/navigation';

import { Button, FormErrorBanner } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { ENGINE_NAMES } from '@/lib/engines';
import { LocalStorageGameRepository } from '@/lib/games/local-storage-repository';
import { isValidGameTitle } from '@/lib/games/publish-constants';
import type { Game } from '@/lib/games/saved-game-types';
import { recordSharedGame } from '@/lib/games/shared-game-store';
import { CURRENT_TERMS_VERSION, TERMS_VERSION_MISMATCH_ERROR } from '@/lib/legal/terms';
import { OBJECTIONABLE_CONTENT_ERROR } from '@/lib/validations/content';

import { stashGrantedRanks } from '@/app/[locale]/(public)/practice/_lib/granted-ranks-stash';
import { SectionTitle } from '@/app/[locale]/_components/SectionTitle';
import { TermsAcceptanceCheckbox } from '@/app/[locale]/_components/TermsAcceptanceCheckbox';
import { useAuth } from '@/app/[locale]/_contexts/AuthContext';
import type { Locale } from '@/app/[locale]/_lib/types';

import { publishGameAction } from '../../_actions/publish-game';
import { GameTitleDescriptionFields } from '../../_components/GameTitleDescriptionFields';

type Props = { locale: Locale };

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; kind: 'missing-id' | 'not-found' }
  | { status: 'loaded'; game: Game; gameId: string };

function engineLabel(game: Game): string {
  const e = game.engineConfig;
  return `${ENGINE_NAMES[e.kind]} ${e.kind === 'maia' ? e.rating : `Lv ${e.skillLevel}`}`;
}

export function PublishGameClient({ locale }: Props) {
  const t = useTranslations('sharedGames');
  const common = useTranslations('Common');
  const { hasProfile } = useAuth();
  const needsConsent = !hasProfile;
  const [accepted, setAccepted] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const gameId = searchParams.get('gameId');

  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!gameId) {
      // oxlint-disable-next-line react/set-state-in-effect -- written before this rule was enabled; not yet rewritten
      setLoad({ status: 'error', kind: 'missing-id' });
      return;
    }
    let active = true;
    (async () => {
      const game = await new LocalStorageGameRepository().load(gameId);
      if (!active) return;
      if (!game) {
        setLoad({ status: 'error', kind: 'not-found' });
        return;
      }
      setLoad({ status: 'loaded', game, gameId });
      // Suggest a title the author can keep or edit.
      // sharedGames.result.<FinalGameOutcome>: sharedGames.result.win, sharedGames.result.loss, sharedGames.result.draw
      const suffix = game.status === 'in_progress' ? '' : ` — ${t(`result.${game.status}`)}`;
      setTitle(`${engineLabel(game)}${suffix}`);
    })();
    return () => {
      active = false;
    };
  }, [gameId, t]);

  if (load.status === 'loading') {
    return <p className="text-muted-foreground py-8 text-center">{t('new.loading')}</p>;
  }
  if (load.status === 'error') {
    const msg = load.kind === 'missing-id' ? t('new.gameIdMissing') : t('new.gameNotFound');
    return <p className="text-muted-foreground py-8 text-center">{msg}</p>;
  }

  const { game, gameId: sourceGameId } = load;
  if (game.status === 'in_progress') {
    return <p className="text-muted-foreground py-8 text-center">{t('new.notFinished')}</p>;
  }
  const result = game.status; // narrowed to win | loss | draw
  const trimmedTitle = title.trim();
  const canSubmit = isValidGameTitle(trimmedTitle) && !submitting && (!needsConsent || accepted);

  async function handleSubmit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await publishGameAction({
        title: trimmedTitle,
        acceptedTermsVersion: accepted ? CURRENT_TERMS_VERSION : undefined,
        description: description.trim() || null,
        moves: game.moves,
        startingFen: game.startingFen ?? null,
        setupPlies: game.setupPlies ?? null,
        playerColor: game.playerColor,
        engineConfig: game.engineConfig,
        result,
        operationLogs: game.operationLogs ?? null,
        operationTotals: game.operationTotals ?? null,
        undoneLogs: game.undoneLogs ?? null,
        playSettings: game.gamePreferences ?? null,
        playSettingsLog: game.preferenceChangeLog ?? null,
      });

      if (!res.success) {
        setError(
          res.error === TERMS_VERSION_MISMATCH_ERROR
            ? common('termsConsent.outdated')
            : res.error === OBJECTIONABLE_CONTENT_ERROR
              ? t('new.errors.inappropriate')
              : res.error === 'rateLimited'
                ? t('new.errors.rateLimited')
                : t('new.errors.generic')
        );
        setSubmitting(false);
        return;
      }

      // Remember this localStorage game's published copy (and, for account-less
      // authors, its manage token) so the result screen links to it instead of
      // offering to publish again.
      recordSharedGame(sourceGameId, res.id, res.manageToken);

      // Stash any belt-rank grants this publish triggered, for the
      // RankAchievementModal on the destination to pick up. Mirrors the
      // challenge-completion and position-submission flows. 1kyu is earned here
      // rather than at checkmate, so without this the one rank you earn by
      // playing would be the only one granted in silence.
      stashGrantedRanks(res.grantedRanks);
      // `?toast=game_published` both shows the success toast and opens the
      // detail at the opening board (description + stats), not move 1.
      router.push(`/${locale}/games/shared/${res.id}?toast=game_published`);
    } catch {
      setError(t('new.errors.generic'));
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionTitle>{t('new.sectionTitle')}</SectionTitle>

      <GameTitleDescriptionFields
        idPrefix="game"
        title={title}
        description={description}
        onTitleChange={setTitle}
        onDescriptionChange={setDescription}
      />

      {/* Both verdicts here (rate limit / unexpected failure) belong to the
          form, not to the title or description box. */}
      {needsConsent && (
        <TermsAcceptanceCheckbox checked={accepted} onChange={setAccepted} locale={locale} />
      )}
      <FormErrorBanner message={error} />

      <Button
        variant="primary"
        size="lg"
        disabled={!canSubmit}
        onClick={handleSubmit}
        className="w-full rounded-xl font-medium"
      >
        {submitting ? t('new.submitting') : t('new.submit')}
      </Button>
    </div>
  );
}
