# Moderation Runbook (content reports, terms acceptance)

How members' reports and blocks reach the moderators, what each moderator
action does, what it cannot do, and what to check when something goes quiet.
The design
reasons live in TSDoc next to the code: `contentReports` in
`src/lib/db/schema/moderation.ts`, `termsAcceptances` in
`src/lib/db/schema/auth.ts`, and the modules under `src/lib/moderation/` and
`src/lib/legal/`.

## How a report reaches a moderator

1. A signed-in member opens **Report** on a post or reply, a comment on a
   shared game, a profile, a chunk or a position. The link goes to
   `/{locale}/report?type=…&id=…`; signed-out visitors are sent to sign in
   first (or can use `/contact`). In the mobile app, a member reports another
   member from that member's row on a challenge leaderboard (⋯ → Report), or
   a comment under an announcement from that comment's own ⋯ → Report. A
   comment reported in the app is stored like one reported on the web
   (target type `topic_post`), so it is resolved from `/admin/reports` the
   same way.
2. The report is stored in `content_reports` with a snapshot of the content
   as it was at that moment. For the reporter, a reported post, reply or
   game comment is folded away while the report is open. Nobody else's view
   changes, and the reported member is never told who reported them.
3. Within the hour, the cron `/api/cron/notify-content-reports` emails one
   digest to `MODERATION_NOTIFY_EMAIL` (or `CONTACT_TO_EMAIL`). The email
   carries counts only — how many reports, on how many targets, of which
   types, and a link to `/admin/reports`. It never contains the reported
   content, usernames or ids, so nothing objectionable or personal is copied
   into a mailbox.
4. A report still open after 12 hours is mentioned once more in a reminder
   digest. A report open for more than 24 hours raises the Sentry warning
   `content-reports-overdue` every hour until it is resolved.
5. The moderator opens `/admin/reports`, where reports are grouped one row
   per target (count, reasons, first report time), and resolves the target.

## How a block reaches a moderator

A member blocking another member needs no decision from a moderator: the
block takes effect at once. The operator is still told, because a block says
something went wrong between two members, and because App Store review
expects that blocking also notifies the developer.

1. The same hourly digest counts the blocks made since the previous digest
   counted them, and says how many there are. New blocks alone are enough for
   a digest to be sent; with no report in it, its subject is
   `[Blindfold Chess] N new blocks`.
2. As for reports, the email carries the number only, never who blocked
   whom, and links to `/admin/activity-log?action=block`, where each block is
   listed with both members. Unblocks are under `?action=unblock`.
3. The number is counted from the `user_blocks` table, so a block that was
   lifted before the digest ran is not in it, while the Activity Log shows
   both the block and the unblock. The log is written on a best-effort basis,
   so on a rare lost write the digest can count a block the log does not
   list. The table is the authority:
   `SELECT blocker_id, blocked_id, created_at FROM public.user_blocks ORDER BY created_at DESC LIMIT 20;`
4. What to do with it is a judgment: one block is usually nothing. A member
   blocked by several others in a short time is worth a look at their
   profile and recent content, even when nobody has filed a report.

## The 24-hour commitment

The terms of service promise that reports are reviewed within 24 hours. This
is **our own promise**, written into our terms — not a uniform requirement of
the App Store or Google Play. The email and the Sentry warning only make it
possible to keep: the promise is kept only when a moderator actually opens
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

| Button (`/admin/reports`)          | Applies to                                  | What it does                                                                                                                                            |
| ---------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Remove content                     | post / reply, game comment, chunk, position | A soft delete, which every read path already excludes. Game comments use their own moderator delete (reason required, logged as `delete_game_comment`). |
| Reset profile                      | profile                                     | Clears the public profile fields (see below). Logged as `reset_profile`.                                                                                |
| Ban author (Ban user on a profile) | any target                                  | The existing ban (`profiles.banned_at`). The member can no longer post or report, and their public profile pages return 404.                            |
| Mark handled                       | any target                                  | Closes the reports as actioned: the report was handled (for example, the problem was already fixed) without changing the content.                       |
| Dismiss                            | any target                                  | Records that the content does not break the rules. The same reporter cannot report the same unchanged content again.                                    |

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

The digest is sent only when there is a new report, a report waiting over 12
hours or a new block, so a quiet mailbox can be correct. To tell the
difference:

