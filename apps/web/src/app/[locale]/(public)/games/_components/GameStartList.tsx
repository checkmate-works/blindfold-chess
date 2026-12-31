import type { ServerTranslator } from '@/i18n/translator';

import { ListIcon, ListRow, ListSection } from '@/app/[locale]/_components/AppList';
import type { Locale } from '@/app/[locale]/_lib/types';

import { gameStarts } from '../new/_lib/game-starts';

type Props = {
  /** A translator of the `newGame` namespace. */
  t: ServerTranslator;
  locale: Locale;
};

/**
 * The ways to start an AI game, one row each: what the new-game dialog holds,
 * both behind the "+" of the player's games (`GamesTabs`) and behind the
 * buttons of the home page's AI card (`VsAiCard`).
 *
 * Rendered on the server and handed to the dialog as its children, so that the
 * pages with the dialog need not ship the `newGame` messages. Import directly,
 * never via the `_components` barrel.
 */
export function GameStartList({ t, locale }: Props) {
  return (
    <ListSection>
      {gameStarts(t).map(({ kind, href, title, description, renderIcon }) => (
        <ListRow
          key={kind}
          href={`/${locale}${href}`}
          leading={<ListIcon>{renderIcon(18)}</ListIcon>}
          title={title}
          subtitle={description}
          testId={`new-game-${kind}`}
        />
      ))}
    </ListSection>
  );
}
