# Moderation Runbook (content reports, terms acceptance)

How members' reports and blocks reach the moderators, what each moderator
action does, what it cannot do, and what to check when something goes quiet.
The design
reasons live in TSDoc next to the code: `contentReports` in
`src/lib/db/schema/moderation.ts`, `termsAcceptances` in
`src/lib/db/schema/auth.ts`, and the modules under `src/lib/moderation/` and
`src/lib/legal/`.

## The admin inbox

Everything a moderator should hear about arrives in one place: the
notifications of the admin panel (`/admin/notifications`, the bell at the top
of the sidebar with the number of unread ones). A reported target, a block
between members, an avatar, post, bio, published game or game comment
flagged by an automated check, the text check's budget notices, a ban whose
Stripe cancellation failed, a member's first support, a member's comment or
reply under an announcement and a contact form message each put a row there.
Email about them is sent from that inbox and from nowhere else, except that a
contact form message is also emailed in full to `CONTACT_TO_EMAIL` the moment
it is sent; reply to it from there, as the app does not store it:

| Kind                                                                                                                              | In the inbox | Email                                          |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------- |
| Needs a decision (reports, flagged content, budget spent, Stripe failure)                                                         | At once      | The hourly email, when there is something new  |
| For information (blocks, half of the text check's budget spent, new supporters, comments on announcements, contact form messages) | At once      | One summary a day, when there is something new |

- **A notification says what kind of thing happened and links to the admin
  page for it. It holds no reported content, no reporter, no username, and
  not who blocked whom**; the emails carry counts and links to list pages
  only. Everything else is read behind the admin gate, so nothing
  objectionable or personal is copied into the inbox table or a mailbox.
- **Read state is shared by all admins.** Marking a notification read (its
  **Mark read** button, or **Mark all read**) marks it for everyone. Opening
  a notification marks it read, except one about a reported target, which
  stays unread until the target is resolved.
- **The bell counts what is new; the overview counts what is left.** The
  "Needs a decision" numbers on `/admin/moderation`
  (open reports, and flagged content of each kind the checks judge)
  are the work still outstanding, whether or not anyone has read the
  notification about it.
- Notifications read more than 90 days ago, and emails sent more than 90 days
  ago, are deleted by the hourly job.

The kinds, with their labels, links and which email they go to, are one list
in `src/lib/admin-notifications/kinds.ts`; its TSDoc says how to add one.

## How a report reaches a moderator

1. A signed-in member opens **Report** on a post or reply, a comment on a
   shared game, a profile, a chunk or a position. The link goes to
   `/{locale}/report?type=…&id=…`; signed-out visitors are sent to sign in
   first (or can use `/contact`). On a web score leaderboard, a signed-in
   member's ⋯ on another member's row opens a dialog whose Report goes to
   the same page (target type `user`). In the mobile app, a member reports another
   member from that member's profile (⋯ → Report, beside the name), a comment
   under an announcement or on a published game from that comment's own ⋯ →
   Report, and a published game from the ⋯ on its page. A
   comment reported in the app is stored like one reported on the web
   (target type `topic_post`), so it is resolved from `/admin/reports` the
   same way.
2. The report is stored in `content_reports` with a snapshot of the content
   as it was at that moment. For the reporter, a reported post, reply or
   game comment is folded away while the report is open. Nobody else's view
   changes, and the reported member is never told who reported them.
3. In the same database transaction, the target gets a notification in the
   admin inbox ("Content reported"), which links to the target's page in the
   report queue. There is one notification per target: more reports on a
   target that is still waiting add none, and the bell does not count them
   again. A target reported again after it was resolved gets a new one.
4. Within the hour, the cron `/api/cron/deliver-admin-notifications` emails
   `MODERATION_NOTIFY_EMAIL` (or `CONTACT_TO_EMAIL`) how many targets were
   newly reported, with a link to `/admin/reports`. A notification that was
   already read in the panel, or whose target was already resolved, is not
   emailed.
5. A target still unresolved 12 hours after its notification is mentioned
   once more, in the same hourly email, whether or not anyone marked the
   notification read. A report open for more than 24 hours raises the Sentry
   warning `content-reports-overdue` every hour until it is resolved.
6. The moderator opens `/admin/reports`, where reports are grouped one row
   per target (count, reasons, first report time), and resolves the target.
   Resolving it (any of the five actions below) marks its notification read.
   If a new report arrived on the target after the moderator's review, that
   report stays open and so does the notification.

## How a block reaches a moderator

A member blocking another member needs no decision from a moderator: the
block takes effect at once. The operator is still told, because a block says
something went wrong between two members, and because App Store review
expects that blocking also notifies the developer.

1. A new block writes a notification to the admin inbox ("Member blocked
   another member") in the same database transaction as the block, whether
   it was made in the app or on the web. It appears on the bell at once.
2. Once a day, in the run at 00:00 UTC (09:00 in Japan), the blocks not yet
   emailed are counted in one summary email; when there is nothing else in it,
   the subject is
   `[Blindfold Chess] Daily summary: N new blocks between members`. If that
   run fails, the runs at 01:00 and 02:00 UTC send it instead. A block made
   after the day's summary waits for the next day's. No summary is sent on a
   day without anything new. A block is emailed even when its notification
   was already read in the panel: the summary is how the operator is told.
3. As for reports, the notification and the email carry the number only,
   never who blocked whom. Both link to `/admin/activity-log?action=block`,
   where each block is listed with both members. Unblocks are under
   `?action=unblock`.
4. **A block that was lifted is still counted.** The notification is written
   when the block is made and is not taken back by an unblock: it holds no
   ids, so it cannot be matched to its block, and a block lifted an hour
   later is still something that happened between two members. The summary
   therefore says how many blocks were made since the last one, not how many
   stand. The blocks that stand are the rows of the table:
   `SELECT blocker_id, blocked_id, created_at FROM public.user_blocks ORDER BY created_at DESC LIMIT 20;`
   The Activity Log shows both the block and the unblock, but is written on a
   best-effort basis, so on a rare lost write a counted block is missing from
   it; the table is the authority for what stands.
5. What to do with it is a judgment: one block is usually nothing. A member
   blocked by several others in a short time is worth a look at their
   profile and recent content, even when nobody has filed a report.

## The 24-hour commitment

The terms of service promise that reports are reviewed within 24 hours. This
is **our own promise**, written into our terms — not a uniform requirement of
the App Store or Google Play. The inbox, the email and the Sentry warning only
make it possible to keep: the promise is kept only when a moderator actually opens
the queue and decides. If no one with the admin role will look at the queue
for more than a day, arrange cover before leaving.

## Resolving a report: the five actions

Every action closes only the open report IDs shown when the moderator reviewed
the target. If the report set or current content changed, reload and review
again before acting. Each action
appends a row to the moderation audit log (`moderation_actions`) —
`resolve_report` or `dismiss_report`, with the closed report ids in
`metadata.reportIds`. No action notifies the reported member or the
reporter; notifications could be used to identify the reporter.

| Button (`/admin/reports`)          | Applies to                                                  | What it does                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Remove content                     | post / reply, game comment, chunk, position, published game | A soft delete, which every read path already excludes. Game comments use their own moderator delete (reason required, logged as `delete_game_comment`). A published game is taken down as its author's own delete does, which removes its reported title and description with it (logged as `delete_game`, with the title, description and author in its metadata). |
| Reset profile                      | profile                                                     | Clears the public profile fields (see below). Logged as `reset_profile`.                                                                                                                                                                                                                                                                                            |
| Ban author (Ban user on a profile) | any target                                                  | The existing ban (`profiles.banned_at`). The member can no longer post or report, and their public profile pages return 404.                                                                                                                                                                                                                                        |
| Mark handled                       | any target                                                  | Closes the reports as actioned: the report was handled (for example, the problem was already fixed) without changing the content.                                                                                                                                                                                                                                   |
| Dismiss                            | any target                                                  | Records that the content does not break the rules. The same reporter cannot report the same unchanged content again.                                                                                                                                                                                                                                                |

Remove content and Reset profile also offer a checkbox to ban the author in
the same step.

There is no separate "hidden" state and reports never hide anything by
themselves, however many arrive: a threshold would let a group take down
someone else's post by reporting it together. A person decides every case.

## Profile reports: what the actions reach, and what stays exposed

- **Reset profile** empties the display name, bio, flair, external service
  account names and the avatar.
- **Ban** makes public profile content return 404. The block confirmation
  route remains available with only the username and user ID needed to block;
  it does not render the banned profile content.
- **The username cannot be changed.** It passed the username word filter at
  sign-up, there is no rename mechanism, and it is part of URLs and cache
  keys. A username that is itself the problem is handled by banning, which
  takes the profile off the site.

What remains after a ban:

- The banned member's **past posts still show their name and avatar.** Reset
  the profile to remove the avatar and display name; delete offending posts
  one by one.
- `profiles` is readable column by column with the public (anon) key, so the
  row itself stays readable through the API after a ban. After a reset its
  public fields are empty.

## Evidence and its limits

- The snapshot taken at report time keeps the text of the content and its
  text-like attachments (PGN, FEN, an embedded game, a video URL), so the
  moderator can see what was reported even after the author edits or
  deletes it.
- **Images are not preserved.** The snapshot records only the storage path.
  While a report is open the admin screen shows the image as it is now, so
  **look at the image before deleting the post.** If the author deleted the
  image (or the post) before you looked, the image cannot be checked any
  more. Images are not copied aside on purpose: keeping copies of possibly
  illegal images would need its own storage, retention period and deletion
  procedure.
- Snapshots preserve the complete text, including long PGN attachments. A
  profile snapshot includes its username and other public profile fields.
  Free text and reporter details can also contain personal information.
  Clearing account FKs at purge does **not** anonymize this evidence or the
  polymorphic target ID (see [account-erasure-runbook.md](account-erasure-runbook.md)).

### Evidence retention and erasure

At resolution, decide whether the evidence is still needed for moderation.
Review closed reports monthly, prioritizing those resolved more than 90 days
ago; this is a manual review schedule, not an automatic deletion guarantee.
For verified erasure requests, assess the evidence separately from the live
content and erase it earlier when it is no longer necessary. Record the reason
for retaining evidence if an unresolved investigation requires it, and review
that decision again at the next monthly review.

Use **Erase saved evidence** on the target's report detail page. It erases the
snapshots, attachment references and reporter free-text details shown there,
including resolved reports, and records `redact_report` in the audit log in
the same transaction. New reports arriving after the page was loaded are not
erased. Do not put the erased personal data into the required reason. This is
irreversible. Report IDs, target IDs, reasons, outcomes, original content
hashes and existing audit records remain; this is evidence minimization, not
anonymization or complete account erasure. The original hash remains so that
erasure does not permit duplicate reports of unchanged content. Review any
personal data in older audit metadata separately under the account-erasure
procedure. Live content and storage objects are not deleted by this button.

### Concurrent moderator operations and interrupted work

A durable `report_resolution_claims` row allows only one report operation per
target at a time, including evidence erasure. Other moderators receive a busy
response. The claim covers the remedy and report closure, including external
operations; these are not one database transaction. Partial failures are
reported explicitly and must be reconciled against live content and the audit
log before retrying.

A terminated server invocation can leave its claim behind. Confirm that the
invocation has stopped, inspect its audit entries and the actual content, then
use privileged database access to remove only the claim matching the inspected
`target_key` and `token`. Reload and review before retrying. Never clear a claim
only because it is old: that could allow a second operation while the first is
still running.

## Limits on reporting

- Only signed-up (confirmed), unbanned members can report, and never their
  own content.
- **20 new reports per member per 24 hours**, enforced under a per-reporter
  lock so concurrent submissions cannot exceed it. Separately, every report
  request — including invalid and duplicate ones — counts towards 60 per
  hour.
- One report per member per target **and content version**. A second report
  of the same content succeeds without adding a row. If the author changes
  the content (an edited post, a rewritten profile), the member can report it
  again, which spends their daily allowance.

## Members who keep filing false reports

The report detail in `/admin/reports` shows the reporter's past outcomes
(how many of their reports were actioned and how many dismissed). A member
whose reports are mostly dismissed is a candidate for a ban, using the
existing ban in `/admin/users`; a banned member cannot report. To list them
across the whole table (service role, Supabase SQL editor):

```sql
SELECT reporter_id,
       count(*) FILTER (WHERE status = 'dismissed') AS dismissed,
       count(*) FILTER (WHERE status = 'actioned')  AS actioned,
       count(*) FILTER (WHERE status = 'open')      AS open
FROM public.content_reports
WHERE reporter_id IS NOT NULL
GROUP BY reporter_id
ORDER BY dismissed DESC
LIMIT 20;
```

## When the email does not arrive

The hourly email is sent only when a notification that needs a decision is
new and unread, or one is still unresolved after 12 hours; the daily summary
only when there is a new block or other information. A quiet mailbox can be
correct. To tell the difference:

1. Count what should have been sent. For the hourly email:
   `SELECT kind, count(*), min(created_at) FROM public.admin_notifications WHERE urgency = 'action' AND emailed_at IS NULL AND read_at IS NULL GROUP BY kind;`
   Rows older than an hour mean it is not going out. For the daily summary:
   `SELECT kind, count(*), min(created_at) FROM public.admin_notifications WHERE urgency = 'info' AND emailed_at IS NULL GROUP BY kind;`
   Rows older than a day mean it is not going out.
2. Check that the notification itself exists. A report, a block and a flagged
   verdict are each written in one transaction with their notification, so an
   open report without one points at a bug, not at delivery:
   `SELECT r.target_type, r.target_id FROM public.content_reports r WHERE r.status = 'open' AND NOT EXISTS (SELECT 1 FROM public.admin_notifications n WHERE n.kind = 'content_report' AND n.target_type = r.target_type AND n.target_id = r.target_id AND n.resolved_at IS NULL);`
3. Sentry: `admin-notifications-notify-unconfigured` means a recipient
   (`MODERATION_NOTIFY_EMAIL` / `CONTACT_TO_EMAIL`), `CONTACT_FROM_EMAIL` or
   `RESEND_API_KEY` is missing in the Production environment; it is raised on
   every hourly run, nothing is marked as emailed, and everything waiting is
   sent once the settings exist. `Admin notification delivery failed` means a
   send (or a query) threw; the next hourly run sends the stored email again
   with the same Resend idempotency key, including when delivery succeeded
   but the database completion update failed.
   `content-reports-overdue` means a report has waited over 24 hours; it is
   raised from the reports themselves, whatever was emailed or read.
4. Vercel → Settings → Cron Jobs: `/api/cron/deliver-admin-notifications` is
   registered with `0 * * * *` (UTC). Settings → Environment Variables:
   `CRON_SECRET` exists in Production; without it every cron call fails
   (see `README.md`, Cron Jobs).
5. Resend dashboard: the sending domain of `CONTACT_FROM_EMAIL` is verified
   and the email was not bounced or marked as spam.

### Deliveries and uncertain outcomes

`admin_notification_deliveries` stores each email, exactly as it is handed to
Resend, before it is sent, with the ids of the notifications it counts
(`notification_ids`) and reminds about (`reminder_ids`). `digest` is `action`
for the hourly email and `info` for the daily summary; at most one delivery
of each is pending (`sent_at IS NULL`) at a time. Concurrent runs reuse the
pending delivery; notifications written meanwhile wait for the next one.
Completion stamps the notifications (`emailed_at`, `reminded_at`) and the
delivery (`sent_at`) in one transaction. Normal scheduling produces at most
24 hourly emails and one summary per day; manual calls of the cron are not a
separate quota.

Resend retains idempotency keys for 24 hours. At 23 hours from its creation,
a pending delivery stops being sent automatically and every run raises
`admin-notifications-delivery-needs-review` (the event names the digest and
the delivery id). While it is pending, no new email of that digest is
written. Check the Resend delivery record using the key
`admin-notifications/<delivery id>`:

- **Confirmed delivered:** in one privileged transaction, set `emailed_at`
  on the notifications in `notification_ids` and `reminded_at` on those in
  `reminder_ids` (where still null), and `sent_at` on the delivery.
- **Confirmed never accepted by Resend:** delete that pending delivery. The
  next run writes a new one, which counts the same notifications again,
  since none of them was stamped.
- **Still uncertain:** do not resend with a fresh key. Read
  `/admin/notifications` and the report queue by hand until the provider's
  outcome is known.

The overdue-report warning continues independently in every case. Sent
deliveries are deleted automatically after 90 days; a pending one is never
deleted for being old.

## Revising the terms of service

1. Edit the clauses in all four languages (`src/messages/{en,ja,es,pt-BR}.json`,
   the `terms.*` keys shown by `src/app/[locale]/(public)/terms/page.tsx`).
2. If the meaning changed (a new obligation, prohibition or remedy — not a
   typo or rewording), raise `CURRENT_TERMS_VERSION` in
   `src/lib/legal/terms.ts` to the revision date. It is also the page's
   "last updated" date.
3. Raising the version leaves every member without an acceptance of it, and
   every server path that publishes text or images refuses them until they
   have one. No screen asks a registered member to accept today (registration
   is where members accept), so the same change must also do one of these:
   - add a screen that asks members to accept the new version (the web had
     `TermsConsentPrompt` until every member had an acceptance; the app can
     use `POST /api/mobile/v1/terms-acceptance`), or
   - record a `deemed` acceptance of the new version for every member in a
     migration, as `record_deemed_terms_acceptances` did. Announce the
     revision and the date it takes effect (an announcement in the app and on
     the web) before that deploy: the members did not read the new text, and
     it binds them because they were told of it in advance.
     While a member has no acceptance, deleting, reporting, blocking, making a
     Kata private, rearranging a Kata's lines without creating or renaming a
     chapter, and account operations keep working, so a member can still
     withdraw what they published. The list of gated and exempt paths is on
     `requireCurrentTermsAcceptance` in `src/lib/legal/terms-acceptance.ts`.

Acceptances are recorded per version in `terms_acceptances`, which is the
trail of who accepted what and when, and how (`method`):

- `explicit` — the member ticked the agreement: the web's registration form
  (required there) and the app's registration form from the version that
  shows the switch.
- `deemed` — nobody asked. The terms say that using the service is
  agreement to them, and the web and the app's About screen link to them.
  Every member registered before acceptances began to be recorded got one
  for version 2026-12-07 (decided 2026-12-12), and a member registering from
  an app build without the switch gets one at registration.

Asked who explicitly agreed, answer with the `explicit` rows only. Guest
shared-game publication and edits require an explicit checkbox for the
displayed version and record that version and acceptance time on the private
`game_tokens` row in the publishing transaction. Claiming a guest game
requires the signed-in member's current acceptance. Edit-request approval also
requires the owner's current acceptance; rejection and withdrawal do not.

## The blocked-word list

Conversation text — posts, replies and game comments, when created and when
edited — is checked against a short list of words in
`src/lib/content/objectionable-text.ts`, and a match is refused before
anything is saved. To add a word, add it to the list there with a test case;
the TSDoc in that file says how words are chosen. Keep it to words that are
never legitimate in a chess conversation in any language members write in,
and prefer exact words to prefixes, which also catch ordinary longer words
(the TSDoc names the words taken out for these reasons). The username filter (`isLameName`) is deliberately not reused, because it blocks
words like "resign" and "cheat". Profile bios are checked against the same
list when they are saved (the profile editor and onboarding). Titles and descriptions of chunks and positions are not filtered by it: a
chunk, a puzzle and a position-memory problem are judged by the text check
after they are written.

## Not covered (yet)

- **Repertoires cannot be reported**, because there is no moderator delete
  for them. Report the owner's profile instead, or use `/contact`.
- **The web has no Report link on a published game.** The report page
  accepts the target type `game`, and the app reports games through it, but
  no web screen links to it yet: on the web, report the game's author or use
  `/contact`.

## What the mobile app shows of other members

The app shows other members in thirteen places only: the leaderboards (each
challenge board, its top three in the sheet of that challenge's setup screen
under the board's own rules, and the Exp ranking of the experience members earned), the lists of the puzzles and the position-memory problems members submitted, the author line on the page of a puzzle or a
position-memory problem with the comments under it, the comments under an
announcement, the posts under a square or an opening with the replies to them, the player's
notifications, the published games with their comments, a member's
profile, which each of the other twelve opens when its member is tapped (the
chunk picker only through the chunk's page), the
chunks with their comments and the edit requests for the viewer's own chunk,
the pattern suggestions for the viewer's own problem,
the chunk picker of the puzzle and position-memory forms, a member's article, opened from the profile's list of them or from a link to
it (the app's own list of articles has the operator's only), and the home
screen's timeline of what members posted, shared and achieved. The
leaderboards, the author line and the notifications show the same three
kinds of content from the table below (a notification adds only what the
member did: followed, liked, replied, commented, posted, suggested an edit or patterns, and for a chunk or a problem its title); the comments show one
more, the text of the comment itself; a post under a square or an opening
shows its text the same way, and under an opening the two ratings its
author gave (how much they like the opening and how well they know it, each
a number from 1 to 5, so no text of theirs); the published games show the title
and description their author wrote beside the moves that were played, and
the text of the comments on them; the profile adds the bio, the flair, the
country and the highest rank reached, and lists the games the member
published, with the same titles and descriptions as the list of published
games, under the same rules: only a game whose current title and description
passed the text check, so the profile adds no kind of content by listing
them. The list of what the player liked, opened from My Page, shows published
games once more, under the rules of a game's page, and problems only when the app shows them the problem's page, and the posts the player liked, under
the rules of a topic's list of posts, so it adds no kind of content either. A
profile leads to the member's own posts under squares and openings, under
those rules too. A member's
article shows its title, excerpt and body, and its author as the leaderboards
do: only an article whose current text passed the text check, by an author
the app can name, not blocked either way and not under the viewer's open
report. Its images and embeds are not sent (an image has no check; the app
shows a notice in its place) and its links arrive as their text alone, so an
address a member wrote cannot be tapped. The author alone gets their own
published article before the check, marked "In review". A chunk shows its
title and description, the position its author set up with the arrows and
circles on it (squares and one of four colours, so no text of theirs), and
the problems and published games linked to it, each under the
rules of its own list (repertoires are not sent): only a chunk whose current
title and description passed the text check, by an author the app can name,
not blocked either way and not under the viewer's open report, the author
alone getting their own before the check, marked "In review". The comments
under a chunk are sent as an announcement's are. The chunk picker of the
puzzle and position-memory forms, where a member chooses the chunks their problem is linked to,
shows each chunk's title, position, status and author's name, for the same
chunks as the chunk list and so under the same conditions; it adds no kind of
content. An edit request shows the
title, the description and the reason its sender proposed, once the three
passed the text check, to the chunk's author only; its sender sees their
own, and nobody else is sent any. A pattern suggestion for a problem (an
edit request that proposes themes and chunks to add) shows the reason its
sender wrote, once it passed the text check, to the problem's author only;
its sender sees their own, and nobody else is sent any. The themes it
proposes are the operator's terms, and the chunks are shown by title, for the
same chunks as the chunk list and so under the same conditions; one that may
not be shown is only counted. The profile also has a button with which the viewer follows or
unfollows the member. It shows only the viewer's own choice: the profile
does not say whom the member follows or who follows them, so the button adds
no kind of content either. The timeline adds none: a post, a published game, a
chunk or an article is on it as on that kind's own list, under the same
conditions, and a problem as its page is: one whose text passed the check,
one an operator featured, or the viewer's own.
What it adds to those lists is nothing a member wrote: the position a game
ended in, the operator's position of an opening, and how many comments a chunk
and a problem have (those whose text passed the check). The comments under a
problem the app shows are sent as an announcement's are. A puzzle shows its
title, its description, the position and the solution with the notes its
author wrote on the moves, and a position-memory problem its title, its
description and the position: only one whose current title, description and
notes passed the text check, by an author the app can name, not blocked
either way and not under the viewer's open report; the author alone gets
their own before the check, marked "In review" in the list. The edit
history opened from such a page belongs to it and is not a place of its own:
it shows when the problem was edited and what each edit changed, the
position, the moves, and the titles, descriptions and notes the problem used
to have (see "Who sees a problem's edit history in the app"), and names
nobody. A
leaderboard rank update and an arrival ("joined") show the three kinds of the
leaderboards alone, beside the board and the rank or nothing more. Everything
else the app shows is the member's own or curated by the operator (a featured problem, title and description
included, is in the app because an operator featured it, whatever the check
says).
Each kind of content it shows has a check when it is written and an action
for after a report; a kind with no check is not shown in the app at all,
because the app stores accept other users' content in an app only where it
is filtered, and reports alone do not count as filtering.

| Kind                                                             | Check when written                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | After a report                                                |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Username                                                         | The username rule (ASCII only) and `isLameName`, at registration; it cannot be changed afterwards                                                                                                                                                                                                                                                                                                                                                                                                                    | Ban                                                           |
| Display name                                                     | `checkDisplayName` (length, `isLameName`, look-alike characters) wherever it is saved. The word list is mostly English, so names in other languages that slip through are handled by reports                                                                                                                                                                                                                                                                                                                         | Reset profile                                                 |
| Avatar                                                           | `checkAvatarImage` at upload, on the web and in the app (Amazon Rekognition). It stops explicit content, explicit and non-explicit nudity, sexual activity, sex toys, obstructed intimate parts, graphic violence, visually disturbing content, hate symbols and rude gestures. The app shows only an avatar that passed (see "The avatar image check")                                                                                                                                                              | Reset profile                                                 |
| Announcement or problem comment text                             | `containsObjectionableText` (the blocked-word list) when it is created and when it is edited. Before the app may show it, `checkText` (Amazon Bedrock Guardrails) must have passed its current text; the cron `/api/cron/check-post-texts` judges every ten minutes (see "The text check")                                                                                                                                                                                                                           | Remove content                                                |
| Published game title and description                             | `containsObjectionableText` (the blocked-word list) when the game is published and when its title or description is edited. Before the app may show the game to another member, `checkText` (Amazon Bedrock Guardrails) must have passed the current title and description, judged together as one text, right after the write is answered, or else in the same cron after the posts (see "The text check")                                                                                                          | Remove content (takes the game down)                          |
| Game comment text                                                | `containsObjectionableText` (the blocked-word list) when it is created and when it is edited. Before the app may show it to another member, `checkText` (Amazon Bedrock Guardrails) must have passed its current text, judged right after the write is answered, or else in the same cron after the published games (see "The text check")                                                                                                                                                                           | Remove content                                                |
| Bio                                                              | `containsObjectionableText` when it is saved. `checkText` (Amazon Bedrock Guardrails) then judges the stored text, after the posts, in the same cron (see "The text check"); the app's profile shows only a bio whose current text passed                                                                                                                                                                                                                                                                            | Reset profile                                                 |
| Flair                                                            | One emoji of the picker's set less the excluded ones (`isAllowedFlair`, `src/lib/users/flair.ts`), when it is saved. A flair saved before that rule is tested again before the app shows it                                                                                                                                                                                                                                                                                                                          | Reset profile                                                 |
| External account names                                           | None                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Not shown in the app                                          |
| Chunk title and description                                      | None when it is written. `checkText` (Amazon Bedrock Guardrails) judges the title and description together as one text, right after the chunk is created or edited (an accepted edit request included) is answered, or else in the same cron after the game comments (see "The text check"). The app shows another member's chunk only once its current text passed (`src/lib/mobile-api/chunks.ts`)                                                                                                                 | Remove content                                                |
| Problem title and description, and the notes on a puzzle's moves | None when it is written. `checkText` (Amazon Bedrock Guardrails) judges them together as one text, right after the problem is submitted or edited is answered, or else in the same cron after the chunk edit requests (see "The text check"). The app shows another member's problem only once its current text passed (`src/lib/mobile-api/offered-problem.ts`), or an operator featured it                                                                                                                         | Remove content                                                |
| Past titles, descriptions and notes, in a problem's edit history | None when the edit is saved. `checkText` judges what the edit replaced and what it wrote together as one text, per edit, right after the edit is answered, or else in the same cron after the problems (see "The text check"). The app shows another member's words from an edit only once that edit passed (`GET /api/mobile/v1/puzzles/[id]/history` and `.../position-memory/[id]/history`). Positions and moves are always shown: they are no text of the member's                                               | Remove content (takes the problem and its history down)       |
| Chunks in the picker of the puzzle and position-memory forms     | No new field: the title, the board, the status and the author's name of a chunk, as the chunk list shows them; the description is in the answer but not drawn. The picker reads that list, and the chunks a draft already holds come from `GET /api/mobile/v1/position-tags`, which sends only those the list would show the same viewer (`src/lib/mobile-api/position-tags.ts`); one that may not be shown is left out                                                                                              | As a chunk: Remove content                                    |
| Chunk edit request text                                          | None when it is written. `checkText` judges the proposed title, the proposed description and the comment together as one text, right after the request is submitted is answered, or else in the same cron after the chunks (see "The text check"). The app shows a request to the chunk's author only once its text passed (`src/lib/mobile-api/chunk-edit-requests.ts`)                                                                                                                                             | Remove content (takes the request off every list)             |
| Problem edit request reason (pattern suggestions)                | None when it is written. `checkText` judges the reason right after the request is submitted is answered, or else in the same cron after the edits in a problem's history (see "The text check"). A request without a reason has no text and is not judged. The app shows a request to the problem's author only once its reason passed, or when it has none (`src/lib/mobile-api/position-edit-requests.ts`); the chunks it proposes are sent as the chunk picker's are                                              | Remove content (takes the request off every list)             |
| Member article title, excerpt and body                           | None when it is written. `checkLongText` judges the three together, a long body in several calls, right after the article is published, or saved while published, is answered, or else in the same cron after the edit requests, 5 articles a run (see "The text check"). The app shows another member's article only once its current text passed (`src/lib/mobile-api/member-articles.ts`), without its images, embeds and link destinations, which have no check. Articles written by the operator are not judged | Remove content (takes the article down)                       |
| Topic post text, under a square or an opening, and its replies   | The same as an announcement comment's, since all are `topic_posts`: `containsObjectionableText` when it is created and when it is edited, and `checkText` on its current text in the cron. The app sends a post or a reply only under the conditions of an announcement's comments (see "Who sees the posts under squares and openings in the app"). A comment under a problem or a chunk is the same kind of row, under the same rules                                                                              | Remove content                                                |
| Topic post attachments: a position and a game's moves            | The server sends only what it validated itself: a FEN it parsed as a legal position, and a game's starting position and main line, which it replayed (`src/lib/mobile-api/post-attachments.ts`). No text of the member's is in either. Everything else of an attachment is not sent                                                                                                                                                                                                                                  | Remove content (takes the post down, its attachments with it) |

- **Where members report and block:** beside the name on a member's profile,
  ⋯ opens Report (`POST /api/mobile/v1/reports`, target type `user`) and
  Block (`/api/mobile/v1/blocks`). On a comment under an announcement or on a
  published game, ⋯ opens the same sheet: Report names the comment (target
  type `topic_post` or `game_comment`), Block names its author. A post under
  a square or an opening, in every list of posts and on its own page,
  and each reply to it, has the same ⋯: Report names the post or the reply
  (target type `topic_post`), Block its author. So does the ⋯
  on the author line of a published game's page, where Report names the game
  (target type `game`), and the ⋯ on the author line of a member's article,
  where Report names the article (target type `article`), and the ⋯ on the
  author line of a chunk's page, where Report names the chunk (target type
  `chunk`), and the ⋯ on the author line of a puzzle's or a position-memory
  problem's page, where Report names the problem (target type `position`); a
  comment under a chunk or a problem has the ⋯ of an
  announcement's. A problem's edit history has no ⋯ of its own: no report
  names a single edit, and the history opens only from the problem's page,
  whose ⋯ reports the problem or blocks its author; either takes the history
  away together with the problem (of a featured one, which stays open, the
  past words). On an
  edit request, the ⋯ beside its sender reports the request (target type
  `chunk_edit_request`), and the chunk's author stops being sent that request
  while the report is open. App versions from before that target type report
  the sender (`user`), which hides all of the sender's requests from the
  author. The web's list of a chunk's suggestions has the same ⋯ for every
  visitor. On a pattern suggestion for a problem, the ⋯ beside its sender
  reports the request (target type `position_edit_request`), and the
  problem's author stops being sent it while the report is open; the web's
  list of a problem's suggestions has the same ⋯ for every visitor. No row of
  the home screen's timeline has a ⋯, a post under a square or an opening
  included: each is reported and blocked from the page of what it shows, or
  from the profile its member's name opens. A leaderboard row, a row of the lists of problems, a row
  of a list of published games and a notification have no ⋯: they show the
  member (a game's or a problem's row, its title and description too), and tapping the name
  opens the profile, or the row the page of the game or the problem. The blocked members are
  listed under My Page, where a block is lifted. The leaderboard screen also
  links to the contact page.
- **What a block does:** the two members drop out of each other's leaderboard
  rows, comments, profiles and notifications in the app, whichever of them
  blocked (a notification from before the block is hidden too, and comes
  back if the block is lifted). Ranks and counts do not change,
  since the boards are the same for everyone. The web's score leaderboards
  drop the same rows for a signed-in member, who can also block from a
  row's ⋯ there (Undo in the same dialog); signed-out visitors and search
  engines still see every row. The operator is told as well: the block appears in the admin
  inbox at once and in the next daily summary email (see "How a block
  reaches a moderator"), whether it was made in the app or on the web.
- **Who sees the leaderboards in the app:** only registered members who are
  not suspended (`GET /api/mobile/v1/leaderboard/entries` for a challenge
  board, `GET /api/mobile/v1/leaderboard/exp` for the Exp ranking). A
  signed-out player can neither report nor block, so the leaderboards are
  closed to them. An Exp ranking row shows the member's three kinds of
  content above beside their rank, Exp and level, both numbers the server
  computes; like a challenge board it lists the top 50 the web lists, keeps
  a private member's row anonymous, and leaves out the members either side
  has blocked.
- **Who sees the home timeline in the app:** the same members
  (`GET /api/mobile/v1/feed`; its rules are in
  `src/lib/mobile-api/feed.ts`). An item is sent only when the member it is
  about can be named (an account with a public profile and a username, not
  suspended), the viewer and that member are not in a block relationship,
  whichever of them blocked, and what it shows passes the conditions of its
  own list: for a post, a game, a chunk, an article and a problem, that its current text
  passed the text check and the viewer has no open report on it (a featured
  problem needs no check). Remove content, Take down and Ban therefore take the
  item off the timeline at once, and removing a challenge result takes off the
  rank update it earned. The viewer's own items are there as on each list:
  their post, chunk and article at once, marked "In review", their published
  game once the check has passed it. A member who turns off appearing on the
  leaderboards keeps the rank updates already posted, as on the web. A problem,
  a rank update and an arrival can be liked from the timeline
  (`POST` / `DELETE /api/mobile/v1/feed/[id]/like`), and only while it would
  show them.
- **Who sees the problems members submitted in the app:** the same members
  (`GET /api/mobile/v1/puzzles/browse` and `.../position-memory/browse`,
  newest first, most liked or latest commented on). Another member's problem
  is sent only when its current title,
  description and notes passed the text check, its author can be named, the
  two are not in a block relationship, and the viewer has no open report on
  it; a featured one needs no check and no name, but leaves the list for a
  viewer who blocked its author or reported it. The problem's page, its
  comments and its like follow the same rule, so a problem that is flagged,
  removed or edited leaves all of them at once. A signed-out player gets the
  daily puzzle and the featured problems only.
- **Who sees a problem's edit history in the app:** whoever the app shows the
  problem's page (`GET /api/mobile/v1/puzzles/[id]/history`,
  `.../position-memory/[id]/history`), so a signed-out player gets that of a
  featured problem only, and a report, a block or a flag on another member's
  problem takes the history away with the problem. (A featured problem stays
  open in each case, and its history with it, but without the past words;
  Remove content takes both away.) What an edit changed in the
  position and the moves is always there. A past title, description or note is
  sent to registered members, and only when the edit it belongs to passed the
  text check and the problem meets the conditions of another member's problem
  above, featured or not; otherwise the app says that the text changed without
  showing it. The author always sees their own words. No name is sent with the
  history. The web's history page is unchanged: it shows every edit in full to
  everyone, whatever the check says.
- **Who sees a problem's author in the app:** the same members
  (`GET /api/mobile/v1/puzzles/[id]/author`, `.../position-memory/[id]/author`).
  A featured problem's page itself is open to everyone; a signed-out player, or one
  without a username, sees it with no author. The author is not named either
  when their profile is private, when they are suspended (so a ban takes a
  bad username off these pages at once, as off the leaderboards), or when the
  viewer and the author are in a block relationship, whichever of them
  blocked. A featured problem stays open in each case: unfeature it
  if the problem itself is what was reported.
- **Who sees an announcement's comments in the app:** the same members
  (`GET /api/mobile/v1/announcements/[slug]/comments`); the announcement
  itself stays open to everyone. A comment is sent only when its current
  text passed the text check, its author can be named (an account with a
  public profile and a username, not suspended), the viewer and the author
  are not in a block relationship, and the viewer has no open report on it.
  A reply is sent only when its parent is. The text is drawn as plain text,
  with no Markdown and no links, so an address a member wrote cannot be
  tapped. Another member's comment is not in the app until the check has
  passed it, which takes up to ten minutes after it is written or edited;
  the member's own comments are sent back to them whatever their verdict,
  since their text is their own.
- **Who writes comments in the app:** the same members
  (`POST /api/mobile/v1/announcements/[slug]/comments`), a comment or a reply,
  text only (no attachment). It runs the web's own create path
  (`insertPost` / `insertReply` in `topics/_lib/insert-topic-post.ts`), so
  the terms, blocks, reply permissions, length, the blocked-word list, the
  rate limits and the notifications are the web's. A comment written in the
  app is a `topic_post` like any other: Remove content, Ban and the text
  check treat it the same way. The member edits and deletes their own
  comment in the app too (`PATCH` / `DELETE .../comments/[commentId]`), and
  likes any comment they are shown (`POST` / `DELETE` on
  `.../comments/[commentId]/like`), each through the code the web's own
  actions run (`src/lib/topic-posts/topic-post-writes.ts`): an edit goes
  through the blocked-word list again and, since the verdict is bound to the
  text, is unchecked until the next run of the cron; a comment that is not
  the member's own, or not one of this announcement, answers as not found.
- **Who sees and writes comments under a problem in the app:** the same
  members, under the same rules (`/api/mobile/v1/puzzles/[id]/comments`,
  `.../position-memory/[id]/comments` and the routes under them), and only
  where the app shows the problem: a featured one, one whose text passed
  the check, or the member's own. A
  puzzle's comment that its author marked as containing the solution is drawn
  covered until it is tapped, attachments included; the author sets the mark
  in the app too. The mark is no moderation: a solution posted without it is
  not a reason to remove a comment by itself.
- **Who sees and writes chunks in the app:** only a signed-in member with a
  username (`/api/mobile/v1/chunks` and the routes under it; a signed-out
  player gets the sign-up offer and no chunk). The lists, a chunk's page,
  its likes and the comments under it follow the rules above. A member
  creates, edits, publishes and deletes their own chunk, and sends,
  withdraws, accepts and rejects edit requests, through the cores the web's
  Server Actions call (`src/lib/db/user-chunk-mutations.ts`,
  `src/lib/chunk-edit-requests/mutations.ts`), so the terms acceptance, the
  rate limits, the text check and the rules (a published chunk is locked, a
  blocked member cannot propose) are the web's. An edit that does not
  touch the arrows and circles leaves the stored ones as they are.
  Notifications about chunks are a group of their own (`chunk` in
  `?kinds=`), so a version of the app from before these screens is not sent
  them.
- **Who suggests patterns for a problem in the app:** signed-in members with
  a username (`/api/mobile/v1/puzzles/[id]/edit-requests`,
  `/api/mobile/v1/position-memory/[id]/edit-requests` and the routes under
  them). A member sends a suggestion for another member's problem and
  withdraws it, and the problem's author accepts or rejects it, through the
  core the web's Server Actions call
  (`src/lib/position-edit-requests/mutations.ts`), so the terms acceptance,
  the rate limits and the rules (one pending suggestion per member and
  problem, a blocked member cannot propose) are the web's. The author is
  sent only the pending suggestions of members the app may show, never one
  the author reported. Notifications about them are a group of their own
  (`problemEditRequest` in `?kinds=`), so a version of the app from before
  these screens is not sent them.
- **Who writes articles in the app:** the members the web lets write them
  (`MEMBER_ARTICLES_ALLOWED_USER_IDS`), from "My articles" on My Page
  (`/api/mobile/v1/my-articles` and the routes under it). The app sends a
  title and a body of headings, paragraphs, lists, quotes, code and rules,
  with bold, italic, strike, code and links; the server turns it into the
  editor's document (`src/lib/mobile-api/article-draft-blocks.ts`) and hands
  it to the code the web's own actions run (the `...ForUser` functions of
  `src/lib/articles/member-article-mutations.ts`), so the allow-list, the
  terms, the ban, the limits on the title and the body, the rate limits and
  the text check after a publish or a save while published are the web's.
  An article written in the app is a member article like any other: the
  text check, Take down and Remove content treat it the same way, and what
  other members' apps show of it is the rule above (a link in it is shown
  as its text). The app cannot add an image or an embed, and offers no
  editing of the body of an article that has one, so that a save from the
  app never drops it; the member can still publish, unpublish and delete
  such an article there.
