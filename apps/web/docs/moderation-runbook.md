# Moderation Runbook (content reports, terms acceptance)

How members' reports reach the moderators, what each moderator action does,
what it cannot do, and what to check when something goes quiet. The design
reasons live in TSDoc next to the code: `contentReports` in
`src/lib/db/schema/moderation.ts`, `termsAcceptances` in
`src/lib/db/schema/auth.ts`, and the modules under `src/lib/moderation/` and
`src/lib/legal/`.

## How a report reaches a moderator

1. A signed-in member opens **Report** on a post or reply, a comment on a
   shared game, a profile, a chunk or a position. The link goes to
   `/{locale}/report?type=…&id=…`; signed-out visitors are sent to sign in
   first (or can use `/contact`).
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

## The 24-hour commitment

The terms of service promise that reports are reviewed within 24 hours. This
is **our own promise**, written into our terms — not a uniform requirement of
the App Store or Google Play. The email and the Sentry warning only make it
possible to keep: the promise is kept only when a moderator actually opens
the queue and decides. If no one with the admin role will look at the queue
for more than a day, arrange cover before leaving.

## Resolving a report: the five actions

Every action closes **all** open reports on the same target at once and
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
- **Ban** makes the public profile (`/u/[username]` and every page under it)
  return 404.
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
- The snapshot does not contain the author's username; the author is linked
  by id and becomes anonymous when their account is purged (see
  [account-erasure-runbook.md](account-erasure-runbook.md)).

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

The digest is sent only when there is something new or something waiting
over 12 hours, so a quiet mailbox can be correct. To tell the difference:

1. Count what should have been sent:
   `SELECT count(*) FROM public.content_reports WHERE status = 'open' AND notified_at IS NULL;`
   Rows older than an hour mean the digest is not going out.
2. Sentry: `content-reports-notify-unconfigured` means a recipient
   (`MODERATION_NOTIFY_EMAIL` / `CONTACT_TO_EMAIL`), `CONTACT_FROM_EMAIL` or
   `RESEND_API_KEY` is missing in the Production environment.
   `Content-report notification failed` means the send (or a query) threw;
   the reports stay unmarked and the next hourly run retries them.
   `content-reports-overdue` means a report has waited over 24 hours.
3. Vercel → Settings → Cron Jobs: `/api/cron/notify-content-reports` is
   registered with `0 * * * *` (UTC). Settings → Environment Variables:
   `CRON_SECRET` exists in Production; without it every cron call fails
   (see `README.md`, Cron Jobs).
4. Resend dashboard: the sending domain of `CONTACT_FROM_EMAIL` is verified
   and the email was not bounced or marked as spam.

## Revising the terms of service

1. Edit the clauses in all four languages (`src/messages/{en,ja,es,pt-BR}.json`,
   the `terms.*` keys shown by `src/app/[locale]/(public)/terms/page.tsx`).
2. If the meaning changed (a new obligation, prohibition or remedy — not a
   typo or rewording), raise `CURRENT_TERMS_VERSION` in
   `src/lib/legal/terms.ts` to the revision date. It is also the page's
   "last updated" date.
3. After the deploy, every member who has not accepted the new version sees a
   consent prompt on page load (accept or sign out), and every server path
   that publishes text or images refuses them until they accept. Deleting,
   reporting, blocking, making a Kata private, rearranging a Kata's lines
   without creating or renaming a chapter, and account operations keep
   working, so a member can still withdraw what they published. Making a Kata
   public or followers-only is refused until they accept. The list of
   gated and exempt paths is on `requireCurrentTermsAcceptance` in
   `src/lib/legal/terms-acceptance.ts`.

Acceptances are recorded per version in `terms_acceptances`, which is the
trail of who accepted what and when.

## The blocked-word list

Conversation text — posts, replies and game comments, when created and when
edited — is checked against a short list of words in
`src/lib/content/objectionable-text.ts`, and a match is refused before
anything is saved. To add a word, add it to the list there with a test case;
the TSDoc in that file says how words are chosen. Keep it to words that are
never legitimate in a chess conversation in any language members write in,
and prefer exact words to prefixes, which also catch ordinary longer words
(the TSDoc names the words taken out for these reasons). The username filter (`isLameName`) is deliberately not reused, because it blocks
words like "resign" and "cheat". Titles and descriptions of chunks and
positions, and profile bios, are not filtered; they are handled through
reports.

## Not covered (yet)

- **Shared games and repertoires cannot be reported**, because there is no
  moderator delete for them. Report the owner's profile instead, or use
  `/contact`.
- **There is no mobile API for blocking.** Blocking is decided together with
  which lists exclude blocked members, so it belongs to the design of the
  mobile app's social features.

## Before the mobile app shows other users' content

The web has the report, block and consent flows, and the server has
`/api/mobile/v1/reports` and `/api/mobile/v1/terms-acceptance`. That is not
enough for the app stores, which require reporting and blocking **inside the
app**. Before the mobile app displays any content written by other members:

- [ ] In-app screens for reporting, blocking and accepting the terms.
- [ ] Blocks applied in every mobile read path that lists other members'
      content (a mobile block API does not exist yet).
- [ ] A visible path from the app to the contact page.
- [ ] A filtering method for **every** content type and **every** language
      the app will show. The blocked-word list covers only conversation text
      and is mostly English; images, profiles and titles currently rely on
      reports. Do not show a content type in the app until it has one.
- [ ] Make terms acceptance required at mobile sign-up
      (`/api/mobile/v1/username` accepts it but does not require it, because
      released app versions do not send it) in the same release that adds the
      consent screen.
- [ ] Walk through this runbook again with the moderator: the 24-hour
      review, the five actions, the email and its fallbacks.

Google Play's user-generated content rules include requirements aimed at
apps that let members make money from their content. They do not apply
here: members cannot earn anything from what they post, and the only
payment is a member's own ad-free subscription, which is unrelated to
content. Re-check this if tipping, paid content or any creator payout is
ever added.

**Sexual content is not allowed, including incidental sexual content.** The
stores have provisions under which incidental sexual content can be tolerated
in some apps; this service does not use them. Treat any sexual content as a
violation and delete it.
