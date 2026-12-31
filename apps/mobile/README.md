# Blindfold Chess (mobile)

The React Native (Expo) app. It runs every practice module on the device and
talks to a server only for accounts, recorded challenges and puzzles, through
the web app's mobile API (`/api/mobile/v1/*`). Node.js, pnpm and the workspace
install are covered in the [root README](../../README.md).

## Quick Start

### Prerequisites

- Everything in the root README's [Prerequisites](../../README.md#prerequisites)
- **iOS Simulator:** Xcode with an iOS simulator runtime (macOS only)
- **Physical device:** [Expo Go](https://expo.dev/go) from the App Store or
  Google Play, on the same Wi-Fi network as your computer

Expo Go only opens projects built for the SDK it supports, and the store
version supports only the latest SDK. This app is on the SDK in
`package.json` (`expo`). If Expo Go has moved past it, see
[When Expo Go does not support the SDK](#when-expo-go-does-not-support-the-sdk).

### Setup

```bash
# Copy the Stockfish engine into assets/ (required: the bundle imports it)
pnpm --filter mobile copy-stockfish
```

### Backend (optional)

Every practice works signed out, so the app starts without a backend. Signing
in, recorded challenges and puzzles need the web app's local stack: Supabase
and `next dev`. Set it up as described in the
[web README's Quick Start](../web/README.md#quick-start), then keep both
running:

```bash
pnpm supabase start          # from apps/web; Supabase on :55321
pnpm --filter web dev        # the web app and its mobile API on :3100
```

A development build needs no configuration to reach them. With no
`EXPO_PUBLIC_*` variables set, it uses the host Metro is served from, the
same address Expo Go connected to, so the device reaches the stack on your
computer:

| Service             | Address               |
| ------------------- | --------------------- |
| Supabase            | `http://<host>:55321` |
| Web app, mobile API | `http://<host>:3100`  |

The Supabase key is the Supabase CLI's fixed local publishable key. The
logic is in [`src/auth/config.ts`](src/auth/config.ts).

To sign in, seed the local test users with `pnpm db:seed:dev` from `apps/web` (see
[Local Test Data](../web/README.md#local-test-data)).

#### Google sign-in against the local stack

Google sign-in works in Expo Go as well as in a development build. Expo Go
returns to `exp://<LAN IP>:8081/--/auth-callback` instead of
`blindfold-chess://auth-callback`, and the local `config.toml` allows both.
Three things have to be in place:

- Google credentials for the local Supabase in `apps/web/supabase/.env`, as
  in the web app's
  [authentication setup](../web/docs/authentication-setup.md). Restart
  Supabase (`pnpm supabase stop && pnpm supabase start`) after changing them
  or `config.toml`.
- The Google button turned on when starting Metro:

  ```bash
  EXPO_PUBLIC_OAUTH_PROVIDERS=google pnpm --filter mobile dev
  ```

  On iOS the Apple button is always shown, but Apple is disabled in the
  local Supabase, so only Google can complete there.

- Phone and computer on the same network, as for the rest of the backend.

### Running on the iOS Simulator

```bash
pnpm --filter mobile ios
```

This boots a simulator and installs the matching Expo Go into it, which works
for any SDK. The simulator runs on your computer, so the backend is reached on
`localhost` with nothing else to set up.

### Looking at screens in a browser

Without a simulator, `npx expo export --platform web` (react-native-web is a
dev dependency) builds the app for the web; open the export in Chromium at a
phone-sized viewport. `pnpm web` (`expo start --web`) serves the same with
reloads on save. It is good for layout and flows only: the native parts
are web fallbacks there (`NativeTabs` becomes a tab strip at the top, sheets
and headers differ), so check those on a simulator or device.

`pnpm web-smoke` keeps this working: it exports the app, opens each tab in
headless Chromium and fails when a screen throws or draws nothing, which is
what a native-only module does on the web. The repository's `check:changed`
and `check:all` run it whenever `mobile` is checked, and name it as not run
when Playwright's Chromium is missing
(`pnpm exec playwright-core install chromium` installs it).

### Icon fonts

Icons come from `@react-native-vector-icons/ionicons` and
`@react-native-vector-icons/material-design-icons` (Material Community Icons
under its new name). Import them from the package itself, not from its
`/static` entry: the plain import loads the font from the JavaScript bundle,
which Expo Go needs too, while `/static` works only in a build with the font
compiled in. Autolinking would compile the same fonts into the app a second
time, so `expo.autolinking.exclude` in `package.json` lists both packages; a
new icon package goes on that list as well.

### Patched native code

Expo's packages ship their Android code compiled (`local-maven-repo` in the
package), and Gradle takes that over the Kotlin source beside it. A file in
`patches/` that changes a package's `android/` source therefore does nothing,
without a warning, until the package is listed in
`expo.autolinking.android.buildFromSource` in `package.json`. `expo-blur` is
there for this reason; its patch says when it can go, and the entry goes with
it.

### Running on a physical device

```bash
pnpm --filter mobile dev
```

Scan the QR code with the Camera app (iOS) or Expo Go (Android).

- **Same network, LAN mode.** The phone and the computer must be on the same
  Wi-Fi. If the macOS firewall is on, allow incoming connections for Node (Metro
  on 8081, the web app on 3100) and Docker (Supabase on 55321).
- **Allow Local Network access.** On first launch iOS asks whether Expo Go
  may find devices on the local network. Choose Allow; if you deny it, the app
  cannot reach Metro, Supabase or the web app. To change it later, go to
  Settings > Privacy & Security > Local Network.

#### When LAN mode is not possible

`expo start --tunnel` works across networks, but the app then sees the tunnel
host, not your computer, and the backend can no longer be found
automatically. Give all three addresses explicitly, using your computer's LAN
IP:

```bash
EXPO_PUBLIC_SUPABASE_URL=http://<LAN IP>:55321 \
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<Publishable key from `pnpm supabase status`> \
EXPO_PUBLIC_API_ORIGIN=http://<LAN IP>:3100 \
pnpm --filter mobile dev --tunnel
```

Set all three. When any one of them is missing, the missing ones fall back to
the Metro host, which is the tunnel in this case.

### When Expo Go does not support the SDK

When Expo Go has moved to a newer SDK than this app, the QR code fails with
_"Either upgrade this project to SDK N, or launch it in an iOS simulator"_.
Either run in the simulator (above), upgrade the app's SDK, or use a
**development build**: a build of this app with the Expo dev client built in,
which loads the JavaScript from Metro like Expo Go does.

```bash
# iPhone connected to the Mac by cable; needs Xcode and an Apple developer account for signing
cd apps/mobile && npx expo run:ios --device
```

EAS can build a development build in the cloud instead. After the first
install, start Metro with `pnpm --filter mobile dev` as usual, and code
changes reach the device without rebuilding. Rebuild only when native
dependencies or `app.json` change.

> [!NOTE]
> Not yet verified on a device: a development build may be blocked from
> plain-HTTP requests to the local stack by iOS App Transport Security (ATS).
> If sign-in fails with a network error in a development build but works in
> Expo Go, suspect ATS first.

## Available Scripts

Run from `apps/mobile`, or from the root with `pnpm --filter mobile <script>`:

- `pnpm dev` / `pnpm start`: Start Metro (Expo)
- `pnpm ios` / `pnpm android`: Start Metro and open the iOS Simulator / Android emulator
- `pnpm testflight`, `pnpm testflight:status`: Build for iOS on EAS and submit to TestFlight (see [Shipping to TestFlight](#shipping-to-testflight))
- `pnpm copy-stockfish`: Copy the Stockfish engine into `assets/stockfish/` (required before the first run)
- `pnpm lint`, `pnpm typecheck`, `pnpm test`: Quality gates (Vitest for tests)
- `pnpm web-smoke`: Export the app for the web and open each tab in headless Chromium (see [Looking at screens in a browser](#looking-at-screens-in-a-browser))
- `pnpm bundle-learn-content`, `pnpm bundle-glossary`, `pnpm bundle-guides`: Regenerate the content copied from the web app. Re-run them after the web's articles, glossary or dojo guides change
- `pnpm bundle-country-names`: Regenerate the country names the sign-up form lists (Hermes has no `Intl.DisplayNames`). Re-run it after `COUNTRY_CODES` or the supported locales change
- `pnpm bundle-licenses`: Regenerate the open-source licenses screen's list from the production bundle. Re-run it before shipping a dependency change (`pnpm testflight` stops until you do)
- `pnpm check-licenses`: Check that the list was generated from the dependencies installed now. `pnpm testflight` runs it

## Environment Variables

All are optional in development and baked into the bundle at build time
(`EXPO_PUBLIC_*`), so changing one needs a new build. A release build needs
**the first three**: if any is missing it has no accounts and runs signed out
only.

| Variable                               | Development default         | Release builds                          |
| -------------------------------------- | --------------------------- | --------------------------------------- |
| `EXPO_PUBLIC_SUPABASE_URL`             | `http://<Metro host>:55321` | `https://<ref>.supabase.co`             |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase CLI's local key    | The production `sb_publishable_…` key   |
| `EXPO_PUBLIC_API_ORIGIN`               | `http://<Metro host>:3100`  | `https://www.blindfold-chess.online`    |
| `EXPO_PUBLIC_OAUTH_PROVIDERS`          | Unset (no Google button)    | `google,apple` (below)                  |
| `EXPO_PUBLIC_SENTRY_DSN`               | Unset (nothing is sent)     | DSN of `blindfold-chess-mobile` (below) |
| `EXPO_PUBLIC_SENTRY_ENABLE_DEV`        | Unset (`1` sends from dev)  | Unset                                   |

The Supabase URL and publishable key are in the Supabase Dashboard under
Project Settings > API. Everything in `EXPO_PUBLIC_*` ships inside the app, so
never put a secret in one.

### Which sign-in methods a build offers

| Method | Offered when                                                                              |
| ------ | ----------------------------------------------------------------------------------------- |
| Email  | Always (with the three backend variables above)                                           |
| Apple  | Always on iOS (native sheet); on Android when `EXPO_PUBLIC_OAUTH_PROVIDERS` lists `apple` |
| Google | `EXPO_PUBLIC_OAUTH_PROVIDERS` lists `google` (comma-separated)                            |

Google is behind a variable so that a build made before the provider is set
up shows no button that can only fail. Before turning it on for a release
build, in the production Supabase project:

1. Authentication > Sign In / Providers > Google: enable it.
2. Authentication > URL Configuration > Redirect URLs: add
   `blindfold-chess://auth-callback`. Do not add Expo Go's
   `exp://**/--/auth-callback` here; only the local `config.toml` allows it.

Apple needs no variable on iOS, because App Store Review Guideline 4.8
requires Sign in with Apple next to any third-party login such as Google. It
does need Apple enabled in Supabase with the bundle ID
(`online.blindfoldchess.app`) among its client IDs, after the web's Services
ID: the full procedure, Apple Developer side included, is "Sign in with
Apple" in [`apps/web/docs/authentication-setup.md`](../web/docs/authentication-setup.md).
Android has no native sheet, so Apple goes through the browser there like
Google and uses the web's Services ID; list `apple` only once the web's
Apple sign-in works. The rule is `resolveOAuthProviders` in
[`src/auth/oauth-providers.ts`](src/auth/oauth-providers.ts).

A build that ships on Android lists both, `google,apple`. An account made
with Sign in with Apple on an iPhone has no password and no Google identity,
so on an Android build without the Apple button its owner has no way in at
all. Listing `apple` changes nothing on iOS, where Apple is always offered,
so the one production value serves both platforms.

After an Apple sign-in the app sends the server what lets it revoke that
sign-in when the account is deleted (`POST /api/mobile/v1/apple-token`). That
needs the web's Apple key variables (`APPLE_TEAM_ID` and the rest, in the
same document); without them the app still signs in, but deletion cannot
revoke the tokens at Apple as Apple asks.

### Release builds

Release builds read these from the EAS `production` environment (the
`production` profile in `eas.json` names it). Set them once from `apps/mobile`:

```bash
npx eas-cli env:create --environment production --visibility plaintext \
  --name EXPO_PUBLIC_SUPABASE_URL --value https://<ref>.supabase.co
npx eas-cli env:create --environment production --visibility plaintext \
  --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value sb_publishable_…
npx eas-cli env:create --environment production --visibility plaintext \
  --name EXPO_PUBLIC_API_ORIGIN --value https://www.blindfold-chess.online
# Offer Google, and Apple on Android too (see "Which sign-in methods a build offers")
npx eas-cli env:create --environment production --visibility plaintext \
  --name EXPO_PUBLIC_OAUTH_PROVIDERS --value google,apple
```

`npx eas-cli env:list --environment production` shows what is set.

### Error reporting (Sentry)

The app reports errors, traces and `console.warn` / `console.error` logs to
the Sentry project `checkmate-works/blindfold-chess-mobile`, apart from the
web's `blindfold-chess`. What is sent and what is left out is in the TSDoc of
`initSentry` ([`src/lib/sentry/index.ts`](src/lib/sentry/index.ts)). A build
without `EXPO_PUBLIC_SENTRY_DSN` sends nothing, and a development build sends
only with `EXPO_PUBLIC_SENTRY_ENABLE_DEV=1`.

A release build also uploads its source maps and iOS debug symbols to that
project, so stack traces read as source. The upload runs inside the native
build and authenticates with `SENTRY_AUTH_TOKEN`, an organization auth token
(Sentry > Settings > Auth Tokens). It is a secret: it goes in EAS with
`sensitive` visibility and never in an `EXPO_PUBLIC_*` variable.

```bash
# The DSN: Sentry > Project Settings > Client Keys (DSN) of blindfold-chess-mobile
npx eas-cli env:create --environment production --visibility plaintext \
  --name EXPO_PUBLIC_SENTRY_DSN --value https://…@….ingest.sentry.io/…
npx eas-cli env:create --environment production --visibility sensitive \
  --name SENTRY_AUTH_TOKEN --value sntrys_…
```

A local release build (`eas build --local`, `expo run:ios --configuration
Release`) reads `SENTRY_AUTH_TOKEN` from the shell instead; without it, set
`SENTRY_DISABLE_AUTO_UPLOAD=true` to build without uploading.

The data the SDK collects is declared in `ios.privacyManifests` in
`app.json` (crash, performance and other diagnostic data, not linked to the
user, not used for tracking). The App Store Connect privacy label must list
the same three under Diagnostics; it is edited by hand in App Store Connect.

## Store declarations

App Store Connect and the Play Console each hold answers about the app that
are typed in by hand and that no build or check compares with the code. They
must match what the app actually does, so revisit them whenever a release
changes what the app sends, stores or shows. The facts they rest on:

- **Account:** the email address and sign-in (email, Apple or Google), the
  username, the display name and the avatar (the app uploads one through
  `/api/mobile/v1/avatar`).
- **Records:** practice and challenge results, which the leaderboards rank.
- **Reports:** a report filed in the app carries its reason and optional
  free text, and the server stores a snapshot of what was reported.
- **Diagnostics:** crash, performance and other diagnostic data sent to
  Sentry, not linked to the user (see "Error reporting (Sentry)" above).
- **No advertising and no tracking:** the app has no advertising or
  analytics SDK, and `ios.privacyManifests` declares no tracking.
- **Other members:** their usernames and display names, and their avatars
  that passed the server's image check at upload, appear on the challenge
  leaderboards and beside a featured problem's author. The comments under an
  announcement show the same, with the comment's text, which the server sends
  only after its text check passed it; attachments are not sent. The app
  does not post comments (a row opens the web to write one), so it sends
  nothing new for them. Report and Block are on each member's profile (the
  report names the member), on each comment under an announcement or on a
  published game (it names the comment, the block its author) and on a
  published game's page (it names the game, the block its author). A
  leaderboard row, a problem's author, a row of a list of games and a
  notification have no entry of their own: they lead to the profile or the
  game's page. The blocked members are listed on My Page, and the
  leaderboard screen links to the contact page.

Where each fact is declared (check whether it applies; do not copy an
answer from this list):

- App Store Connect, **App Privacy**: the data types (Contact Info, User
  Content, Identifiers, Diagnostics, Gameplay Content and so on), whether
  each is linked to the user, and whether any is used for tracking. The
  Sentry three must agree with `ios.privacyManifests`. The avatar upload
  is **Photos or Videos**: linked to the user, not used for tracking, for
  app functionality.
- App Store Connect, **Age Rating**: the User-Generated Content question,
  since other members' names, avatars and comments are shown and can be
  reported and blocked.
- Play Console, **App content > Data safety**: the data collected and
  shared, its purposes, and the account deletion URL (Data deletion), which
  points at the web's account deletion page; the app also deletes an
  account from Settings.
- Play Console, **App content > Content rating**: the questionnaire's
  questions about users interacting with or sharing content.
- Play Console, **App content > Target audience and content**: the age
  groups, which have to agree with the privacy policy's section on
  children.

A person makes the final call on every answer and enters it in the
console; these notes only say what to look at.

## Shipping to TestFlight

The EAS project is `@k0kishima/blindfold-chess` (`extra.eas.projectId` in
`app.json`); the bundle identifier is `online.blindfoldchess.app`. EAS keeps
the build number and raises it on every build (`appVersionSource: remote` +
`autoIncrement`); the user-facing version is `version` in `app.json`. The app
uses no encryption beyond HTTPS, so `usesNonExemptEncryption: false` answers
App Store Connect's export-compliance question once for every build.

```bash
pnpm --filter mobile testflight                     # check, queue, print the build ID
pnpm --filter mobile testflight:status <ID> --watch # follow the build and the submission
```

`testflight` checks that HEAD is a pushed commit on main, that dependencies
are installed, that the open-source license list was generated from them
(otherwise run `pnpm bundle-licenses`, commit and push), that you are logged
in to EAS, and that the three variables above exist in the `production` environment, then runs
`eas build --platform ios --profile production --auto-submit` without waiting.
Pass `-- --any-branch` to build from another branch, and `--local` to build
on this Mac (below).

- **The first build is interactive.** Run
  `npx eas-cli build --platform ios --profile production --auto-submit` once
  in a terminal: it asks for your Apple ID and lets EAS create and keep the
  distribution certificate and provisioning profile (answer Yes to each), and
  the first submission creates the app record in App Store Connect. Later
  builds run non-interactively through `testflight`, which can only find
  that record through `ascAppId` in `eas.json`'s submit profile (the app's
  Apple ID under App Information in App Store Connect): without it the
  build still runs but `--auto-submit` schedules no submission.
- EAS uploads only files Git tracks, so the Stockfish engine (gitignored,
  copied from `node_modules`) is missing on the build machine. The
  `eas-build-post-install` script in `package.json` runs `copy-stockfish`
  there after dependencies are installed; keep it when renaming scripts.
- After App Store Connect finishes processing (10-30 minutes), add yourself to
  an internal testing group in TestFlight to install it. Internal testing
  needs no review.
- The build talks to the production Supabase and web app, so accounts made
  while testing are real production accounts.
- EAS's free plan allows a limited number of iOS builds per month
  (`npx eas-cli account:usage`). Check changes in the simulator before
  spending a build on them.
- **When the month's builds have run out**, `pnpm --filter mobile testflight
--local` runs the same checks, builds on this Mac and submits, waiting for
  both (7-15 minutes). The signing credentials, the `production` variables
  and the build number still come from EAS. It needs Xcode and fastlane
  (`fastlane --version` must start: Homebrew's fastlane on Ruby 4 lacks
  `bigdecimal`, `digest-crc`, `nkf`, `rbs` and `cgi`), and the keychain needs
  Apple's WWDR G3 intermediate certificate, without which EAS reports that the
  distribution certificate "hasn't been imported successfully". Its last line
  is the ipa's path; a failed submission is sent again with
  `npx eas-cli submit --platform ios --profile production --path <ipa>`.

## Versions and tags

Every version sent to App Store review gets an annotated tag
`mobile@<version>` (`version` in `app.json`) on the commit its build was made
from. A bug report carries only the version, so the tag is how that
version's code is found again; the web deploys continuously and is not
tagged.

- **One version, one commit.** A build with different contents that goes to
  review again, after a rejection too, raises `version` first (usually the
  patch). Builds for TestFlight alone may share a version and get no tag.
- **Tag the build's commit, not HEAD.** main may have moved on since the
  build. Once the submission is `FINISHED`, `testflight:status` prints
  `tag:` lines comparing the build's commit (`gitCommitHash` on EAS) with
  the tag: the `git tag` command to run when there is none, and a warning
  when the tag points at another commit (this build must not go to review).
- **The message has a fixed shape**, so `git tag -n20 -l 'mobile@*'` reads
  as a release list:

  ```
  mobile@1.1.0

  Platform: iOS
  Build: iOS 39 (EAS 8df91f5e-0e36-4c21-a1bc-2e8deb4fd0d9)
  Changes:
  - one line per main change
  - other builds of the same version that were not released, if any
  ```

- **Tagging late** (a version released without a tag): the store, not git or
  EAS, says which build was released. Take the build number attached to the
  released version from App Store Connect
  (`/v1/apps/<ascAppId>/appStoreVersions?include=build`), then find that
  `appBuildVersion` in `npx eas-cli build:list --platform ios
--app-version <version> --json` (run in `apps/mobile`) for its
  `gitCommitHash`. The highest build number is not necessarily the released
  one.
- What changed between two releases:
  `git log mobile@1.0.0..mobile@1.1.0 -- apps/mobile packages`

## Tech Stack

- Expo / React Native, Expo Router
- TypeScript
- Supabase Auth (session in SecureStore)
- i18next
- Vitest (Unit Testing)

The conventions no check enforces, and where each feature's design is
written down, are in [CLAUDE.md](CLAUDE.md).

## License

AGPL-3.0-only, like the rest of the repository. See [License](../../README.md#license) in the root README for what it covers and what it does not.
