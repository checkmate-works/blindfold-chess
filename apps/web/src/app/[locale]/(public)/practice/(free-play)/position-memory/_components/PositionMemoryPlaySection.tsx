import { getTranslations } from 'next-intl/server';

import { Button } from '@/app/_components';
import { FaPlusCircle } from 'react-icons/fa';

import { positionGameHref } from '@/lib/games/position-game-href';

import { Divider, SectionTitle } from '@/app/[locale]/_components';
import { HoverPrefetchIntlLink } from '@/app/[locale]/_components/HoverPrefetchIntlLink';
import type { Locale } from '@/app/[locale]/_lib/types';

import { ASIDE_SECONDARY_BUTTON_CLASS } from '../../_components/PositionDetailLayout';
import { PositionStartForm } from './single-position/PositionStartForm';

/**
 * Memorizing is the primary action here, so it leads; the "or" divider then
 * frames "new game from here" as the alternative way to reuse the position —
 * the same primary / "or" / alternatives shape the puzzle detail page and the
 * challenge modules use.
 *
 * The narrow column of a stored problem's detail page and of the custom
 * problem's start page, so the two open the same way.
 */
export async function PositionMemoryPlaySection({
  sessionPath,
  fen,
  locale,
}: {
  /** Where the start form sends the reader: the stored or the custom problem's session. */
  sessionPath: string;
  fen: string;
  locale: Locale;
}) {
  const t = await getTranslations({ locale, namespace: 'practice.positionMemory' });
  const tPlay = await getTranslations({ locale, namespace: 'play' });
  const tPractice = await getTranslations({ locale, namespace: 'practice' });

  return (
    <>
      <SectionTitle>{t('detail.solveSection')}</SectionTitle>

      <PositionStartForm sessionPath={sessionPath} locale={locale} />

      <div className="my-6 mx-auto flex w-4/5 items-center gap-4">
        <Divider className="flex-1" />
        <span className="text-sm text-muted-foreground">{tPractice('orDivider')}</span>
        <Divider className="flex-1" />
      </div>

      <div className="flex flex-col gap-3">
        <HoverPrefetchIntlLink href={positionGameHref(fen)}>
          <Button
            asChild
            variant="secondary"
            size="lg"
            className={ASIDE_SECONDARY_BUTTON_CLASS}
            icon={<FaPlusCircle />}
            fullWidth
          >
            {tPlay('newGameFromHere')}
          </Button>
        </HoverPrefetchIntlLink>
      </div>
    </>
  );
}