1. Count what should have been sent:
   `SELECT count(*) FROM public.content_reports WHERE status = 'open' AND notified_at IS NULL;`
   Rows older than an hour mean the digest is not going out. For blocks,
   compare the newest block with the point up to which a digest has counted
   them:
   `SELECT max(created_at) FROM public.user_blocks;` against
   `SELECT max(payload -> 'blocks' ->> 'countedUntil') FROM public.report_notification_batches;`
   A block more than an hour newer than that point means the digest is not
   going out. (The point is null until the first digest after blocks began
   to be counted; that digest looks back 24 hours.)
2. Sentry: `content-reports-notify-unconfigured` means a recipient
   (`MODERATION_NOTIFY_EMAIL` / `CONTACT_TO_EMAIL`), `CONTACT_FROM_EMAIL` or
   `RESEND_API_KEY` is missing in the Production environment.
   `Content-report notification failed` means the send (or a query) threw;
   the next hourly run retries the persisted batch with the same payload and
   Resend idempotency key, including when delivery succeeded but the database
   completion update failed.
   `content-reports-overdue` means a report has waited over 24 hours.
3. Vercel → Settings → Cron Jobs: `/api/cron/notify-content-reports` is
   registered with `0 * * * *` (UTC). Settings → Environment Variables:
   `CRON_SECRET` exists in Production; without it every cron call fails
   (see `README.md`, Cron Jobs).
4. Resend dashboard: the sending domain of `CONTACT_FROM_EMAIL` is verified
   and the email was not bounced or marked as spam.

### Delivery batches and uncertain outcomes

`report_notification_batches` stores one pending payload and its report IDs
before sending. Concurrent runs reuse that batch; new reports wait for the
next batch. Completion stamps the reports and batch in one transaction. Normal
hourly scheduling produces at most 24 digests per day; manual calls are not a
separate delivery quota.

Blocks have no per-row stamp. Each batch instead records in
`payload -> 'blocks'` how many blocks it counted and the time up to which it
counted them (`countedUntil`, one minute before the batch was written, so a
block still being saved at that moment is left for the next digest rather
than skipped). The next batch counts the blocks created after the latest
`countedUntil`. A pending batch is resent with the count it stored; blocks
made while it is pending wait for the next batch, like new reports.

Resend retains idempotency keys for 24 hours. At 23 hours from batch creation,
a pending batch stops automatic sending and raises
`content-reports-delivery-needs-review`. Check the Resend delivery record using
the batch ID / `content-reports/<id>` key. If confirmed delivered, reconcile
`notified_at` / `reminded_at` for the stored report ID arrays and `sent_at` in
one privileged transaction. If confirmed never accepted by Resend, remove that
pending batch to let the next cron create a new one; the blocks it had counted
are counted again by that new batch, since the removed batch's `countedUntil`
goes with it. If the outcome remains
uncertain, do not resend with a fresh key: review the queue manually until the
provider outcome is known. Overdue-report warnings continue independently.
Review and remove sent delivery batches older than 90 days during the monthly
maintenance; never remove an unresolved pending batch just because it is old.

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
list when they are saved (the profile editor and onboarding). Titles and
descriptions of chunks and positions are not filtered; they are handled
through reports.

## Not covered (yet)

- **Shared games and repertoires cannot be reported**, because there is no
  moderator delete for them. Report the owner's profile instead, or use
  `/contact`.

## What the mobile app shows of other members

The app shows other members in five places only: the challenge
leaderboards, the author line on the page of a featured puzzle or
position-memory problem, the comments under an announcement, the player's
notifications, and a member's profile, which each of the other four opens
when its member is tapped. The leaderboards, the author line and the
notifications show the same three kinds of content from the table below
(a notification adds only what the member did: followed, liked, replied);
the comments show one more, the text of the comment itself; the profile
adds the bio, the flair, the country and the highest rank reached. Everything else it shows is
the member's own or curated by the operator (the featured problems
themselves, title and description included, are in the app because an
operator featured them).
Each kind of content it shows has a check when it is written and an action
for after a report; a kind with no check is not shown in the app at all,
because the app stores accept other users' content in an app only where it
is filtered, and reports alone do not count as filtering.

