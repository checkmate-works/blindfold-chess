# Firewall (Vercel)

The production project sits behind the Vercel Firewall. Its rules are
configured in Vercel, not in this repository: nothing here deploys them, and a
rule changed in the dashboard or with the CLI takes effect without a commit.
This page records **why** each rule exists, so that a rule is not removed, or
kept, without knowing what it was for.

This repository is public, so the page deliberately leaves out the values an
abuser could tune against: request limits, windows, what happens when a limit
is exceeded, and the exact conditions of the bypass rules. Read those from
Vercel (below). Each rule's description field in Vercel carries the same
reason in one line.

## Reading the live configuration

```bash
vercel firewall rules list --scope k0kishimas-projects --project blindfold-chess
vercel firewall status --scope k0kishimas-projects --project blindfold-chess
```

## Changing a rule

Every change is staged as a draft and goes live only on `publish`, for the
whole production site at once:

```bash
vercel firewall rules add ...      # or update / disable / remove
vercel firewall diff --scope k0kishimas-projects --project blindfold-chess
vercel firewall publish --scope k0kishimas-projects --project blindfold-chess
```

Run `diff` first: a draft someone else left behind is published along with
yours. When you add, change or remove a rule, update the table below in the
same change.

## Why crawlers are rate-limited here

Server-rendered pages read the database through Supavisor's **session**
pooler (see "Which connection the app uses" in [deployment.md](deployment.md)).
Its pool size is shared by every warm function instance, and a connection
over the limit is refused at once (`EMAXCONNSESSION`) instead of queued. The
app retries a refused query briefly (`db-capacity-retry` in Sentry), but a
crawler that requests hundreds of uncached pages a minute keeps the pool full
for longer than that, and real users and cron jobs then get errors. How
many warm instances the pool size covers is tracked in GitHub issue #118.

Profile pages (`/[locale]/u/[username]/...`) are the usual target: there is one
set per member, each is rendered per request, and each render opens several
queries; the crawler sweep of 2026-08-22 hit them hardest (GitHub issue #174).
A sudden run of `db-capacity-retry` events is the signal to look at
crawler traffic.

## Rules

"Not recorded" means the reason the rule was added was not written down
when it was; fill it in if you learn it.

| Rule                                       | What it is for                                                                                                                                                                        | Added because                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bot Protection (managed)                   | Challenges unverified automated clients.                                                                                                                                              | Not recorded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| AI Bots (managed)                          | Records AI crawler traffic.                                                                                                                                                           | Not recorded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Bypass link unfurlers (Slack/Discord/LINE) | Lets link-preview fetchers read share pages. They cannot pass a challenge, and the share cards (`app/g/[code]/route.ts`) depend on them.                                              | Not recorded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Bypass Vercel cron                         | Lets Vercel Cron reach `/api/cron/*`. The routes authenticate with `CRON_SECRET` themselves.                                                                                          | Not recorded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Bypass mobile app API                      | Lets the iOS/Android app reach `/api/mobile/v1/*`. The app is not a browser and cannot pass a challenge; the routes authenticate with a Supabase bearer token.                        | Not recorded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Exploit probe paths                        | Denies well-known exploit and secret-file paths (WordPress admin, `.env`, `.git`, …) that this app never serves.                                                                      | Not recorded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Rate limit profile crawl                   | Per-IP limit on profile pages.                                                                                                                                                        | Not recorded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Rate limit auth pages                      | Per-IP limit on sign-in and sign-up pages.                                                                                                                                            | Not recorded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Rate-limit GoogleOther                     | Answers Google's `GoogleOther` crawler with 429 when it sweeps too fast. Bot Protection lets it through as a verified bot, and 429 asks it to slow down without blocking it for good. | Its sweeps exhausted the session pooler. Tracking: GitHub issue #173.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Rate-limit ShapBot                         | Answers `ShapBot` with 429 when it sweeps too fast. It renders pages like a browser, so Bot Protection does not stop it.                                                              | On 2026-12-11 it sent about 7,500 page requests in 8 minutes, nearly all to profile pages, from Google Cloud addresses, filled the session pooler, and made the streak-reminder cron fail (Sentry BLINDFOLD-CHESS-WEB-7P).                                                                                                                                                                                                                                                                      |
| Deny Alibaba Cloud browser crawler         | Denies a crawler that names itself as an ordinary browser.                                                                                                                            | It runs JavaScript, solves the Bot Protection challenge and spreads over many addresses, so neither the challenge nor a per-IP limit stops it. Opening a dozen or more pages within a second or two, it filled the session pooler on 2026-12-25, 2026-12-26 and 2026-12-27 (Sentry BLINDFOLD-CHESS-WEB-85, BLINDFOLD-CHESS-WEB-87 and BLINDFOLD-CHESS-WEB-89). The rule only logged at first; no real visitor showed up among the requests it matched, so it was changed to deny on 2026-12-27. |

## Investigating crawler traffic

Firewall traffic is kept for about 24 hours, so pull it soon after an
incident:

```bash
vercel firewall traffic list --scope k0kishimas-projects --project blindfold-chess \
  --since 24h --dimension user-agent --dimension ip --dimension asn --dimension rule
```

Requests that a rule denied or rate-limited do not appear in the request log
(`vercel logs requests`); only requests that reached the app do. To tell
whether a rule is working, read the firewall traffic by action, not the request
log.
