'use client';

import { useState, useTransition } from 'react';

import Link from 'next/link';

import { Button, FormErrorBanner } from '@/app/_components';
import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { FiFlag, FiSlash } from 'react-icons/fi';

import { buildReportHref } from '@/lib/moderation/reports/report-href';

import { Modal } from '@/app/[locale]/_components/Modal';

import type { BlockPlayerError } from '../_actions/blockPlayer';
import { blockPlayer, unblockPlayer } from '../_actions/blockPlayer';

/** The member a leaderboard row's "⋯" is about. */
export type ActionsPlayer = { readonly userId: string; readonly name: string };

type Props = {
  /** The member the dialog is about; `null` while it is closed. */
  player: ActionsPlayer | null;
  onClose: () => void;
  locale: string;
  /** Locale-prefixed path of this leaderboard page, where the report page returns. */
  returnPath: string;
};

/** Error codes the dialog has its own sentence for; anything else is `generic`. */
function errorKey(code: BlockPlayerError): 'userNotFound' | 'rateLimited' | 'generic' {
  return code === 'userNotFound' || code === 'rateLimited' ? code : 'generic';
}

/**
 * Report or block the member of a leaderboard row: the web's form of the
 * app's `PlayerActionsSheet`, a dialog titled with the member's name.
 *
 * @description
 * - **Report** is a link to the report page (`/report?type=user&id=…`), the
 *   web's one way to report, where the reasons, the details, the thanks and
 *   the offer to block live; it returns to this page.
 * - **Block** runs at once, without asking, as in the app: Undo takes it
 *   back. The web's toasts carry no action, so the dialog itself turns into
 *   "Blocked <name>." with Undo and Close, rather than closing into a
 *   snackbar as the app's sheet does. The page is refreshed on a block and
 *   on its Undo, so the member's row leaves the board and comes back
 *   (`getLeaderboard` leaves out members in a block with the viewer).
 *
 * The dialog lives in `LeaderboardTable`, not in the row, so it stays up
 * while the blocked member's row disappears behind it.
 */
export function PlayerActionsDialog({ player, onClose, locale, returnPath }: Props) {
  const t = useTranslations('leaderboard.playerActions');
  const router = useRouter();
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // A new opening starts again from the two actions.
  const [openedFor, setOpenedFor] = useState(player);
  if (player !== openedFor) {
    setOpenedFor(player);
    setBlocked(false);
    setError(null);
  }

  if (!player) return null;

  const run = (action: (userId: string) => ReturnType<typeof blockPlayer>, onDone: () => void) => {
    setError(null);
    startTransition(async () => {
      const result = await action(player.userId);
      if ('error' in result) {
        setError(t(`errors.${errorKey(result.error)}`));
        return;
      }
      onDone();
      router.refresh();
    });
  };

  return (
    <Modal isOpen title={player.name} onClose={onClose} maxWidth="max-w-sm" trapFocus>
      <div className="space-y-4">
        <FormErrorBanner message={error} />
        {blocked ? (
          <>
            <p role="status" className="text-foreground">
              {t('blocked', { name: player.name })}
            </p>
            <div className="flex justify-end gap-3">
              <Button
                variant="outline"
                onClick={() => run(unblockPlayer, onClose)}
                loading={pending}
                data-testid="leaderboard-unblock"
              >
                {t('undo')}
              </Button>
              <Button variant="primary" onClick={onClose} disabled={pending}>
                {t('close')}
              </Button>
            </div>
          </>
        ) : (
          <>
            <Link
              href={buildReportHref(locale, 'user', player.userId, returnPath)}
              className="block"
              data-testid="leaderboard-report"
            >
              <Button asChild variant="outline" fullWidth icon={<FiFlag aria-hidden />}>
                {t('report')}
              </Button>
            </Link>
            <div className="space-y-2">
              <Button
                variant="destructive"
                fullWidth
                icon={<FiSlash aria-hidden />}
                onClick={() => run(blockPlayer, () => setBlocked(true))}
                loading={pending}
                data-testid="leaderboard-block"
              >
                {t('block')}
              </Button>
              <p className="text-xs text-muted-foreground">{t('blockDescription')}</p>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
