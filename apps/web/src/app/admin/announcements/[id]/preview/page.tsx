/**
 * Admin Announcement Preview (管理画面 お知らせプレビュー, `/admin/announcements/[id]/preview`)
 *
 * @description
 * Rendered preview of one announcement with the publish controls.
 */
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { LazyMarkdownRenderer } from '@/app/_components/LazyMarkdownRenderer';
import { requireAdminPage } from '@/app/admin/_lib/auth';
import { and, eq } from 'drizzle-orm';

import { announcements, db, notifications } from '@/lib/db';

import { AdminPageLayout } from '../../../_components/AdminPageLayout';
import { formatDateTimeLocal } from '../../../_lib/format';
import { AnnouncementPreviewForm } from '../../_components/AnnouncementPreviewForm';

export default async function PreviewAnnouncementPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminPage();

  const { id } = await params;
  const t = await getTranslations({ locale: 'en', namespace: 'Admin.announcementsTable' });

  const [announcement] = await db
    .select()
    .from(announcements)
    .where(eq(announcements.id, id))
    .limit(1);

  if (!announcement) {
    notFound();
  }

  const [existingNotification] = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(eq(notifications.targetType, 'announcement'), eq(notifications.targetId, announcement.id))
    )
    .limit(1);

  const notificationSent = !!existingNotification;

  return (
    <AdminPageLayout
      breadcrumbs={[
        { label: t('title'), href: '/admin/announcements' },
        { label: t('form.previewTitle') },
      ]}
    >
      <div className="space-y-6">
        <div>
          <h2 className="text-sm font-medium text-muted-foreground mb-2">
            {t('form.contentPreview')}
          </h2>
          <div className="border border-border rounded-lg p-6 bg-card">
            <h2 className="text-xl font-bold mb-4">{announcement.title}</h2>
            <article className="prose prose-slate dark:prose-invert max-w-none break-words">
              <LazyMarkdownRenderer content={announcement.content} skipFirstH1={true} />
            </article>
          </div>
        </div>

        <div>
          <p className="text-sm text-muted-foreground">
            {t('form.locale')}: <span className="text-foreground">{announcement.locale}</span>
          </p>
        </div>

        <AnnouncementPreviewForm
          id={announcement.id}
          announcementData={{
            slug: announcement.slug,
            title: announcement.title,
            content: announcement.content,
            locale: announcement.locale,
          }}
          defaultValues={{
            status: announcement.status ?? 'draft',
            visibility: announcement.visibility ?? 'public',
            showAsBanner: announcement.showAsBanner,
            pinnedAt: formatDateTimeLocal(announcement.pinnedAt) ?? '',
            publishedAt: formatDateTimeLocal(announcement.publishedAt) ?? '',
          }}
          notificationSent={notificationSent}
          labels={{
            status: t('form.status'),
            visibility: t('form.visibility'),
            pinnedAt: t('form.pinnedAt'),
            publishedAt: t('form.publishedAt'),
            save: t('form.save'),
            saving: t('form.saving'),
            backToEdit: t('form.backToEdit'),
            draft: t('draft'),
            published: t('published'),
            public: t('public'),
            members: t('members'),
            showAsBanner: t('form.showAsBanner'),
            showAsBannerHint: t('form.showAsBannerHint'),
            sendNotification: t('form.sendNotification'),
            notificationAlreadySent: t('form.notificationAlreadySent'),
          }}
        />
      </div>
    </AdminPageLayout>
  );
}
