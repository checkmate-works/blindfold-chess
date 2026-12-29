/**
 * Admin notification kinds (管理者通知の種別) — the one list of what the
 * admin inbox can hold, and everything that differs between kinds.
 *
 * @description
 * Every row of `admin_notifications` has a `kind` from this list. The inbox
 * page, the bell, the hourly and daily emails and the writer
 * (`notifyAdmins` in `./notify.ts`) read a kind's label, link and urgency
 * from here and nowhere else, so none of them has a branch per kind.
 *
 * @howto Adding a kind
 * 1. Add one entry to {@link ADMIN_NOTIFICATION_KINDS} below.
 * 2. Call `notifyAdmins(tx, { kind: '<the new kind>' })` once, where the
 *    event happens, inside the transaction that records the event.
 *
 * That is all: no migration (`kind` is a varchar), no change to the sidebar,
 * the inbox page, the cron route or the emails. A kind whose work has an end
 * the code can see (`resolution: 'tracked'`) needs one more call, to
 * `resolveAdminNotification`, where that end is recorded.
 *
 * This module has no server-only import, so client components may read
 * labels and links from it.
 */
import { flaggedContentHref } from '@/lib/moderation/flagged-content/kinds';

/**
 * How soon a kind has to reach the moderator.
 *
 * - `action`: someone has to decide or do something (a report, flagged
 *   content). Goes into the hourly email.
 * - `info`: already in effect, nothing to decide (a block). Shown in the
 *   inbox and gathered into one email a day.
 *
 * Two levels and not one, because a single stream forces a choice between
 * mailing every block within the hour, which is what made the previous
 * digest noisy, and delaying reports to a daily email, which the 24-hour
 * review promise in the terms does not allow.
 */
export type AdminNotificationUrgency = 'action' | 'info';

/** What a kind's link is built from: the row's polymorphic target, if it has one. */
export type AdminNotificationTarget = { targetType: string | null; targetId: string | null };

export type AdminNotificationKindDefinition = {
  /**
   * Shown in the inbox, in English like the rest of the admin panel's
   * vocabulary lists (`TARGET_TYPE_LABELS`, `adminErrorMessage`).
   */
  label: string;
  /** Singular and plural for a count in an email: "1 new block", "3 new blocks". */
  emailNoun: readonly [singular: string, plural: string];
  urgency: AdminNotificationUrgency;
  /**
   * `tracked`: the notification stands for work that stays open until the
   * code records its end (a reported target until it is resolved). Such a
   * kind is written with a `dedupeKey`, so a second event on the same thing
   * adds no row while the first is unresolved; its end is recorded with
   * `resolveAdminNotification`, which also marks it read; and while it is
   * unresolved it earns one reminder email after 12 hours.
   *
   * `none`: an event with no end the code can see. Each call writes a row,
   * and reading it is all there is to do with it here.
   */
  resolution: 'tracked' | 'none';
  /** Admin page for one notification of this kind. */
  href: (target: AdminNotificationTarget) => string;
  /** Admin page an email links to for all notifications of this kind. */
  listHref: string;
  /** A sentence added to an email that contains this kind. */
  emailNote?: string;
};

