/**
 * The payloads of the announcement forms and actions. They live in a module of
 * their own because the actions cannot pass them on: `export type` re-exports
 * are forbidden inside `"use server"` files, where the Server Action transform
 * can leave them behind as value references that throw at runtime
 * (`src/lib/use-server-type-imports.test.ts`).
 */

/** What the editor form holds: an announcement's content. */
export type AnnouncementEditData = {
  slug: string;
  title: string;
  content: string;
  locale: string;
};

/** The payload `createAnnouncement` accepts. */
export type AnnouncementMutationData = AnnouncementEditData & {
  status: string;
  visibility: string;
  pinnedAt: string | null;
  publishedAt: string | null;
  sendNotification?: boolean;
};

/**
 * `updateAnnouncement` additionally toggles the banner flag; create leaves it
 * at the column default.
 */
export type AnnouncementUpdateData = AnnouncementMutationData & {
  showAsBanner: boolean;
};
