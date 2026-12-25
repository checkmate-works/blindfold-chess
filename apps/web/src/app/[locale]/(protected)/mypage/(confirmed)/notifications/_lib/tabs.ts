/**
 * The two tabs of `/mypage/notifications`.
 *
 * - `personal` (あなた宛て / Activity): every notification that is not about an
 *   announcement. That includes the ones no other member caused:
 *   achievements, belt ranks and AI reviews. The tab is therefore not called
 *   "social", which would leave those without a place. English says "Activity"
 *   rather than "For you", which reads as a recommendations feed.
 * - `announcements` (お知らせ): the published announcements.
 *
 * @design The tab is in the URL
 * `?tab=announcements` selects the announcements; `personal` is the bare path,
 * and an unknown value falls back to it. A reload, a shared link and the back
 * button all land on the same tab, and `?tab=` is how other pages (a chunk's
 * detail page) already spell it. A route of its own
 * (`/mypage/notifications/announcements`) was judged too heavy for switching
 * the list within one screen.
 *
 * Imported by client components too, so nothing server-only belongs here.
 */
export const NOTIFICATION_TABS = ['personal', 'announcements'] as const;

export type NotificationTab = (typeof NOTIFICATION_TABS)[number];

export function isNotificationTab(value: unknown): value is NotificationTab {
  return (NOTIFICATION_TABS as readonly unknown[]).includes(value);
}