| Kind                      | Check when written                                                                                                                                                                                                                                                                                                                                      | After a report       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Username                  | The username rule (ASCII only) and `isLameName`, at registration; it cannot be changed afterwards                                                                                                                                                                                                                                                       | Ban                  |
| Display name              | `checkDisplayName` (length, `isLameName`, look-alike characters) wherever it is saved. The word list is mostly English, so names in other languages that slip through are handled by reports                                                                                                                                                            | Reset profile        |
| Avatar                    | `checkAvatarImage` at upload, on the web and in the app (Amazon Rekognition). It stops explicit content, explicit and non-explicit nudity, sexual activity, sex toys, obstructed intimate parts, graphic violence, visually disturbing content, hate symbols and rude gestures. The app shows only an avatar that passed (see "The avatar image check") | Reset profile        |
| Announcement comment text | `containsObjectionableText` (the blocked-word list) when it is created and when it is edited. Before the app may show it, `checkText` (Amazon Bedrock Guardrails) must have passed its current text; the cron `/api/cron/check-post-texts` judges every ten minutes (see "The text check")                                                              | Remove content       |
| Bio                       | `containsObjectionableText` when it is saved. `checkText` (Amazon Bedrock Guardrails) then judges the stored text, after the posts, in the same cron (see "The text check"); the app's profile shows only a bio whose current text passed                                                                                                               | Reset profile        |
| Flair                     | One emoji of the picker's set less the excluded ones (`isAllowedFlair`, `src/lib/users/flair.ts`), when it is saved. A flair saved before that rule is tested again before the app shows it                                                                                                                                                             | Reset profile        |
| External account names    | None                                                                                                                                                                                                                                                                                                                                                    | Not shown in the app |

- **Where members report and block:** on a leaderboard row and beside a
  featured problem's author, ⋯ opens Report
  (`POST /api/mobile/v1/reports`, target type `user`) and Block
  (`/api/mobile/v1/blocks`). On a comment under an announcement, ⋯ opens the
  same sheet: Report names the comment (target type `topic_post`), Block
  names its author. A member's profile has the same ⋯ beside the name. A
  notification about another member has no ⋯ of its own: its avatar opens
  the member's profile, one tap from Report and Block. The
  blocked members are listed under My Page, where a
  block is lifted. The leaderboard screen also links to the contact page.
- **What a block does:** the two members drop out of each other's leaderboard
  rows, comments, profiles and notifications in the app, whichever of them
  blocked (a notification from before the block is hidden too, and comes
  back if the block is lifted). Ranks and counts do not change,
  since the boards are the same for everyone, and the web leaderboards are
  not affected. The operator is told as well: the next hourly digest counts
  the block (see "How a block reaches a moderator"), whether it was made in
  the app or on the web.
- **Who sees the leaderboards in the app:** only registered members who are
  not suspended. A signed-out player can neither report nor block, so the
  leaderboards are closed to them.
- **Who sees a featured problem's author in the app:** the same members
  (`GET /api/mobile/v1/puzzles/[id]/author`, `.../position-memory/[id]/author`).
  The problem's page itself is open to everyone; a signed-out player, or one
  without a username, sees it with no author. The author is not named either
  when their profile is private, when they are suspended (so a ban takes a
  bad username off these pages at once, as off the leaderboards), or when the
  viewer and the author are in a block relationship, whichever of them
  blocked. The problem stays in the list in each case: unfeature it
  if the problem itself is what was reported.
- **Who sees an announcement's comments in the app:** the same members
  (`GET /api/mobile/v1/announcements/[slug]/comments`); the announcement
  itself stays open to everyone. A comment is sent only when its current
  text passed the text check, its author can be named (an account with a
  public profile and a username, not suspended), the viewer and the author
  are not in a block relationship, and the viewer has no open report on it.
  A reply is sent only when its parent is. The text is drawn as plain text,
  with no Markdown and no links, so an address a member wrote cannot be
  tapped. The app does not post comments; a row at the end opens the
  announcement on the web. A comment, the member's own included, is not in
  the app until the check has passed it, which takes up to ten minutes after
  it is written or edited.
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
- **Which notifications reach the app:** the same members
  (`GET /api/mobile/v1/notifications?kinds=announcement,member`), and of
  another member's doings only those the app has a screen for: a follow and
  a like on the player's arrival card (they open the member's profile), a
  like on their leaderboard rank-update card (opens the board), and a like on
  or a reply to their comment under a public announcement (opens the
  announcement). A notification is not sent, nor counted in the bell's dot,
  when its member cannot be named (a private or deleted profile, no
  username, suspended) or is in a block relationship with the viewer. It
  carries no text the member wrote: a reply notification names the
  announcement, not the reply, which shows under it only once the text
  check has passed it. An app version from before member notifications asks
  without `kinds` and is sent announcements only.
