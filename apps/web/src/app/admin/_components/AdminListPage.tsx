import type { ReactNode } from 'react';

import { getTranslations } from 'next-intl/server';

import { buildAdminListHref } from '@/app/admin/_lib/build-list-href';
import type { ServerTranslator } from '@/i18n/translator';
import { desc } from 'drizzle-orm';
import type { PgTableWithColumns } from 'drizzle-orm/pg-core';

import { db } from '@/lib/db';
import { countRows } from '@/lib/db/list-query';
import { pageSearchParamsCache } from '@/lib/page-search-params';
import { getPaginationParams } from '@/lib/pagination';

import { AdminDataTable } from './AdminDataTable';
import { AdminNewButton } from './AdminNewButton';
import { AdminPaginationNav } from './AdminPaginationNav';

type AdminListPageConfig<T> = {
  // oxlint-disable-next-line typescript/no-explicit-any
  table: PgTableWithColumns<any>;
  translationNamespace: string;
  basePath: string;
  newButtonTranslationKey: string;
  headers: (t: ServerTranslator) => ReactNode[];
  emptyMessageKey: string;
  renderRow: (item: T, t: ServerTranslator) => ReactNode;
};

export function createAdminListPage<T>(config: AdminListPageConfig<T>) {
  return async function AdminListPage({
    searchParams,
  }: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
  }) {
    const { page } = await pageSearchParamsCache.parse(searchParams);
    const t = await getTranslations({ locale: 'en', namespace: config.translationNamespace });

    const totalCount = await countRows(config.table);
    const { currentPage, totalPages, limit, offset } = getPaginationParams(page, totalCount);

    const items = (await db
      .select()
      .from(config.table)
      .orderBy(desc(config.table.createdAt))
      .limit(limit)
      .offset(offset)) as T[];

    const buildHref = buildAdminListHref(config.basePath);

    return (
      <div>
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold">{t('title')}</h1>
          <AdminNewButton
            href={`${config.basePath}/new`}
            label={t(config.newButtonTranslationKey)}
          />
        </div>

        <AdminDataTable
          headers={config.headers(t)}
          items={items}
          emptyMessage={t(config.emptyMessageKey)}
          renderRow={(item) => config.renderRow(item, t)}
        />

        <AdminPaginationNav
          currentPage={currentPage}
          totalPages={totalPages}
          buildHref={buildHref}
        />
      </div>
    );
  };
}