- **What the app is sent of a comment's attachments:** only what the server
  validated itself (`src/lib/mobile-api/post-attachments.ts`): an attached
  position, as a FEN it parsed as a legal position, and of an attached game
  the position it starts from and the moves of its main line, which it
  replayed. Never a caption, a PGN's headers (player and event names) or
  its comments, which are text no check has read, nor an image, a video or
  an embed. For those the app is told only that the comment has an
  attachment it cannot show. The app posts no attachment.
- **The comment routes are built for any topic**
  (`src/lib/mobile-api/topic-comment-routes.ts`): the comments under an
  announcement, a chunk and a problem, and the replies under a post of a
  square or an opening, are their users, and the conditions above are theirs, not the announcement's. A
  topic gets its routes only once its row is in the table above and the app
  has a screen for it.
- **Who sees the posts under squares and openings in the app:** the same
  members. The lists are `GET /api/mobile/v1/topics/posts` (the newest of
  both kinds), `.../topics/squares/[square]/posts` and
  `.../topics/openings/[slug]/posts` (one topic's, newest, most liked or most
  replied first), `.../members/[username]/posts` (one member's) and
  `.../topics/posts/liked` (those the viewer liked); a post's own page is
  `.../topics/[kind]/[key]/posts/[postId]` and its replies are that path's
  `/comments`, the comment routes above. All of them answer 401 to a
  signed-out player and send a post or a reply only under the conditions of
  an announcement's comments: its current text passed the text check, its
  author can be named, neither blocked the other, and the viewer has no open
  report on it; the viewer's own come back whatever their verdict, shown "In
  review". What is public stays public: the board the squares are chosen
  from is drawn by the app, and the openings with their names, ECO codes and
  moves (`GET /api/mobile/v1/topics/openings`) are the operator's data, with
  nothing a member wrote in them. Attachments are sent as for a comment.
  Posts under other kinds of topic (chunks, articles, games) are in none of
  these lists.
- **Who writes posts in the app:** the same members, text only
  (`POST .../topics/[kind]/[key]/posts`), with who may reply (everyone, the
  author's followers, nobody) and, under an opening, the two ratings. It
  runs the web's own create path, so the terms, the blocked-word list, the
  length, the rate limits, the limit on posts per opening and the
  notifications are the web's. The member edits the text of their own post
  and deletes it (`PATCH` / `DELETE .../posts/[postId]`), likes any post
  they are shown (`.../posts/[postId]/like`) and replies where the post's
  author lets them, each through the code the web's own actions run. A post
  or a reply written in the app is a `topic_post` like any other: Remove
  content, Ban and the text check treat it the same way.
- **Who sees the published games in the app:** the same members (the
  app's published-games endpoints under `/api/mobile/v1/games`). Another
  member's game is sent only when all four hold: its current title and
  description passed the text check (`gameTextPassedSql`), its author can be
  named (an account with a public profile and a username, not suspended),
  the viewer and the author are not in a block relationship, whichever of
  them blocked, and the viewer has no open report on the game. A game
  published without an account is never sent: nobody could block its
  author, and showing it anonymously would leave the viewer no way to stop
  seeing that author. A new or edited game waits for the check, up to ten
  minutes (the next run of the cron), longer on a day the check's budget is
  spent. The author's own games are sent at once, before the check, marked
  as not checked yet, so that a game the member has just published does not
  seem to vanish: the member's own game is in the shared list once the check
  has passed it, and before that only in "Your published games", on the
  member's own profile and on its own page. On another member's game, the ⋯ on
  its page (not on its row in a list) opens Report (target type `game`,
  which names the title and description) and Block (its author). Each game
  in a list carries its number of comments: those that passed the text
  check and are not deleted, the same number for every member, so it can
  count comments a member does not see (those of someone they blocked).
- **Who sees the comments on a published game in the app:** the same members
  (`GET /api/mobile/v1/games/shared/[id]/comments`), and only on a game the
  app shows them (otherwise the answer is "not found", as for the game). A
  comment is sent only when all of these hold: its current text passed the
  text check, its author can be named (an account with a public profile and
  a username, not suspended; a comment whose author deleted their account
  is never sent), the viewer and the author are not in a block
  relationship, whichever of them blocked, the viewer has no open report on
  it, and, for a reply, its parent is sent too. A deleted comment is not
  shown as "deleted" the way the web shows it: it and every reply under it
  are left out. The member's own comments are sent at once, before the
  check, marked as not checked yet, and others see them once the check has
  passed them. The check runs right after a comment is written or edited,
  so this normally takes seconds; only when that fails (an error, a
  timeout, the day's budget spent) does the comment wait for the cron, up
  to ten minutes, longer on a day the budget is spent. At most the 500
  oldest comments of a game are read, so past that the newest are not
  shown. A comment can be liked from the app only when this same list sends
  it. On another member's comment, ⋯ opens Report (target type
  `game_comment`) and Block (its author). The text is drawn as plain text,
  with no links; only a line of moves that is legal in the game (`8. Bd3`)
  can be tapped, which plays it on a board inside the app.
- **Who sees a member's profile in the app:** the same members
  (`GET /api/mobile/v1/members/[username]`). It answers 404, as for a
  username that does not exist, when the profile is private, the account is
  deleted or suspended, or the viewer and the member are in a block
  relationship, whichever of them blocked. The avatar is sent only once it
  passed, the bio only once its current text passed the text check (a bio
  waits up to the next run of the cron after each edit, and a bio the daily
  budget has not reached yet is left out), the flair only when it is in the
  allow-list. The member's own profile is sent as stored. The bio is drawn
  as plain text, with no links.
- **Which notifications reach the app:** the same members are sent them,
  for a screen with two tabs that asks for each on its own: the operators'
  announcements (`GET /api/mobile/v1/notifications?kinds=announcement`,
  which only mark what is unread in the public list of announcements) and
  what is addressed to the player (`?kinds=member,game,topic,chunk,problem`), the
  only one that shows other members. Signed-out players have the bell too,
  but it opens the public announcements alone: no other member appears
  there, and the app does not call this endpoint. Of
  another member's doings only those the app has a screen for are sent: a follow and
  a like on the player's arrival card (they open the member's profile), a
  like on their leaderboard rank-update card (opens the board), a like on
  or a reply to their comment under a public announcement (opens the
  announcement), and, in the `game` group, a comment on their published
  game, a reply to or a like on their comment on a published game, and a
  like on their published game (each opens the game, at the comment's
  move), and, in the `problem` group, a like or a comment on their problem
  and a reply to or a like on their comment under one (each opens the
  problem, and is sent only while the problem, and the comment if there is
  one, are ones the app shows the player, so a comment's not before the text
  check has passed it). A notification is not sent, nor counted in the bell's
  dot, when its member cannot be named (a private or deleted profile, no
  username, suspended) or is in a block relationship with the viewer. A
  `game` notification is also not sent while the game, or the comment or
  its parent, is one the app would not show the player (the rules above;
  comments further up a thread are not looked at). It
  carries no text the member wrote: a reply notification names the
  announcement or the game, not the reply, which shows only once the text
  check has passed it. An app version from before member notifications asks
  without `kinds` and is sent announcements only; one from before game
  comments asks without `game` and is sent none of those.
- **What stays out of the app:** of a comment's attachments, everything but
  a validated position and a game's moves (images, video, embeds, captions,
  a PGN's headers and comments), which no check covers; the posts of every
  other topic;
  external account names, which have no check; and a profile's games,
  repertoires, posts and statistics, which the web profile shows.
- **A suspended member leaves the leaderboards** (`listedOnLeaderboard`), so
  banning a member whose username is the problem takes it out of the app at
  once. A display name is cleared by Reset profile.

To show a new kind of content or a new screen with other members in the app,
in this order: add a row to this table, build the check it names, and only
then add the field to `MobileLeaderboardPlayer` (or the type of the new
endpoint) and the screen. A new screen also needs the three things the
leaderboards, the author line, the comments, the notifications, the published games, the profile and the timeline have: closed to signed-out
players, the viewer's blocks removed, and a way to Report and Block each
member: a ⋯ on what a member wrote, so that the report names it, and
otherwise the member's name or avatar opening their profile (or the row, the
page of what it lists) where the ⋯ is.

### Seeing whether the checks work

`/admin/content-checks` (Content checks in the admin sidebar) shows both
automated checks below on one page, read from the deployment's environment
and the database without calling AWS: whether each runs against AWS or its
stub, which required variables are set (presence only), how many current
avatars and posts passed, were flagged or wait for a verdict, the posts
backing off after a failure, how long the oldest waiting item has waited,
and today's usage against each daily cap. Under the posts, the same five
numbers (passed, flagged, waiting, backing off, oldest in queue) are shown
for chunks, for chunk edit requests, for problems, for the edits in their history, for problem edit requests and for member articles, and passed,
flagged and waiting for bios; published games and game comments are not
counted on this page.

The text check's cron takes its queues in a fixed order, so that a day whose
budget runs out leaves the later ones waiting: posts, published games, game
comments, chunks, chunk edit requests, problems, the edits in their history, problem edit requests, member articles, bios. Every queue
gives 25 texts a run except member articles, which give 5: one article can
be three calls and about 51 units (see "The daily budget"). An oldest-waiting age that keeps
growing while usage is under its cap means the cron is not getting through:
the Sentry warnings below say why. The overview (`/admin/moderation`) repeats the
configuration and the oldest-waiting age of both checks. What to do about
what they flagged is a separate page, the next section.

### Deciding what the checks flagged

`/admin/flagged-content` (Flagged content in the admin sidebar) lists what is
flagged now, one tab per kind: avatars, bios, posts, games, game comments,
chunks, chunk edit requests, problems, problem edit history, problem edit requests and member articles.
Each row shows the content itself, what it was flagged for, its author and
its public page. The "Flagged ..." rows on `/admin/moderation`, the flagged numbers on
`/admin/content-checks` and the notifications about flagged content all lead
to its tabs. None of this is a report: it has no deadline, and flagged
content stays on the web and out of the app until someone decides.

Read the content and what it was flagged for, then use one of the two
buttons. Both require a reason, which
goes to the audit log.

| Button                                                 | When                | What it does                                                                                                                                                                                                                                         |
| ------------------------------------------------------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Remove (posts, games, game comments, chunks, problems) | It breaks the rules | Deletes the content for everyone, as Remove content on a report does. Logged as `delete_post`, `delete_game`, `delete_game_comment`, `delete_chunk` or `delete_position`                                                                             |
| Remove (chunk edit requests)                           | It breaks the rules | Takes the request off every list, whatever its status; the row stays with status `removed`. Text already accepted into the chunk stays there. Logged as `remove_chunk_edit_request`                                                                  |
| Remove (problem edit requests)                         | It breaks the rules | Takes the request off every list, whatever its status; the row stays with status `removed`. Tags already accepted into the problem stay there. Logged as `remove_position_edit_request`                                                              |
| Remove (problem edit history)                          | It breaks the rules | Deletes that one edit from the problem's history, on the web and in the app. The problem and its other edits stay. Logged as `remove_problem_revision`, with the whole edit: the audit log has the only copy left                                    |
| Take down (member articles)                            | It breaks the rules | Hides the article from everyone but its author, who can no longer edit or publish it and can still delete it, as Remove content on a report of it does. Logged as `remove_article`                                                                   |
| Reset profile (avatars, bios)                          | It breaks the rules | Clears the whole public profile, not only the avatar or the bio (see "Profile reports"). Logged as `reset_profile`                                                                                                                                   |
| Allow                                                  | A false positive    | Turns the verdict into `passed`, so the item leaves the list and the app may show it. Logged as `allow_flagged_content`, with the content and what it was flagged for (of a long article, its first 5,000 characters and the hash of the whole text) |

- **Any admin can allow, and the decision is about the content as shown.** If
  the author changed it after the page was loaded, Allow answers with an error
  and writes nothing: reload and read it again. An allowed text or avatar that
  is changed later is checked again like any other.
- **To ban the author**, follow the author's name to the user page.
- **Removing a chunk edit request leaves the chunk as it is.** If the request
  was already accepted, its text is the chunk's now: remove the chunk when that
  text breaks the rules. The proposer may send another request for the same
  chunk; a ban is what stops that.
- **Removing a problem edit request leaves the problem as it is.** What is
  flagged is the reason its sender wrote; the tags it proposed are themes and
  chunks that exist on their own. If the request was already accepted, those
  tags are the problem's now and stay. The proposer may send another request
  for the same problem; a ban is what stops that.
- **Removing an edit leaves the problem as it is.** What is flagged on the
  Problem edit history tab is what the author wrote or replaced in one past
  edit; "Public page" opens the web's history page, which shows which words
  were before and which after, and shows them whatever the check says until
  the edit is removed. When the problem's current text breaks the rules,
  remove the problem on its own tab. The same words are often in two edits
  (what one wrote, the next replaced): each is a row here, decided on its own.
  Allow such an edit when the words are harmless: an edit is never judged
  again, so without Allow the app would withhold them for good.
- **Removing here closes no report.** When the same content was also
  reported, close the report at `/admin/reports` with Mark handled.

**"Not recorded" instead of a reason** means the verdict is older than the
storing of reasons. The content is shown all the same, so it can be decided
as it is. To have the reason filled in, make the row unchecked again: empty
its verdict, what the verdict is bound to and its reason, and a later run of
the cron judges it anew (avatars hourly, everything else every ten minutes,
the oldest unchecked rows first). This is not done for all of them by itself,
because each row judged again **is one more billed call (a text also spends
from the daily budget), and one that is flagged again puts a second
notification in the inbox** and the hourly email. Until it is judged, the
item is off the list and still out of the app; if it passes this time, the
app shows it and nobody is told. Use the statement for the item's kind, with
the id from the queries in the sections below:

```sql
-- Avatar (the id is the member's)
UPDATE public.profiles SET avatar_check_verdict = NULL, avatar_check_url = NULL, avatar_check_labels = NULL WHERE id = '<id>' AND avatar_check_verdict = 'flagged' AND avatar_check_labels IS NULL;
-- Bio (the id is the member's)
UPDATE public.profiles SET bio_check_verdict = NULL, bio_check_hash = NULL, bio_check_categories = NULL, bio_check_failed_at = NULL WHERE id = '<id>' AND bio_check_verdict = 'flagged' AND bio_check_categories IS NULL;
-- Post
UPDATE public.topic_posts SET content_check_verdict = NULL, content_check_hash = NULL, content_check_categories = NULL, content_check_failed_at = NULL WHERE id = '<id>' AND content_check_verdict = 'flagged' AND content_check_categories IS NULL;
-- Published game
UPDATE public.games SET content_check_verdict = NULL, content_check_hash = NULL, content_check_categories = NULL, content_check_failed_at = NULL WHERE id = '<id>' AND content_check_verdict = 'flagged' AND content_check_categories IS NULL;
-- Game comment
UPDATE public.game_comments SET content_check_verdict = NULL, content_check_hash = NULL, content_check_categories = NULL, content_check_failed_at = NULL WHERE id = '<id>' AND content_check_verdict = 'flagged' AND content_check_categories IS NULL;
-- Chunk
UPDATE public.chunks SET content_check_verdict = NULL, content_check_hash = NULL, content_check_categories = NULL, content_check_failed_at = NULL WHERE id = '<id>' AND content_check_verdict = 'flagged' AND content_check_categories IS NULL;
-- Chunk edit request
UPDATE public.chunk_edit_requests SET content_check_verdict = NULL, content_check_hash = NULL, content_check_categories = NULL, content_check_failed_at = NULL WHERE id = '<id>' AND content_check_verdict = 'flagged' AND content_check_categories IS NULL;
-- Puzzle or position-memory problem
UPDATE public.positions SET content_check_verdict = NULL, content_check_hash = NULL, content_check_categories = NULL, content_check_failed_at = NULL WHERE id = '<id>' AND type IN ('puzzle', 'memory') AND content_check_verdict = 'flagged' AND content_check_categories IS NULL;
-- Edit in a problem's history (no hash: the verdict alone decides)
UPDATE public.position_content_revisions SET content_check_verdict = NULL, content_check_categories = NULL, content_check_failed_at = NULL WHERE id = '<id>' AND content_check_verdict = 'flagged' AND content_check_categories IS NULL;
-- Problem edit request
UPDATE public.position_edit_requests SET content_check_verdict = NULL, content_check_hash = NULL, content_check_categories = NULL, content_check_failed_at = NULL WHERE id = '<id>' AND content_check_verdict = 'flagged' AND content_check_categories IS NULL;
-- Member article (judging it again can cost up to about 51 units)
UPDATE public.articles SET content_check_verdict = NULL, content_check_hash = NULL, content_check_categories = NULL, content_check_failed_at = NULL WHERE id = '<id>' AND origin = 'member' AND content_check_verdict = 'flagged' AND content_check_categories IS NULL;
```

Chunks, chunk edit requests, problems, the edits in their history, problem edit requests and member articles have stored their reasons
from their first verdict, so for them "Not recorded" does not occur and the
last six statements match nothing; they are here for the day one of these
verdicts has to be given again for another cause, with the last condition
(`content_check_categories IS NULL`) left off.

The hash (for an avatar, the URL) is what puts the row back in the cron's
queue: with only the verdict emptied it would never be judged again (an edit
in a problem's history has no hash, and there the verdict does it). The
failure time is emptied because the cron skips a text for six hours after a
failure; avatars have no such column.

### The avatar image check

Every avatar upload, from the web (`/api/profile/avatar`) and from the app
(`/api/mobile/v1/avatar`), is sent to Amazon Rekognition by
`checkAvatarImage` before anything is stored (`DetectModerationLabels`,
`MinConfidence: 60`). The image is stopped when a returned label's `Name`
or `ParentName` is one of: Explicit, Explicit Nudity, Explicit Sexual
Activity, Sex Toys, Non-Explicit Nudity, Obstructed Intimate Parts, Graphic
Violence, Visually Disturbing, Hate Symbols, Rude Gestures. Swimwear,
kissing, weapons and alcohol are deliberately not stopped: plenty of
legitimate chess avatars show them, so they are left to reports.

What an upload meets:

| Outcome           | When                                                                                      | Response                                                              | Stored                                                                               |
| ----------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Passed            | No stopped label                                                                          | The new avatar                                                        | Yes, with verdict `passed`                                                           |
| Rejected          | A stopped label                                                                           | 400 `image_rejected` ("may violate the terms, try a different image") | No. The activity event `reject_avatar` records the label names only, never the image |
| Check unavailable | Rekognition fails, takes longer than 5 seconds, or the service-wide daily budget is spent | 503 `check_unavailable` ("try again later")                           | No                                                                                   |
| Not configured    | Production, and `AVATAR_CHECK_AWS_ROLE_ARN` or `AVATAR_CHECK_AWS_REGION` is not set       | The new avatar                                                        | Yes, unchecked, so the app does not show it                                          |

- **An unavailable check stores nothing** rather than letting the upload
  through unchecked. An unchecked image would land on the same storage path
  as the member's checked one and could be served under the cached URL of
  the avatar that passed.
- **Not configured happens only in production** and always raises the
  Sentry warning `avatar-check-unconfigured`. When it appears, check that
  Vercel's Production environment has both `AVATAR_CHECK_AWS_ROLE_ARN` and
  `AVATAR_CHECK_AWS_REGION`, and that the latest run of the `infra` GitHub
  Actions workflow got through its apply, so the role exists
  ([environment-variables.md](environment-variables.md), Avatar Image
  Check; [infra/README.md](../../../infra/README.md)). Avatars stored
  meanwhile stay unchecked until the cron below reaches them.

Only Vercel Production calls Rekognition. Local development and Preview
deployments get their answer from a stub instead, which passes every image
unless `AVATAR_CHECK_STUB` says `flagged` or `unavailable`, so a rejection
and an unavailable check can be tried there; the per-member limit and the daily budget
below still apply. The stub never runs in production, and a Preview
deployment could not reach Rekognition even by mistake: the AWS role trusts
only this project's Production environment.

**The verdict** is kept in `profiles.avatar_check_url` and
`profiles.avatar_check_verdict` (`passed` / `flagged`), and the labels it was
flagged for in `profiles.avatar_check_labels`. An avatar counts as
passed only when the verdict is `passed` **and** `avatar_check_url` equals
`avatar_url`, so a newer image never inherits the verdict of an older one.
The app's leaderboards show only passed avatars. The web shows avatars as it
always did, checked or not. Removing an avatar (`clearAvatar`, which Reset
profile uses) empties all three columns and invalidates the cached leaderboards.

**Avatars uploaded before the check existed** are checked by the cron
`/api/cron/check-avatars` (every hour at minute 20, 25 avatars a run). A
flagged one is **not deleted**: the cron records `flagged`, the app stops
showing it, and the web still does. Each flagged avatar puts a notification
in the admin inbox ("Avatar flagged by the image check"), which reaches the
hourly email, and each run that flags any raises the Sentry warning
`avatar-check-flagged`; both carry the count only, never who. As
with everything already public, a person decides whether it goes: open the
Avatars tab of `/admin/flagged-content`, look at each image and the labels it
was flagged for, and Reset profile the ones that break the rules or Allow the
ones that do not (see "Deciding what the checks flagged"). An allowed avatar
is shown on the app's leaderboards until its owner uploads another image,
which is checked like any upload. The same list as rows, to verify the
screen or to get an id:

```sql
SELECT id, username, avatar_url, avatar_check_labels FROM public.profiles WHERE deleted_at IS NULL AND avatar_check_verdict = 'flagged' AND avatar_check_url = avatar_url ORDER BY created_at DESC;
```

**Limits on checks.** Each check costs money, so there are three caps:

1. Per member, 5 uploads in 10 minutes (the existing `uploadAvatar` limit,
   applied before the check).
2. Per member, 20 checks in 24 hours (action `check_avatar` in
   `rate_limit_events`). Beyond it the upload answers 429 `rateLimited`.
3. All members together, 1000 checks in 24 hours. Beyond it every upload
   answers 503 `check_unavailable` and Sentry raises
   `avatar-check-budget-exhausted`.

When `avatar-check-budget-exhausted` appears, see who is checking:

```sql
SELECT user_id, count(*) FROM public.rate_limit_events WHERE action = 'check_avatar' AND created_at > now() - interval '24 hours' GROUP BY user_id ORDER BY count(*) DESC LIMIT 20;
```

Since one member stops at 20, reaching 1000 takes at least 50 members. A
column of fresh accounts each near 20 is one person or script spending the
budget: treat those accounts like any other abuse. A long tail of members
with a few checks each is genuine use outgrowing the cap: raise it. Uploads
recover on their own as the 24-hour window moves on.

**The check is not the last line.** It misses some images and flags some
harmless ones. A passed avatar that breaks the rules reaches a moderator by
a report like anything else, and Reset profile removes it. A report keeps no
copy of the image (see "Evidence and its limits"): **look at the avatar
before resetting the profile**, because once it is reset, or the member
replaces it, the image can no longer be seen.

### The text check

The text of a comment reaches the app only after `checkText`
(`src/lib/content/text-check.ts`) has passed it. `checkText` sends the text
to Amazon Bedrock Guardrails (`ApplyGuardrail`), which only reports how
confident it is for each of five categories; the code decides what is enough
to flag a text. Setting it up is in
[infra/README.md](../../../infra/README.md), Text check; the variables are in
[environment-variables.md](environment-variables.md).

**What it stops.** A text is flagged when one category reaches its
threshold:

| Category   | Flagged from confidence | Why                                                                                                                                                      |
| ---------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hate       | HIGH                    | At MEDIUM it flagged the Spanish "Las negras están estranguladas" (Black is being strangled)                                                             |
| Insults    | MEDIUM                  | No false positives at MEDIUM or above; going down to LOW catches self-deprecation ("I am appalled at my own stupidity")                                  |
| Sexual     | MEDIUM                  | The same                                                                                                                                                 |
| Misconduct | HIGH                    | At MEDIUM it flagged "kill the bishop pair" and four more; at HIGH it still caught an offer to sell stolen accounts in all four languages                |
| Violence   | Never                   | Chess idiom ("torture them in the endgame", "strangle the position") comes back at HIGH; even the weakest setting wrongly flagged 5 of 40 harmless texts |

The table is `TEXT_CHECK_FLAGS_FROM`, chosen on 60 sample texts in four
languages (`scripts/text-check-eval.ts`): none of 40 harmless texts flagged,
one of 20 violating texts missed (a Japanese threat, which only Violence
detects). The samples were written by the people who chose the table, so
this is not a measured rate on real posts. A threat the check does not see
reaches a moderator by a report like anything else. Changing a threshold is
a code change with a new run of the evaluation, not a setting.

**Who is checked, and when.** Writing a post, reply or announcement comment
does not call the check, so writing is as fast as ever and never fails
because of it. The cron `/api/cron/check-post-texts` (every ten minutes, 25
posts a run, oldest first, live posts of every topic) judges the posts whose current text has no
verdict. A verdict belongs to the text it judged
(`topic_posts.content_check_hash` is the SHA-256 of that text,
`content_check_verdict` is `passed` or `flagged`), so editing a post makes it
unchecked again and it is judged anew. Recording a verdict does not change
`updated_at`, so the post does not turn "edited".

**Bios** are judged by the same cron, after the posts and out of the same
budget, 25 a run, oldest profile first, for live members who are not
suspended (`check-unchecked-bios.ts`). The verdict is bound to the text in
the same way (`profiles.bio_check_hash`, `bio_check_verdict`,
`bio_check_failed_at`, with the same six-hour back-off), so an edited bio is
judged anew. A flagged bio puts "Bio flagged by the text check" in the admin
inbox; the Sentry warnings are `bio-check-flagged` and
`bio-check-cron-failed`, counts only. A flagged bio stays on the web and is
kept out of the app until it is decided on the Bios tab of
`/admin/flagged-content`: Reset profile when it breaks the rules, Allow when
it does not. The same list as rows:

```sql
SELECT id, username, bio, bio_check_categories FROM public.profiles WHERE deleted_at IS NULL AND banned_at IS NULL AND bio_check_verdict = 'flagged' AND bio_check_hash = encode(sha256(convert_to(bio, 'UTF8')), 'hex') ORDER BY created_at DESC LIMIT 20;
```

**Published games** are judged by the same cron, after the posts and
before the bios, out of the same budget, 25 a run, oldest game first
(`check-unchecked-game-texts.ts`). A game's text is its title, a newline and
its description, judged as one; the verdict is bound to that text as a
post's is (`games.content_check_hash`, `content_check_verdict`,
`content_check_failed_at`, with the same six-hour back-off), so editing the
title or the description makes the game unchecked again, and recording a
verdict changes no other column. Only games anyone can see now (public, not
deleted) whose author has an account are judged: a game published without
an account is never shown in the app, and is judged once its author claims
it. Publishing never waits for the check and never fails because of it:
publishing or editing a game answers first and then judges that game in the
request's after-response work (`checkGameTextNow`), so it normally reaches
the app within seconds; the cron judges whatever that work could not (an
error, a timeout, a spent budget). A
flagged game stays published on the web and is kept out of the app for
other members; each one puts a notification in the admin inbox ("Published
game flagged by the text check", the count only), and each run that
flags any raises the Sentry warning `game-text-check-flagged`
(`game-text-check-cron-failed` for failures), counts only. Decide each on the
Games tab of `/admin/flagged-content`, which shows the title and the
description: Remove takes the game down whether or not a member has reported
it, and Allow lets the app show it. The same list as rows:

```sql
SELECT id, author_id, created_at, title, description, content_check_categories FROM public.games WHERE deleted_at IS NULL AND status = 'public' AND author_id IS NOT NULL AND content_check_verdict = 'flagged' AND content_check_hash = encode(sha256(convert_to(title || E'\n' || coalesce(description, ''), 'UTF8')), 'hex') ORDER BY created_at DESC LIMIT 20;
```

**Game comments** are judged right after they are written: creating or
editing a comment answers first and then judges that one comment in the
request's after-response work (`checkGameCommentTextNow` in
`check-unchecked-game-comment-texts.ts`), so writing never waits for the
check and never fails because of it, and a comment normally reaches the app
within seconds. When that work fails, times out or finds the budget spent,
the same cron picks the comment up, after the published games and before
the bios, out of the same budget, 25 a run, oldest comment first. Only live
comments on games anyone can see now (public, not deleted) are judged. The
verdict is bound to the body as a post's is
(`game_comments.content_check_hash`, `content_check_verdict`,
`content_check_failed_at`, with the same six-hour back-off), so an edited
comment is judged anew, and recording a verdict does not change
`updated_at`, so the comment does not turn "edited". A flagged comment
stays on the web and is kept out of the app for other members; each one
puts a notification in the admin inbox ("Game comment flagged by the text
check", the count only), and the Sentry warnings are
`game-comment-text-check-flagged` and `game-comment-text-check-cron-failed`,
counts only. Decide each on the Game comments tab of
`/admin/flagged-content`: Remove when it breaks the rules, Allow when it does
not. The same list as rows:

```sql
SELECT c.id, c.game_id, c.author_id, c.created_at, c.body, c.content_check_categories FROM public.game_comments c JOIN public.games g ON g.id = c.game_id WHERE c.deleted_at IS NULL AND g.deleted_at IS NULL AND g.status = 'public' AND c.content_check_verdict = 'flagged' AND c.content_check_hash = encode(sha256(convert_to(c.body, 'UTF8')), 'hex') ORDER BY c.created_at DESC LIMIT 20;
```

**Chunks** are judged right after they are written: creating a chunk,
editing it, and accepting an edit request into it each answer first and then
judge that chunk in the request's after-response work (`checkChunkTextNow`
in `check-unchecked-chunk-texts.ts`), and the same cron picks up whatever
that work could not judge, after the game comments, 25 a run, oldest chunk
first. A chunk's text is its title, a newline and its description, judged as
one. Every chunk that is not deleted and whose author has an account is
judged, drafts included, because the web lists a draft like a published
chunk. The verdict is bound to the text as a post's is
(`chunks.content_check_hash`, `content_check_verdict`,
`content_check_failed_at`, with the same six-hour back-off), so an edit of
the title or description makes the chunk unchecked again; an edit that
changes neither costs nothing, and recording a verdict does not change
`updated_at`. A flagged chunk stays on the web; each one puts "Chunk flagged
by the text check" in the admin inbox (the count only), and the Sentry
warnings are `chunk-text-check-flagged` and `chunk-text-check-cron-failed`,
counts only. Decide each on the Chunks tab of `/admin/flagged-content`. The
same list as rows:

```sql
SELECT id, user_id, created_at, title, description, content_check_categories FROM public.chunks WHERE deleted_at IS NULL AND user_id IS NOT NULL AND content_check_verdict = 'flagged' AND content_check_hash = encode(sha256(convert_to(title || E'\n' || coalesce(description, ''), 'UTF8')), 'hex') ORDER BY created_at DESC LIMIT 20;
```

**Chunk edit requests** are judged right after they are submitted
(`checkChunkEditRequestTextNow` in
`check-unchecked-chunk-edit-request-texts.ts`), and otherwise by the same
cron after the chunks, 25 a run, oldest request first. A request's text is
its proposed title, proposed description and comment, each on a line of its
own (an empty line for one that was not given), judged as one. The requests
judged are those the web shows: every request on a chunk that is not deleted
and still a draft, whatever became of the request (a rejected, accepted or
withdrawn one stays in the list on the chunk's page), whose proposer has an
account. Once the chunk is published its requests are no longer shown and no
longer judged. The verdict is bound to the text in the same way
(`chunk_edit_requests.content_check_hash` and the other three columns). An
accepted request's verdict does not carry over to the chunk: the chunk's own
text is judged again. A flagged request stays on the web; each one puts
"Chunk edit request flagged by the text check" in the admin inbox, and the
Sentry warnings are `chunk-edit-request-text-check-flagged` and
`chunk-edit-request-text-check-cron-failed`, counts only. On the Chunk edit
requests tab of `/admin/flagged-content` a request can only be allowed (see
"Deciding what the checks flagged"). The same list as rows:

```sql
SELECT r.id, r.chunk_id, r.proposer_id, r.status, r.created_at, r.proposed_title, r.proposed_description, r.comment, r.content_check_categories FROM public.chunk_edit_requests r JOIN public.chunks c ON c.id = r.chunk_id WHERE c.deleted_at IS NULL AND c.status = 'draft' AND r.proposer_id IS NOT NULL AND r.content_check_verdict = 'flagged' AND r.content_check_hash = encode(sha256(convert_to(coalesce(r.proposed_title, '') || E'\n' || coalesce(r.proposed_description, '') || E'\n' || coalesce(r.comment, ''), 'UTF8')), 'hex') ORDER BY r.created_at DESC LIMIT 20;
```

**Puzzles and position-memory problems** are judged right after they are
submitted or edited
(`checkProblemTextNow` in `check-unchecked-problem-texts.ts`), and otherwise by
the same cron after the chunk edit requests, 25 a run of both
together, oldest problem first. A problem's text is its title, its description and, for a puzzle, every note on a move of its
solutions, each on a line of its own, judged as one; the notes are in it
because the app draws them beside the solution. Every problem that is not
deleted and whose author has an account is judged, featured or not. The verdict
is bound to the text in the same way (`positions.content_check_hash` and the
other three columns), so an edit of any of the three makes the problem
unchecked again and takes it out of the app until it passes. When this check
was introduced no problem had a verdict, so the cron worked through all of
them, 25 a run, and each appeared in the app as it passed. A flagged problem
stays on the web; each one puts "Problem flagged by the text check" in the
admin inbox, and the Sentry warnings are `problem-text-check-flagged` and
`problem-text-check-cron-failed`, counts only. Decide each on the Problems tab
of `/admin/flagged-content`, which shows the notes too. The list as rows (a
problem edited since its verdict is listed as well, until it is judged again):

```sql
SELECT id, type, user_id, created_at, title, description, content_check_categories FROM public.positions WHERE type IN ('puzzle', 'memory') AND deleted_at IS NULL AND user_id IS NOT NULL AND content_check_verdict = 'flagged' ORDER BY created_at DESC LIMIT 20;
```

**The edits in a problem's history** are judged too, because the app shows the
titles, descriptions and notes a problem used to have, and the problem's own
verdict covers its current text only. Each edit is one row of
`position_content_revisions`, judged on its own right after the edit is
answered (`checkProblemRevisionTextsNow` in
`check-unchecked-problem-revision-texts.ts`), and otherwise by the same cron
after the problems and before the problem edit requests, 25 a run, oldest edit
first. An edit's text is what it changed of the title, the description and
the notes, before and after, judged as one; an edit of the position or the
moves alone has no text and is not judged, nor is one of a deleted problem or
of a problem whose author has no account. A row is written once and never
edited, so it has no hash: a verdict (`content_check_verdict`) is final unless
a moderator changes it. The edits from before this check have no verdict
either, so the cron works through them. A flagged edit does not touch the
problem, which has a verdict of its own; the app withholds the edit's words,
and the web's history page shows them as before. Each one puts "Problem edit
history flagged by the text check" in the admin inbox, and the Sentry warnings
are `problem-revision-text-check-flagged` and
`problem-revision-text-check-cron-failed`, counts only. Decide each on the
Problem edit history tab of `/admin/flagged-content`: Remove deletes that one
edit from the history, Allow lets the app show its words (see "Deciding what
the checks flagged"). The list as rows:

```sql
SELECT r.id, r.position_id, r.editor_id, r.created_at, r.changes, r.content_check_categories FROM public.position_content_revisions r JOIN public.positions p ON p.id = r.position_id WHERE p.deleted_at IS NULL AND p.user_id IS NOT NULL AND r.content_check_verdict = 'flagged' ORDER BY r.created_at DESC LIMIT 20;
```

**Problem edit requests** (the pattern suggestions for a puzzle or a
position-memory problem) are judged right after they are submitted
(`checkPositionEditRequestTextNow` in
`check-unchecked-position-edit-request-texts.ts`), and otherwise by the same
cron after the edits in a problem's history and before the member articles,
25 a run, oldest request first. A request's text is the reason its sender
wrote; the themes and chunks it proposes are ids and are not text. A request
without a reason is therefore not judged and counts as passed. The requests
judged are those the web shows: every request on a problem that is not
deleted, whatever became of the request (an accepted, rejected or withdrawn
one stays in the list on the problem's suggestions page), whose proposer has
an account, and that no moderator removed. The verdict is bound to the text
in the same way (`position_edit_requests.content_check_hash` and the other
three columns). A flagged request stays on the web; each one puts "Problem
edit request flagged by the text check" in the admin inbox, and the Sentry
warnings are `position-edit-request-text-check-flagged` and
`position-edit-request-text-check-cron-failed`, counts only. Decide each on
the Problem edit requests tab of `/admin/flagged-content` (see "Deciding what
the checks flagged"). The list as rows:

```sql
SELECT r.id, r.position_id, r.proposer_id, r.status, r.created_at, r.comment, r.content_check_categories FROM public.position_edit_requests r JOIN public.positions p ON p.id = r.position_id WHERE p.deleted_at IS NULL AND r.proposer_id IS NOT NULL AND r.status <> 'removed' AND r.content_check_verdict = 'flagged' ORDER BY r.created_at DESC LIMIT 20;
```

**Member articles** are judged right after they are published, and after
each save while they are published (`checkArticleTextNow` in
`check-unchecked-article-texts.ts`), and otherwise by the same cron after the
edit requests and before the bios, 5 a run, oldest article first. Only
published articles written by members (`origin = 'member'`) whose author has
an account are judged: a draft costs nothing until it is published, and the
operator's own articles are never judged. An article's text is its title,
its excerpt and the plain text of its body, each starting on a new line,
judged as one, up to about 50,300 characters. The service takes a limited
amount of text per call (by default as little as 25 text units, 25,000
characters, in some AWS regions), so a text longer than 25,000 characters is
cut at paragraph or line breaks into pieces of at most that length, two or
three for a long article, and judged piece by piece (`checkLongText`). The
units of all pieces are reserved from the daily budget before the first
call, so an article is never left half judged for want of budget; the first
flagged piece decides and the rest are not sent. One verdict is recorded for
the whole article, bound to the hash of its whole text
(`articles.content_check_hash` and the other three columns), so an edit
anywhere makes all of it unchecked. Recording a verdict does not change
`updated_at`, the "last modified" date the article's page gives. A flagged
article stays published; each one puts "Member article flagged by the text
check" in the admin inbox, and the Sentry warnings are
`article-text-check-flagged` and `article-text-check-cron-failed`, counts
only. Decide each on the Member articles tab of `/admin/flagged-content`:
Take down when it breaks the rules, Allow when it does not. The same list as
rows:

```sql
SELECT id, slug, author_id, published_at, title, content_check_categories FROM public.articles WHERE origin = 'member' AND status = 'published' AND published_at IS NOT NULL AND author_id IS NOT NULL AND content_check_verdict = 'flagged' AND content_check_hash = encode(sha256(convert_to(title || E'\n' || coalesce(excerpt, '') || E'\n' || content, 'UTF8')), 'hex') ORDER BY published_at DESC LIMIT 20;
```

**A flagged post stays on the web.** Nothing is deleted and nothing is put in
the report queue: the web shows the post as before, and only the app leaves
it out. Removing what is already public is a person's decision, and a
classifier's false positives must not use up the 24-hour commitment. Each
flagged post puts a notification in the admin inbox ("Post flagged by the
text check"), which reaches the hourly email, and each run that flags any
raises the Sentry warning `text-check-flagged`; both carry counts only, never
who or what. The notification is not a report: it has no deadline. When it
appears, open the Posts tab of `/admin/flagged-content` and decide each post:
Remove when it breaks the rules, with the author banned from the user page
when that is warranted, or Allow when it does not, after which the app shows
it. The same list as rows:

```sql
SELECT id, topic_type, topic_key, user_id, created_at, content, content_check_categories FROM public.topic_posts WHERE deleted_at IS NULL AND content_check_verdict = 'flagged' AND content_check_hash = encode(sha256(convert_to(content, 'UTF8')), 'hex') ORDER BY created_at DESC LIMIT 20;
```

To see how many posts wait for a verdict (never checked, or edited since):

```sql
SELECT count(*) FROM public.topic_posts WHERE deleted_at IS NULL AND content_check_hash IS DISTINCT FROM encode(sha256(convert_to(content, 'UTF8')), 'hex');
```

A few after a busy hour is normal; each run takes 25, so 3,600 a day can be
cleared. A count that keeps growing means the check is not running (see the
warnings below) or the day's budget is spent.

**Posts the check fails on.** When the service throws or times out on a
post, the post stays unchecked and is marked (`content_check_failed_at`), and
runs skip it for six hours, so a text the service rejects every time does
not hold back the posts behind it or spend the budget every ten minutes
(units spent on a failed call are not given back). Editing the post does not
lift the six hours. Three failures in a row end the run, as an outage would
fail every post after them. Posts waiting out the six hours:

```sql
SELECT id, created_at, content_check_failed_at FROM public.topic_posts WHERE deleted_at IS NULL AND content_check_failed_at > now() - interval '6 hours' ORDER BY content_check_failed_at DESC;
```

**The daily budget.** Each call costs money, so the check spends from a
budget of 6,666 text units per UTC calendar day, one unit per 1,000
characters of a text rounded up, at $0.15 per 1,000 units: under $1.00. The
units are reserved before the service is called, in one atomic statement, so
a call that would cross the limit is never started and overlapping runs
cannot go over. Two notices go to the admin inbox, at most one a day each:
"Text check used half of its daily budget" when usage reaches 3,333 units
(about $0.50), which is information and reaches the daily summary email, and
"Text check stopped: daily budget reached" when a text is refused at the
limit, which reaches the hourly email. They say which threshold was reached
and nothing else. Sentry gets a warning at the same two moments
(`text-check-budget-half`, `text-check-budget-exhausted`), because its alert
rules notify only for high-priority issues and a warning is not sure to reach
anyone. The budget sends no email of its own: missing mail settings and
failed sends are the inbox delivery's to handle (see "When the email does not
arrive"), and the notice is in the inbox either way.

A post, a comment, a game or a chunk is one unit, or a few. A member article
is the exception: up to about 51 units each time it is published or saved
while published, which is 0.8% of the day, so about 130 full-length article
writes alone would use the day up. Articles are judged after everything but
the bios and 5 a run for that reason. If the half-budget notice starts
arriving on days with few posts, look at how many articles were written
before anything else.

On a day the limit is reached, the posts still unchecked wait for the next
UTC day. Nobody has to do anything: posting, editing and the web are not
affected, and the comments only reach the app later. Today's usage, and
whether the notices were written to the admin inbox (the time each was):

```sql
SELECT day, units, half_notified_at, exhausted_notified_at FROM public.text_check_usage ORDER BY day DESC LIMIT 7;
```

The AWS budgets `blindfold-chess-bedrock-daily` (Amazon Bedrock, $1 a day)
and `blindfold-chess-bedrock-monthly` ($10 a month) are a second net for
spend the app does not count. AWS reports it hours late, so
it alerts rather than stops; the app's own limit is what holds the cost.

**Sentry warnings.**

| Warning                       | Meaning                                                                                                                                                               | What to do                                                                                                                                                                                                                                                                                           |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text-check-unconfigured`     | Production is missing one of `TEXT_CHECK_AWS_ROLE_ARN`, `TEXT_CHECK_AWS_REGION`, `TEXT_CHECK_GUARDRAIL_ID`, `TEXT_CHECK_GUARDRAIL_VERSION` (names are in the event)   | Set it for Production and redeploy ([infra/README.md](../../../infra/README.md)). Until then nothing is judged and the app shows no comments; the web is unaffected                                                                                                                                  |
| `text-check-flagged`          | A run flagged posts (counts only)                                                                                                                                     | Decide each one on the Posts tab of `/admin/flagged-content`                                                                                                                                                                                                                                         |
| `text-check-cron-failed`      | A run could not judge some posts: the service threw or timed out. Those posts stay unchecked and are tried again after six hours; three failures in a row end the run | One warning is an outage that passed. Repeated ones: look at the Sentry error beside it (the service's own error), the role's permissions, and the guardrail version in `TEXT_CHECK_GUARDRAIL_VERSION`. A post that fails every time keeps reappearing in the query under "Posts the check fails on" |
| `text-check-budget-half`      | Today's usage reached 3,333 units (about $0.50)                                                                                                                       | Usually nothing. Look at `text_check_usage` if it comes early in the day                                                                                                                                                                                                                             |
| `text-check-budget-exhausted` | Today's usage reached the limit; the rest waits for tomorrow (UTC)                                                                                                    | Nothing is required. If it repeats, read the posts being written: a flood from a few accounts is abuse to handle like any other, a steady rise is real use outgrowing the limit (raise `TEXT_CHECK_DAILY_BUDGET_UNITS` with the other two constants it is derived with)                              |

Outside production a stub answers instead of AWS (`TEXT_CHECK_STUB`:
`passed`, `flagged` for Insults, or `unavailable`), so no call is billed
there; the stub reserves from the same daily budget as the service does.

### Funding and UGC

[Google Play's UGC policy](https://support.google.com/googleplay/android-developer/answer/9876937)
requires safeguards against monetization encouraging objectionable
user behavior; this is not limited to creator payouts. Current payments do not
buy UGC posting, exposure, ranking or favorable moderation, and there is no
payment mechanism that rewards objectionable content. The leaderboards, on
the web and in the app, show no supporter badge, and a payment changes
neither a rank nor how a member is shown.

No new paid features are planned. The intended funding model is voluntary
support without paid access, digital benefits or UGC privileges. Ad removal and
the transition from the legacy ad-free plans are being implemented separately;
until those changes are merged and deployed, describe the actual deployed
plans and advertising accurately. Do not claim the donation model is already
live. UGC safeguards remain required regardless of funding. Removing ads does
not by itself remove privacy disclosures: verify the shipped SDKs, actual data
collection and store declarations when deploying the ad-removal work.

**Sexual content is not allowed, including incidental sexual content.** The
stores have provisions under which incidental sexual content can be tolerated
in some apps; this service does not use them. Treat any sexual content as a
violation and delete it.