export const ADMIN_NOTIFICATION_KINDS = {
  /**
   * A target with at least one open content report. One row per target: the
   * moderator decides per target, and more reports on it change nothing
   * about what is waiting.
   */
  content_report: {
    label: 'Content reported',
    emailNoun: ['reported target', 'reported targets'],
    urgency: 'action',
    resolution: 'tracked',
    href: ({ targetType, targetId }) =>
      targetType && targetId ? `/admin/reports/${targetType}/${targetId}` : '/admin/reports',
    listHref: '/admin/reports',
    emailNote: 'Every report must be reviewed within 24 hours of its arrival.',
  },
  /**
   * A member blocked another. The row says only that a block happened; who
   * blocked whom is in the activity log, behind the admin gate.
   */
  member_block: {
    label: 'Member blocked another member',
    emailNoun: ['new block between members', 'new blocks between members'],
    urgency: 'info',
    resolution: 'none',
    href: () => '/admin/activity-log?action=block',
    listHref: '/admin/activity-log?action=block',
    emailNote: 'A block is already in effect and needs no decision.',
  },
  /**
   * The periodic avatar check flagged an avatar that is already public.
   *
   * Like the other flagged-text kinds below, it links to its kind's tab of the
   * review queue, where the moderator sees whose content it is and decides.
   * The row itself still carries no id and names no member, because it is
   * copied into the inbox and the emails: it says only that something waits.
   */
  avatar_flagged: {
    label: 'Avatar flagged by the image check',
    emailNoun: ['flagged avatar', 'flagged avatars'],
    urgency: 'action',
    resolution: 'none',
    href: () => flaggedContentHref('avatar'),
    listHref: flaggedContentHref('avatar'),
  },
  /**
   * The periodic text check flagged a post, reply or comment. Links to the
   * posts in the review queue; the row names neither the post nor its author.
   */
  post_text_flagged: {
    label: 'Post flagged by the text check',
    emailNoun: ['flagged post', 'flagged posts'],
    urgency: 'action',
    resolution: 'none',
    href: () => flaggedContentHref('post'),
    listHref: flaggedContentHref('post'),
  },
  /**
   * The text check flagged the title and description of a published game.
   * The row carries no game id: like every flagged-text kind it says only
   * that something waits, and the moderator finds the flagged games behind
   * the admin gate, on the games tab of the review queue it links to. Its own
   * kind, not the post kind, because the two are different tabs there and are
   * taken down by different actions.
   */
  game_text_flagged: {
    label: 'Published game flagged by the text check',
    emailNoun: ['flagged published game', 'flagged published games'],
    urgency: 'action',
    resolution: 'none',
    href: () => flaggedContentHref('game'),
    listHref: flaggedContentHref('game'),
  },
  /**
   * The text check flagged a comment on a published game. As for a game, the
   * row is a count's worth of "something waits", with no comment id or text;
   * the comments are on their own tab of the review queue.
   */
  game_comment_text_flagged: {
    label: 'Game comment flagged by the text check',
    emailNoun: ['flagged game comment', 'flagged game comments'],
    urgency: 'action',
    resolution: 'none',
    href: () => flaggedContentHref('game_comment'),
    listHref: flaggedContentHref('game_comment'),
  },
  /**
   * The text check flagged a chunk's title and description. As for every
   * flagged-text kind the row carries no id and names nobody; the chunks are
   * on their own tab of the review queue, where one is removed by the chunk
   * list's admin delete.
   */
  chunk_text_flagged: {
    label: 'Chunk flagged by the text check',
    emailNoun: ['flagged chunk', 'flagged chunks'],
    urgency: 'action',
    resolution: 'none',
    href: () => flaggedContentHref('chunk'),
    listHref: flaggedContentHref('chunk'),
  },
  /**
   * The text check flagged an edit request on a draft chunk: its proposed
   * title, proposed description or comment. Its own kind because the review
   * queue has no removal for one, so what the moderator can do differs from
   * a chunk's.
   */
  chunk_edit_request_text_flagged: {
    label: 'Chunk edit request flagged by the text check',
    emailNoun: ['flagged chunk edit request', 'flagged chunk edit requests'],
    urgency: 'action',
    resolution: 'none',
    href: () => flaggedContentHref('chunk_edit_request'),
    listHref: flaggedContentHref('chunk_edit_request'),
  },
  /**
   * The text check flagged a puzzle or a position-memory problem: its title,
   * its description or a note on one of a puzzle's moves. The row carries no
   * id; the problems are on one tab of the review queue, where one is
   * removed by the admin delete (`deleteProblem`).
   */
  problem_text_flagged: {
    label: 'Problem flagged by the text check',
    emailNoun: ['flagged problem', 'flagged problems'],
    urgency: 'action',
    resolution: 'none',
    href: () => flaggedContentHref('problem'),
    listHref: flaggedContentHref('problem'),
  },
  /**
   * The text check flagged a row of a problem's edit history: a title, a
   * description or a note as it was before or after one edit. Its own kind,
   * not the problem kind, because what was judged is a past text, which the
   * problem may no longer have, and what the moderator can take down is that
   * row of the history, not the problem. The rows are on their own tab of
   * the review queue; as for every flagged-text kind, the notification
   * carries no id and names nobody.
   */
  problem_revision_text_flagged: {
    label: 'Problem edit history flagged by the text check',
    emailNoun: ['flagged problem edit', 'flagged problem edits'],
    urgency: 'action',
    resolution: 'none',
    href: () => flaggedContentHref('problem_revision'),
    listHref: flaggedContentHref('problem_revision'),
  },
  /**
   * The text check flagged the comment of an edit request for a puzzle or a
   * position-memory problem. Its own kind for the reason a chunk edit
   * request has one: what the moderator removes is the request, not the
   * problem. As for every flagged-text kind the row carries no id and names
   * nobody.
   */
  position_edit_request_text_flagged: {
    label: 'Problem edit request flagged by the text check',
    emailNoun: ['flagged problem edit request', 'flagged problem edit requests'],
    urgency: 'action',
    resolution: 'none',
    href: () => flaggedContentHref('position_edit_request'),
    listHref: flaggedContentHref('position_edit_request'),
  },
  /**
   * The text check flagged a published member article: its title, excerpt or
   * body. The row carries no article id; the articles are on their own tab
   * of the review queue, where one is taken down (status `removed`), not
   * deleted.
   */
  article_text_flagged: {
    label: 'Member article flagged by the text check',
    emailNoun: ['flagged member article', 'flagged member articles'],
    urgency: 'action',
    resolution: 'none',
    href: () => flaggedContentHref('article'),
    listHref: flaggedContentHref('article'),
  },
  /**
   * The periodic text check flagged a profile bio. Links to the bios in the
   * review queue; the row does not name the member.
   */
  bio_flagged: {
    label: 'Bio flagged by the text check',
    emailNoun: ['flagged bio', 'flagged bios'],
    urgency: 'action',
    resolution: 'none',
    href: () => flaggedContentHref('bio'),
    listHref: flaggedContentHref('bio'),
  },
  /**
   * The text check has spent half of the day's budget. Usually nothing to
   * do, so it waits for the daily email.
   */
  text_check_budget_half: {
    label: 'Text check used half of its daily budget',
    emailNoun: [
      'day on which the text check used half of its budget',
      'days on which the text check used half of its budget',
    ],
    urgency: 'info',
    resolution: 'none',
    href: () => '/admin/content-checks',
    listHref: '/admin/content-checks',
  },
  /**
   * The text check stopped for the day at its budget. In the hourly email,
   * unlike the half-way notice: comments stop reaching the app until the
   * next UTC day, and a budget spent early can be a flood from a few
   * accounts, which is worth a look the same day.
   */
  text_check_budget_exhausted: {
    label: 'Text check stopped: daily budget reached',
    emailNoun: [
      'day on which the text check stopped at its budget',
      'days on which the text check stopped at its budget',
    ],
    urgency: 'action',
    resolution: 'none',
    href: () => '/admin/content-checks',
    listHref: '/admin/content-checks',
    emailNote:
      'When the text check stops, posting works as usual; unchecked texts are checked from the next day (UTC).',
  },
  /**
   * A ban went through but the member's Stripe subscription could not be
   * cancelled, so it keeps charging someone who can no longer use the
   * service or reach the page that cancels it. The moderator who banned was
   * told on screen; this row is what remains if that message was missed.
   */
  ban_subscription_not_canceled: {
    label: 'Banned member still has a Stripe subscription',
    emailNoun: [
      'banned member whose Stripe subscription was not cancelled',
      'banned members whose Stripe subscriptions were not cancelled',
    ],
    urgency: 'action',
    resolution: 'none',
    href: ({ targetId }) => (targetId ? `/admin/users/${targetId}` : '/admin/users'),
    listHref: '/admin/notifications',
    emailNote:
      'Cancel the subscription of a banned member in the Stripe dashboard; unbanning does not restore it.',
  },
  /**
   * A member supported the site for the first time, monthly or one-time.
   * Good news with nothing to decide, so it waits for the daily email.
   *
   * Links to the member's admin page, not to `/admin/supporters`: that table
   * lists Stripe subscriptions, so a one-time supporter is not on it. For the
   * same reason the email links to the inbox.
   */
  new_supporter: {
    label: 'New supporter',
    emailNoun: ['new supporter', 'new supporters'],
    urgency: 'info',
    resolution: 'none',
    href: ({ targetId }) => (targetId ? `/admin/users/${targetId}` : '/admin/supporters'),
    listHref: '/admin/notifications',
  },
  /**
   * A member commented, or replied to a comment, under an announcement.
   * Nothing to decide (a comment that breaks the rules arrives as a report or
   * a flagged post), so it waits for the daily email. The row names neither
   * the comment nor its author; it links to the announcement comments in the
   * posts table, newest first.
   */
  announcement_comment: {
    label: 'New comment on an announcement',
    emailNoun: ['new comment on an announcement', 'new comments on announcements'],
    urgency: 'info',
    resolution: 'none',
    href: () => '/admin/topic_posts?topicType=announcement',
    listHref: '/admin/topic_posts?topicType=announcement',
  },
  /**
   * Someone sent the contact form. The message is not stored in the app: it
   * was already emailed in full, at once, to `CONTACT_TO_EMAIL`, and is
   * answered from that mailbox. Hence `info` although it may need an answer
   * (the hourly email would only repeat that one), and no page to link to
   * but the inbox.
   */
  contact_message: {
    label: 'Contact form message (sent to the contact mailbox)',
    emailNoun: ['contact form message', 'contact form messages'],
    urgency: 'info',
    resolution: 'none',
    href: () => '/admin/notifications',
    listHref: '/admin/notifications',
    emailNote:
      'Contact form messages were already emailed to the contact mailbox; reply from there.',
  },
} as const satisfies Record<string, AdminNotificationKindDefinition>;

export type AdminNotificationKind = keyof typeof ADMIN_NOTIFICATION_KINDS;

const DEFINITIONS: Record<string, AdminNotificationKindDefinition | undefined> =
  ADMIN_NOTIFICATION_KINDS;

/**
 * The definition for a stored `kind`, or a neutral one for a kind this
 * deployment does not know: `kind` is a varchar, so during a rollback the
 * table can hold rows written by a newer deployment, and the inbox must
 * still list them rather than fail to render.
 */
export function adminNotificationKind(kind: string): AdminNotificationKindDefinition {
  return (
    // Own keys only: `kind` comes from a database column, and `toString` is
    // not a kind.
    (Object.hasOwn(DEFINITIONS, kind) ? DEFINITIONS[kind] : undefined) ?? {
      label: kind,
      emailNoun: [`notification (${kind})`, `notifications (${kind})`],
      urgency: 'info',
      resolution: 'none',
      href: () => '/admin/notifications',
      listHref: '/admin/notifications',
    }
  );
}