- **What stays out of the app:** a comment's attachments (images, PGN, FEN,
  video, embeds), which no check covers; the posts of every other topic;
  external account names, which have no check; and a profile's games,
  repertoires, posts and statistics, which the web profile shows.
- **A suspended member leaves the leaderboards** (`listedOnLeaderboard`), so
  banning a member whose username is the problem takes it out of the app at
  once. A display name is cleared by Reset profile.

To show a new kind of content or a new screen with other members in the app,
in this order: add a row to this table, build the check it names, and only
then add the field to `MobileLeaderboardPlayer` (or the type of the new
endpoint) and the screen. A new screen also needs the three things the
leaderboards, the author line, the comments, the notifications and the profile have: closed to signed-out
players, the viewer's blocks removed, and Report and Block on each member
(for a notification, through the member's profile its avatar opens).

### Seeing whether the checks work

`/admin/content-checks` (Content checks in the admin sidebar) shows both
automated checks below on one page, read from the deployment's environment
and the database without calling AWS: whether each runs against AWS or its
stub, which required variables are set (presence only), how many current
avatars and posts passed, were flagged or wait for a verdict, the posts
backing off after a failure, how long the oldest waiting item has waited,
and today's usage against each daily cap. An oldest-waiting age that keeps
growing while usage is under its cap means the cron is not getting through:
the Sentry warnings below say why. The queries further down give the same
numbers row by row.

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
`profiles.avatar_check_verdict` (`passed` / `flagged`). An avatar counts as
passed only when the verdict is `passed` **and** `avatar_check_url` equals
`avatar_url`, so a newer image never inherits the verdict of an older one.
The app's leaderboards show only passed avatars. The web shows avatars as it
always did, checked or not. Removing an avatar (`clearAvatar`, which Reset
profile uses) empties both columns and invalidates the cached leaderboards.

**Avatars uploaded before the check existed** are checked by the cron
`/api/cron/check-avatars` (every hour at minute 20, 25 avatars a run). A
flagged one is **not deleted**: the cron records `flagged`, the app stops
showing it, and the web still does. Each run that flags any raises the
Sentry warning `avatar-check-flagged` with the count only, never who. As
with everything already public, a person decides whether it goes: list the
flagged avatars that are still current, look at each image, and Reset
profile the ones that break the rules.

```sql
SELECT id, username, avatar_url FROM public.profiles WHERE avatar_check_verdict = 'flagged' AND avatar_check_url = avatar_url;
```

There is no override for a verdict: a flagged avatar that breaks no rule
stays out of the app until its owner uploads another image.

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

**Who is checked, and when.** Writing a post, reply or comment does not call
the check, so writing is as fast as ever and never fails because of it. The
cron `/api/cron/check-post-texts` (every ten minutes, 25 posts a run, oldest
first, live posts of every topic) judges the posts whose current text has no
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
judged anew. The Sentry warnings are `bio-check-flagged` and
`bio-check-cron-failed`, counts only. A flagged bio stays on the web and is
kept out of the app; one that breaks the rules is cleared with Reset profile.
List the flagged bios that are still current:

```sql
SELECT id, username, bio FROM public.profiles WHERE deleted_at IS NULL AND bio_check_verdict = 'flagged' AND bio_check_hash = encode(sha256(convert_to(bio, 'UTF8')), 'hex') ORDER BY created_at DESC LIMIT 20;
```

**A flagged post stays on the web.** Nothing is deleted and nothing is put in
the report queue: the web shows the post as before, and only the app leaves
it out. Removing what is already public is a person's decision, and a
classifier's false positives must not use up the 24-hour commitment. Each run
that flags any raises the Sentry warning `text-check-flagged` with counts
only, never who or what. When it appears, list the flagged posts that are
still current and read each:

```sql
SELECT id, topic_type, topic_key, user_id, created_at, content FROM public.topic_posts WHERE deleted_at IS NULL AND content_check_verdict = 'flagged' AND content_check_hash = encode(sha256(convert_to(content, 'UTF8')), 'hex') ORDER BY created_at DESC LIMIT 20;
```

One that breaks the rules is deleted from `/admin/topic_posts` (a reason is
required; it is logged as `delete_post`), with the author banned when that is
warranted. One that does not is left alone: it stays out of the app, because
there is **no way for a moderator to pass a post**. When the flag is a
false positive, the author can edit the post, and the edited text is judged
again; otherwise the post stays on the web only.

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
cannot go over. Two emails go to `MODERATION_NOTIFY_EMAIL` (or
`CONTACT_TO_EMAIL`), one a day each: when usage reaches 3,333 units (about
$0.50) and when it reaches the limit. They carry the date and which
threshold was reached, nothing else. Sentry gets a warning at the same two
moments, because its alert rules notify only for high-priority issues and a
warning is not sure to reach anyone. An email Resend fails to take is tried
again by a later run, at most every ten minutes. Without a recipient, sender
or Resend key nothing is sent and that day's notice counts as done, so mail
settings added during the day bring the next day's emails, not that day's.

On a day the limit is reached, the posts still unchecked wait for the next
UTC day. Nobody has to do anything: posting, editing and the web are not
affected, and the comments only reach the app later. Today's usage, and
whether the notices were dealt with (a time is written when the email was
sent, and also when it could not be for missing mail settings):

```sql
SELECT day, units, half_notified_at, exhausted_notified_at FROM public.text_check_usage ORDER BY day DESC LIMIT 7;
```

The AWS budgets `blindfold-chess-bedrock-daily` (Amazon Bedrock, $1 a day)
and `blindfold-chess-bedrock-monthly` ($10 a month) are a second net for
spend the app does not count. AWS reports it hours late, so
it alerts rather than stops; the app's own limit is what holds the cost.

**Sentry warnings.**

| Warning                                 | Meaning                                                                                                                                                               | What to do                                                                                                                                                                                                                                                                                           |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text-check-unconfigured`               | Production is missing one of `TEXT_CHECK_AWS_ROLE_ARN`, `TEXT_CHECK_AWS_REGION`, `TEXT_CHECK_GUARDRAIL_ID`, `TEXT_CHECK_GUARDRAIL_VERSION` (names are in the event)   | Set it for Production and redeploy ([infra/README.md](../../../infra/README.md)). Until then nothing is judged and the app shows no comments; the web is unaffected                                                                                                                                  |
| `text-check-flagged`                    | A run flagged posts (counts only)                                                                                                                                     | List and read them with the query above                                                                                                                                                                                                                                                              |
| `text-check-cron-failed`                | A run could not judge some posts: the service threw or timed out. Those posts stay unchecked and are tried again after six hours; three failures in a row end the run | One warning is an outage that passed. Repeated ones: look at the Sentry error beside it (the service's own error), the role's permissions, and the guardrail version in `TEXT_CHECK_GUARDRAIL_VERSION`. A post that fails every time keeps reappearing in the query under "Posts the check fails on" |
| `text-check-budget-half`                | Today's usage reached 3,333 units (about $0.50)                                                                                                                       | Usually nothing. Look at `text_check_usage` if it comes early in the day                                                                                                                                                                                                                             |
| `text-check-budget-exhausted`           | Today's usage reached the limit; the rest waits for tomorrow (UTC)                                                                                                    | Nothing is required. If it repeats, read the posts being written: a flood from a few accounts is abuse to handle like any other, a steady rise is real use outgrowing the limit (raise `TEXT_CHECK_DAILY_BUDGET_UNITS` with the other two constants it is derived with)                              |
| `text-check-budget-notify-unconfigured` | A budget email could not be sent for lack of a recipient, sender or Resend key (names are in the event)                                                               | Set `MODERATION_NOTIFY_EMAIL` or `CONTACT_TO_EMAIL`, `CONTACT_FROM_EMAIL` and `RESEND_API_KEY`, and redeploy. That day's notice is not sent again; the next day's are                                                                                                                                |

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
