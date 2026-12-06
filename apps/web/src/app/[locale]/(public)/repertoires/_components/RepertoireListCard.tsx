import type { ReactNode } from 'react';

import { getTranslations } from 'next-intl/server';

import type { RepertoireCardMeta } from '@/lib/repertoires/card-meta';
import type { RepertoireWithProfile } from '@/lib/repertoires/queries';

import { CatalogListCard } from '@/app/[locale]/_components/CatalogListCard';

import { toggleLike } from '../_actions/toggleLike';
import { RepertoireChips } from './RepertoireChips';

type Props = {
  card: RepertoireWithProfile;
  meta: RepertoireCardMeta;
  locale: string;
  /**
   * Show the phase chip. Off for a list already scoped to one phase — the
   * opening topic page can only ever list opening repertoires.
   */
  showPhase?: boolean;
  /**
   * Where the card navigates (locale-less; the i18n Link adds the prefix).
   * Defaults to the repertoire detail page — override when the card is a
   * choice in another flow (e.g. the kata check's picker).
   */
  detailHref?: string;
  /**
   * Extra context row rendered under the description (CatalogListCard's
   * `meta` slot) — e.g. the chunk detail page's line/move deep-link chips.
   */
  metaRow?: ReactNode;
};

/**
 * One repertoire as a catalogue card: board thumbnail, author, like + comment
 * footer — the same shape the puzzle / position-memory catalogs use, via the
 * shared `CatalogListCard`. This wrapper pins everything that is true of a
 * repertoire card wherever it appears (its detail route, its i18n namespace, the
 * repertoire-scoped like action, its title chips), so the /repertoires list and
 * the opening page's Repertoires tab cannot drift apart.
 */
export async function RepertoireListCard({
  card,
  meta,
  locale,
  showPhase = true,
  detailHref,
  metaRow,
}: Props) {
  const { repertoire, profile, thumbnailFen } = card;
  const [t, tCommon] = await Promise.all([
    getTranslations({ locale, namespace: 'Repertoires' }),
    getTranslations({ locale, namespace: 'Common' }),
  ]);

  return (
    <CatalogListCard
      id={repertoire.id}
      fen={thumbnailFen}
      title={repertoire.name}
      description={repertoire.description}
      createdAt={repertoire.createdAt}
      profile={profile}
      likeMeta={meta.likeMeta}
      replyMeta={meta.replyMeta}
      detailHref={detailHref ?? `/repertoires/${repertoire.id}`}
      i18nNamespace="Repertoires"
      toggleLikeAction={toggleLike}
      justNowLabel={t('justNow')}
      authorFallbackLabel={tCommon('anonymousUser')}
      locale={locale}
      topicKey={repertoire.id}
      meta={metaRow}
      badge={
        <RepertoireChips
          locale={locale}
          side={repertoire.side}
          phase={showPhase ? repertoire.phase : undefined}
          status={repertoire.status}
        />
      }
    />
  );
}
