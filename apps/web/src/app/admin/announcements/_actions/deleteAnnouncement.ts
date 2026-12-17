'use server';

import { expireTopicPostCounts } from '@/lib/cache-expire';
import { announcements } from '@/lib/db';
import { deleteAnnouncementWithReactions } from '@/lib/db/announcement-likes';

import { createAdminDeleteAction } from '../../_lib/action-factories';
import { revalidateAnnouncements } from '../_lib/revalidate';

const deleteBase = createAdminDeleteAction({
  table: announcements,
  revalidationPath: '/admin/announcements',
  deleteRow: deleteAnnouncementWithReactions,
  postDeleteHook: async () => {
    revalidateAnnouncements();
    // Deleting the last locale variant soft-deletes the notice's comment
    // thread in one UPDATE, which no per-post delete path sees. The thread's
    // comment count is cached for an hour on this tag, and the slug can be
    // reused before then: without this the new notice would show the old
    // count above an empty thread. Unconditional because whether the thread
    // went is decided inside the delete transaction, and expiring the tag when
    // it did not costs one recount.
    expireTopicPostCounts();
  },
});

export async function deleteAnnouncement(id: string) {
  return deleteBase(id);
}
