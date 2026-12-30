# apps/mobile (Expo / React Native)

Expo Router app. Game logic comes from `@blindfold-chess/features`; the app
holds UI, navigation and storage. What follows is what no check enforces;
each feature's design is in the TSDoc of the code it describes (index at the
end).

## Rules no check enforces

- **Port the web's features, not its look.** Whatever reads as a web page on
  a phone — a header band, a centred modal, a grey underlined text link, a
  second exit beside the × — becomes the platform's own part or the usual app
  equivalent. The exceptions are home (the timeline's items are drawn as the
  web's home feed draws them, and the AI-game card over it has the parts of the
  web's) and a published game's card, drawn as the web's gallery draws it.
  Change each pair together (`FeedRow.tsx` and the web's
  `(home)/_components/FeedCard.tsx`; `VsAiCard.tsx` and the web's file of the
  same name; `SharedGameCard.tsx` and the web's `SharedGameListCard.tsx`).
- **Other members appear in thirteen places:** the leaderboards (each
  challenge board, `app/leaderboard/[module]/[key].tsx`, its top three in
  the sheet of a challenge's setup,
  `features/leaderboard/LeaderboardPreviewSection.tsx`, and the Exp
  ranking, `app/leaderboard/exp.tsx`), the puzzles and
  position-memory problems members submitted
  (`features/problem-list/ProblemCatalog.tsx`), the author line on a puzzle's or
  position-memory problem's page
  (`features/problem-author/use-problem-byline.tsx`) and the comments at
  its end (`features/problem-detail/ProblemDetailScreen.tsx`), with the edit
  history that opens from the page
  (`features/problem-history/ProblemHistoryScreen.tsx`), the comments
  under an announcement (`features/topic-comments/TopicComments.tsx`), the posts
  under a square or an opening with the replies to them (`app/topics/`:
  the newest posts, a topic's, a post's page; the posts a member wrote,
  `app/members/[username]/posts.tsx`; those the viewer liked,
  `app/liked.tsx`), the
  notifications (`features/notifications/MemberNotificationRow.tsx`: a
  follow, a like, a reply, a comment on the player's published game or
  post, a followed member's new post, or a comment, a like or an edit
  request on the player's chunk, a like on their problem, a comment under
  one, or patterns suggested for it,
  only of the kinds the app has a screen for), the published games, their
  list on the play tab, those the viewer liked (`app/liked.tsx`) and each
  game's page with the comments on it
  (`features/shared-games/SharedGamesList.tsx`, `app/play/shared/[id].tsx`,
  `features/shared-games/GameComments.tsx`), and a member's profile
  (`app/members/[username]/index.tsx`, with all their published games on
  `app/members/[username]/games.tsx`), which the other
  twelve open through `MemberLink` when a member is tapped (the chunk picker
  below only through the chunk's page), the chunks
  (`app/chunks/`: the list, a chunk's page with the comments on it, those
  the viewer liked, `app/liked.tsx`, and the edit requests for the viewer's
  own chunk, `app/chunks/[slug]/edit-requests.tsx`), the pattern suggestions
  for the viewer's own puzzle or position-memory problem
  (`features/problem-edit-requests/ProblemEditRequestsScreen.tsx`, with the
  chunks a suggestion picks from on the picker below), the chunks a puzzle
  or a position-memory problem being written can be tagged with
  (`features/position-compose/ChunkPicker.tsx`: title, board, status and the
  author's name, under the chunk list's rules; the description is sent but
  not drawn, and a button on each row opens the chunk's page), a member's
  article (`app/articles/[slug].tsx`, reached from the profile's article
  section, `features/articles/MemberArticlesSection.tsx`, from
  `app/members/[username]/articles.tsx` and from an `/articles/<slug>`
  link; the list of articles, `app/articles/index.tsx`, has the operator's
  only, which signed-out players read too), and the home timeline
  (`features/feed/FeedSection.tsx`: the posts, games, chunks, problems and
  articles above, each under its own list's rules, and a member's new place on a leaderboard or their arrival,
  which show only the member). The server sends another
  member's article only once the text check has passed its current title,
  excerpt and body, only by an author the app can name, never one the
  viewer has an open report on; the viewer's own published article comes
  unchecked to them alone (`self`, `checked: false`, shown "In review").
  Its body arrives as a block tree with the images and embeds already
  replaced by a notice and the links already turned into their text
  (`toMobileArticleBlocks` on the server, and `readArticleBlocks` with
  `member` in the app drops them once more), because neither an image nor
  a link's destination has a check; the operator's articles keep theirs. A
  chunk shows its author as the leaderboards do, plus its title and
  description, the position its author set up with the arrows and circles
  drawn on it (squares and one of four colours, no text), the likes' total
  and the problems and published games linked to it, each under
  its own list's rules; repertoires are not sent. The server sends another
  member's chunk only once the text check has passed its current title and
  description, only by an author the app can name, never one the viewer has
  an open report on; the viewer's own comes unchecked to them alone (`self`,
  `checked: false`, shown "In review"). A puzzle shows
  its author as the leaderboards do, plus its title, its description and the
  notes on its solution's moves, and a position-memory problem the same
  without the notes, under a chunk's rules: the text check, a
  nameable author, no block, no open report, the viewer's own marked "In
  review" in the list. A featured problem needs no check and is the only kind
  a signed-out player is sent. The edit history of either, open to whoever is
  sent the problem, always has the positions and the moves of each edit; an
  earlier title, description or note is sent only once the text check has
  passed that edit's text, under the conditions of the problem page's own
  text, and the history of the viewer's own problem always comes whole. It
  names no one (only the author can edit the content, and the page's author
  line names them) and has no "⋯" of its own: the one on that author line
  serves. An edit request shows its proposer
  as the leaderboards do, plus the title, the description and the reason they
  proposed, once the text check has passed the three, and only to the
  chunk's author (the proposer sees their own, nobody else sees any); one
  the author has an open report on, itself or its proposer, is not sent. A
  pattern suggestion for a problem is an edit request too, under the same
  rules, whose only text is the reason: the themes it proposes are the
  operator's terms, and its chunks are sent under the chunk list's rules,
  each a link to the chunk's page, one the viewer may not be shown only
  counted. All of it is drawn
  as plain text. The
  first two and a notification show the username, display name and avatar of
  `MobileLeaderboardPlayer` and nothing else; a comment shows its author the
  same way, plus its own text; a post under a square or an opening is sent
  and drawn under a comment's rules (the text check, plain text, the
  attachments), and under an opening adds the two ratings its author gave,
  numbers from 1 to 5; a published game shows its author the same
  way, plus its title and description and the game itself (moves, side,
  result, the engine and its Elo, the opening, the aid records, the likes'
  total). The server sends another member's game only once the text check
  has passed its title and description, only by an author the app can name
  (a game published without an account is never sent: its author could not
  be blocked), and never one the viewer has an open report on. The viewer's
  own game is in the play tab's list once the check has passed it, as
  anyone's is; before that it is only in their own published games (that
  list's own-games chip included), on
  their own profile and on its page, unchecked (`self`, `checked: false`, shown "In review"), so it
  does not look gone right after it is published. Its title and description
  are drawn as plain text, as a comment is. Each is checked
  when it is written; the server
  sends an avatar only once its image check at upload passed it, and the line
  draws a placeholder otherwise (`MemberAvatar`). Another member's comment
  under an announcement is sent only once the server's text check has passed
  its text (up to ten minutes after it is written or edited; the viewer's
  own comments come back at once, `checked: false`, shown "In review"); of
  its attachments only a validated position and a game's starting position
  and moves are sent (`features/post-attachments/PostAttachmentView.tsx`),
  never a caption, a PGN's headers or comments, an image, a video or an
  embed. A comment
  on a published game is checked right after it is written or edited, and
  waits for the periodic job (up to ten minutes) only when that check
  failed; other members get it once the check has passed it, while the
  viewer's own comes unchecked to them alone (`self`, `checked: false`,
  shown "In review"). Either comment is drawn as plain text: no Markdown, no
  link detection, so an address a member wrote cannot be tapped (a line of
  moves legal in the published game can, `GameCommentBody`: it opens a board
  inside the app). The profile
  adds
  the bio (sent once the text check has passed its current text, drawn as
  plain text), the flair (one emoji of the allow-list, `isAllowedFlair`), the
  country, the highest rank and the member's published games, under the same
  rules as the list on the play tab. No linked accounts: their names have no
  check, and the app stores accept another user's content in an app only
  where it is filtered. A screen that shows another member
  (1) is closed to signed-out players, who can neither report nor block (a page that is itself public
  asks for its member apart, with the token, and shows none without), (2)
  reads through an endpoint that drops the viewer's blocks
  (`getBlockedUserIds`), and (3) leads to Report and Block
  (`PlayerActionsSheet`). Their "⋯" is in nine places only: beside the name
  on a member's profile (the report names the member), on another member's
  comment under an announcement or on a published game (it names the
  comment; Block, its author), on another member's post under a square or
  an opening, in every list of posts and on its page (the home timeline
  has no "⋯" at all: each item opens the page that has it), and on each
  reply to it (it names the post or the reply; Block, its author), on
  the author line of a published game's
  page (it names the game; Block, its author), and on the author line of a
  member's article (it names the article; Block, its author), on the author
  line of a chunk's page (it names the chunk; Block, its author), on the
  author line of a puzzle's or a position-memory problem's page (it names the
  problem; Block, its author), on each
  comment under a chunk or a problem, as under an announcement, and on the proposer line
  of an edit request, a chunk's or a problem's (it names the request; Block, its proposer). A ranking row, a row of the lists of problems, a
  row of a list of games and a notification's row have no
  "⋯": they show the name and avatar (a game's or a problem's row, its title and
  description too), and tapping the name opens the profile, or the row the
  page of the game or the problem, where the entry is. A line that shows only a member needs no
  entry of its own, since the profile's report has the same target; what a
  member wrote keeps one, so that the report names it, the moderators get
  its text and it leaves the reporter's screen. A block is lifted from the
  blocked members list on My Page, and the list under a ranking carries the
  contact link. A new field or
  surface starts in the table of `apps/web/docs/moderation-runbook.md`
  ("What the mobile app shows of other members"), not in the app.
  Everything else the app shows is the player's own or operator-curated
  (featured puzzles and position-memory problems, public announcements; a
  like carries only the viewer's own like and the total). The app writes
  comments and replies under an announcement, a chunk or a problem, text only, through the web's
  own create path, and edits, deletes and likes them through the web's own
  too (`features/topic-comments/TopicCommentComposerSheet.tsx`); posting
  attachments stays on the web. Posts under a square or an opening are
  written the same way, with who may reply and an opening's ratings
  (`features/topics/TopicPostComposerSheet.tsx`); the board the squares are
  chosen from and the openings are open to signed-out players, the posts
  are not. A published game's comments are written in
  the app too (`features/shared-games/CommentComposer.tsx`). Chunks are
  written, edited, published and deleted in the app
  (`features/chunks/ChunkForm.tsx`), and edit requests sent, withdrawn,
  accepted and rejected, all through the web's own cores, so the rules are
  the web's (a published chunk is locked; a slug changes only before that).
  An edit that did not touch the arrows and circles sends none, and the
  server keeps the stored ones. Pattern suggestions for a puzzle or a
  position-memory problem are sent, withdrawn, accepted and rejected in the
  app as well (`features/problem-edit-requests/`), through the web's own
  core. Puzzles and position-memory problems are drafted and
  published in the app (`features/position-compose/`); a published one is
  edited and deleted from its own page, the edit on one screen that opens
  the position and the solution by themselves, without making a draft.
  Whatever the viewer published has Edit and Delete under the "⋯" of the
  author line on its page (`components/OwnContentMenu.tsx`), where another member's has Report and
  Block, never as buttons of the page. A member the
  web lets write articles writes theirs in the app too, as a small Markdown
  (`features/articles/ArticleEditor.tsx`): text only, since the app has no
  upload for an article's image, and through the web's own create, save,
  publish and delete, so what other members see of it does not change.
- **Never push a root-stack screen from inside a modal.** On iOS it opens
  under the modal, out of sight, and the modal's next close lands on it.
  Close first: `useOpenRootScreen` for parts drawn both on root-stack screens
  and in the `(session)` modal, `useCloseSession().closeAndPush` inside it. A
  page that leads on to other screens is therefore pushed on the root stack,
  never a modal.
- **Ask first only what Undo cannot take back** (quitting a timed run, a
  puzzle's × after a move, resigning, deleting the account). An undoable
  action runs at once and its notice carries Undo, as the HIG asks. A
  confirmation that stays says what it costs (a take-back is logged).
- **The look is flat.** Screens sit on `colors.page`; a panel is white, 1px
  `panelBorder`, no shadow (`colors.background` is the sunken fill inside
  it). `primary` (blue, a softer one in dark) is only the main action
  and progress fills; text the player taps is `linkPrimary`, blue in both; a
  pressed control changes only its fill. Reasons: TSDoc of
  `theme/surface.ts`.
- **One component per recurring part, its rules in its TSDoc:** `DoneMark`,
  `FilterChips`, `BottomSheet`, `BottomBar`, `Snackbar`, `AnswerPair`,
  `CoordinateInput`, `useMoveInput` + `MoveInputDock` (a screen's move
  input, keypad and voice, from `features/move-input`), `ButtonInput` (the
  SAN keys in help illustrations and the keypad practice, not a screen's
  input), `StaticBoard`, `UnreadDot`, `ProgressBar`, `ProblemDetailsList`,
  `PracticeSetupScreen`, `PracticeResultScreen`, `PagedSheet` (every help),
  `FloatingActionButton` (the one thing a list lets the player add),
  `HeaderTapGuard` (around a button in the native header that is neither
  `HeaderIconButton` nor `CloseIconButton`),
  `FormError` (a form's error that no one field owns), `SearchField` (a
  search box, with its clear button on both platforms), `LoadMoreRow` (the
  end of a list read a page at a time), `LoadFailedRow` (a list that could not
  be read). Use it; don't draw
  your own. For move input `ban/move-input` keeps screens from importing
  `ButtonInput`, the voice hooks or the dock's modules: a fix to an input
  method then reaches every screen, and voice cannot drift per screen.
- **Loading never moves the layout.** Content that arrives late holds its
  room from the first frame with a skeleton of its own shape
  (`components/Skeleton.tsx`): never a spinner or "Loading…" row it later
  replaces, never nothing it later pushes into. A centred spinner is only for
  a detail page whose whole body is the content. Public reads a returning
  player has seen draw from their last answer (`lib/cached-resource.ts`).
- **An action that ends by leaving says what it did** on the screen it lands
  on: post a `ScreenNoticeKind` to `navigation/screen-notice.ts`, and close
  onto a screen that renders `ScreenNoticeSnackbar` (a notice nobody takes
  within 3 s is dropped).
- **Touch targets** are at least 44pt (iOS) / 48dp (Android) (`touchTarget`,
  `controlSize` in `theme/index.ts`), as minimums that grow with wrapped or
  scaled labels, never fixed heights. Controls side by side (chips, pills, a
  strip of squares) reach it by drawn size plus spacing, not by `hitSlop`
  toward a neighbour, which would overlap its target.
- **System text size:** reading text scales without limit — wrap it and size
  its box with `minHeight` / `minWidth`, never a fixed `height` / `width`.
  Text drawn on board squares takes `allowFontScaling={false}`; text that
  must stay inside a fixed grid or badge caps with `maxFontSizeMultiplier`
  (about 1.3–1.5).
- **Leaving the app is one mark:** every control that opens a browser
  (`lib/web-pages.ts`, which also opens other sites) carries
  `EXTERNAL_LINK_ICON` — `ListRow`'s `accessory="external"`, a button's
  `icon` (its `trailingIcon` when `icon` is a site's logo),
  `ExternalTextLink` in running text — and a control that opens an
  app screen never does.
- **A `t()` key built from a variable gets a comment listing every full key
  it produces**, so a grep for a key finds its call site
  (`navigation/module-stack-screens.tsx` is the model).
- **Content copied from the web is generated, and nothing checks it is
  current.** After the web's source changes, re-run the copy:
  `python3 scripts/port-help-texts.py` for the keys it writes under
  `moduleHelp.*`, `recall.*`, `account.*` and `puzzle.*` (the dictionaries
  are JSON and cannot say so; app-only keys beside them are hand-edited), and
  `pnpm bundle-glossary` / `bundle-learn-content` / `bundle-guides` for
  `src/features/*/generated/`.

## Looking at a screen: browser first, simulator when native

The iOS Simulator is slow to boot and weighs on the machine, so check a
change in the browser first when what it touches is the page itself:
copy, spacing, order, wrapping in another language, the dark palette, the
steps of a flow. Start `mobile-web` from `.claude/launch.json` (Expo's web
server, reloading on save) and look at it at a phone-sized viewport
(375–390 pt wide).

The browser shows a stand-in, not the app, for what the OS draws or does:
the tab bar, sheets (`BottomSheet.web.tsx`), headers and the back gesture,
safe areas, the system text size, haptics, the engine's WebView, sign-in
with Apple or Google, and anything else behind a `Platform.OS` branch or a
`.web.tsx` file. A change to one of those, or a bug reported on a device,
is checked on the simulator (or a device). When it is unclear which side a
change falls on, the browser is the first look and the simulator the last.

Don't fix what is wrong only on the web unless it stops the page drawing:
the web is a preview, not a platform players use. What stops it drawing
fails `web-smoke` (`scripts/web-smoke.ts`), which `check:*` runs; give
the native-only module a `.web.tsx` stand-in or leave it out on the web.

## Expo SDK upgrades

TypeScript 7 works here only because `@expo/cli` (SDK 58+) no longer calls
the TypeScript JS API, which TS7's package does not ship; up to SDK 54
`expo start` died with `Cannot read properties of undefined (reading
'getCurrentDirectory')`. `tsc` cannot catch a regression: after an upgrade
run `expo export --platform ios --platform android`, and re-check
`NativeTabs`' props (unstable API). `expo.install.exclude` keeps
`typescript`, `react`, `react-dom` on the workspace versions; React must
match `packages/features` or Metro bundles two copies.

## Where things are written down

Paths are under `src/` unless they start with `apps/` or `scripts/`.

- Navigation (tabs, root stack, the `(session)` modal): `RootStack` in
  `app/_layout.tsx`, then `app/(tabs)/_layout.tsx` and
  `navigation/use-close-session.ts`
- The home timeline (a member's home; what anyone else's shows instead):
  `app/(tabs)/(home)/index.tsx`, then `features/feed/` (`use-feed.ts` when it
  is read and why it is not kept on the device, `FeedRow.tsx` how each kind is
  drawn); the server side `apps/web/src/lib/mobile-api/feed.ts`
- Practice modules, and adding one: `MOBILE_PRACTICE_MODULES` in
  `navigation/practice-modules.ts`; the catalogue and its rank filter:
  `app/(tabs)/practice/index.tsx`
- Setup and result screens: `components/PracticeSetupScreen.tsx`,
  `components/PracticeResultScreen.tsx`
- Wide windows (tablets, split screens, iPad windows):
  `layout/content-width.ts`, then `layout/layout-class.ts` (compact or
  regular) and `layout/session-arrangement.ts`; two-column collections:
  `components/CollectionGrid.tsx`; a session's board beside its controls:
  `components/SessionPanes.tsx`; sheets: `components/BottomSheet.tsx`
- Server access: data only through `/api/mobile/v1/*` (`callMobileApi` in
  `auth/api-client.ts`); Supabase is auth only (`auth/supabase-client.ts`);
  the server side is `apps/web/src/lib/mobile-api/`
- Account screens: `app/(account)/_layout.tsx`; the sign-up offer:
  `features/account/sign-up-offer.ts`
- The dojo: `features/dojo/use-dojo-journey.ts`, then `progress-sync.ts` and
  `progress-store.ts`
- Recorded challenges: `features/challenge/useChallengeAttempt.ts`
- A screen's move input (keypad, voice, and switching between them):
  `features/move-input/useMoveInput.ts`
- Leaderboards, reporting and blocking: `app/leaderboard/[module]/[key].tsx`,
  `app/leaderboard/exp.tsx`, their rows' `features/leaderboard/RankedPlayerRow.tsx`
  (a name opens the profile, which has Report and Block),
  `features/moderation/PlayerActionsSheet.tsx`; the server side
  `apps/web/src/lib/mobile-api/leaderboard.ts` and `exp-leaderboard.ts`
- The puzzles and position-memory problems members submitted:
  `app/practice/puzzle/index.tsx`, `app/practice/position-memory/index.tsx`,
  `features/problem-list/ProblemCatalog.tsx`; the server side
  `apps/web/src/lib/mobile-api/problem-catalog.ts` and `offered-problem.ts`
- A problem's author: `features/problem-author/use-problem-byline.tsx`;
  the server side `apps/web/src/lib/mobile-api/problem-author.ts`
- Pattern suggestions for a problem (the edit requests that propose themes
  and chunks): `features/problem-edit-requests/` (`ProblemSuggestRow.tsx`
  the way in for another member, `OwnProblemSection.tsx` the author's,
  `ProblemSuggestScreen.tsx` the form, `suggestion-draft.ts` what is chosen
  between the form and its pickers, `ProblemEditRequestsScreen.tsx` the
  list); the card and the confirmation shared with a chunk's edit requests:
  `features/edit-requests/`; the server side
  `apps/web/src/lib/mobile-api/position-edit-requests.ts`, over the web's
  core in `apps/web/src/lib/position-edit-requests/mutations.ts`, and the
  text check of the reason
  `apps/web/src/lib/content/check-unchecked-position-edit-request-texts.ts`
- A problem's edit history: `features/problem-history/ProblemHistoryScreen.tsx`,
  the way in `features/problem-detail/ProblemDetailScreen.tsx`; the server
  side `apps/web/src/lib/mobile-api/problem-history.ts`, and the text check
  of the earlier texts
  `apps/web/src/lib/content/check-unchecked-problem-revision-texts.ts`
- A member's profile: `app/members/[username]/index.tsx`, opened through
  `features/members/MemberLink.tsx`; their published games:
  `features/members/MemberGamesSection.tsx` (the newest three) and
  `app/members/[username]/games.tsx` (all); the Follow button:
  `features/members/MemberFollowButton.tsx` and `use-member-follow.ts`; the
  server side `apps/web/src/lib/mobile-api/member-profile.ts` and
  `shared-games.ts`, and for the follow `apps/web/src/lib/social/follow-write.ts`
- Articles (the operator's for everyone, a member's for members):
  `app/articles/index.tsx`, `app/articles/[slug].tsx`,
  `features/articles/load-article.ts` (which of the two endpoints a slug is
  asked from) and `ArticleBody.tsx`; the blocks are drawn by
  `MarkdownBlocks` of `features/learn/MarkdownView.tsx`; the server side
  `apps/web/src/lib/mobile-api/articles.ts`, `member-articles.ts` and
  `article-blocks.ts` (its TSDoc says why the editor's document becomes a
  block tree on the server). Not the bundled lessons of `app/learn/`
- Writing an article (the member's own list, the editor):
  `app/my-articles/index.tsx`, `features/articles/ArticleEditor.tsx`,
  `article-markdown.ts` (the Markdown the body is written in, and when an
  article's body cannot be edited in the app) and `own-articles-api.ts`;
  the server side `apps/web/src/lib/mobile-api/own-articles.ts` and
  `article-draft-blocks.ts`, over the `...ForUser` functions of
  `apps/web/src/lib/articles/member-article-mutations.ts`
- Notifications, and which kinds reach the app: `app/notifications.tsx`
  (two tabs, what is addressed to the player and the announcements; the
  announcements alone when signed out),
  `features/notifications/notifications-api.ts`; the announcements' tab:
  `features/announcements/AnnouncementListSection.tsx` with the unread dots
  of `features/notifications/use-unread-announcements.ts`; the server side
  `apps/web/src/lib/mobile-api/notifications.ts`
- A topic's comments (an announcement's, a chunk's, a problem's, and the
  replies under a post of a square or an opening): `features/topic-comments/TopicComments.tsx` with
  `TopicCommentOverlays.tsx` (its TSDoc has the wiring) and
  `topic-comments-api.ts` (each other member's comment has a "⋯" for
  Report and Block, `features/moderation/PlayerActionsSheet.tsx`); the
  server side `apps/web/src/lib/mobile-api/topic-comments.ts`,
  `topic-comment-write.ts` and `topic-comment-routes.ts` (an announcement's
  topic: `announcement-comments.ts`, a problem's: `problem-comments.ts`), and the
  text check that decides which comments exist for it,
  `apps/web/src/lib/content/text-check.ts`
- Topics, the posts under squares and openings: `app/topics/index.tsx`
  (the newest posts, the board, the openings), `app/topics/squares/[square].tsx`,
  `app/topics/openings/[slug].tsx`, `app/topics/posts/[postId].tsx`;
  the lists' parts `features/topics/TopicPostsList.tsx` (its TSDoc has the
  wiring) and `TopicPostsSection.tsx`, the sheet that writes
  `TopicPostComposerSheet.tsx`, the calls `topics-api.ts`; the server side
  `apps/web/src/lib/mobile-api/topic-posts.ts` and `topic-post-write.ts`
- Published games (the play tab's second side, a game's page, the viewer's
  own): `features/shared-games/SharedGamesList.tsx`, `app/play/shared/[id].tsx`,
  `features/shared-games/shared-games-api.ts`; publishing one:
  `features/shared-games/publish-api.ts`; the server side
  `apps/web/src/lib/mobile-api/shared-games.ts`
- What the viewer has published (My Page's section, their puzzles and
  position-memory problems): `features/own-problems/PublishedSection.tsx`,
  `OwnProblemsList.tsx`; the server side
  `apps/web/src/lib/mobile-api/own-problems.ts` and `offered-problem.ts`
- Writing a puzzle or a position-memory problem (the steps, the drafts):
  `features/position-compose/compose-kinds.ts` (what differs between the two),
  `CreateProblemButton.tsx` (a problem list's "+"),
  `ComposePositionScreen.tsx`, then `compose-session.ts` (the problem being
  written, its automatic saving and publishing), `EditProblemScreen.tsx`
  and `edit-session.ts` (a published one being edited), and
  `DraftsScreen.tsx`; the way in to editing and deleting a published one, `features/own-problems/OwnProblemMenu.tsx`;
  the puzzle's solution step, `app/practice/puzzle/compose/solution.tsx` with
  `features/puzzle-compose/`; the
  server side `apps/web/src/lib/position-drafts/`, for a published problem
  `apps/web/src/lib/mobile-api/problem-writes.ts`, and for the themes and
  chunks it is tagged with `apps/web/src/lib/mobile-api/position-tags.ts`
  (the two pickers, `ThemePicker.tsx` and `ChunkPicker.tsx`, also choose
  what a pattern suggestion adds)
- What the viewer has liked: `app/liked.tsx`, `features/liked/liked-api.ts`;
  the server side `apps/web/src/lib/mobile-api/liked.ts` and, for the games,
  `shared-games.ts`. The list itself, shared with the viewer's own problems:
  `features/problem-list/`
- Chunks (the list, whose "+" writes one, a chunk's page, edit requests):
  `app/chunks/`, `features/chunks/chunks-api.ts`, `ChunkForm.tsx`,
  `ChunkBoardEditor.tsx` (the form's board, where the arrows and circles are
  drawn) and `ChunkBoard.tsx` (the board of a page); the server side
  `apps/web/src/lib/mobile-api/chunks.ts`, `chunk-writes.ts` and
  `chunk-edit-requests.ts`, over the web's cores in
  `apps/web/src/lib/db/user-chunk-mutations.ts` and
  `apps/web/src/lib/chunk-edit-requests/mutations.ts`
- AI games kept on the device and their rank evidence:
  `features/game-history/game-history.ts`,
  `features/ai-game/lib/rank-evidence.ts`
- Onboarding: `screens/OnboardingScreen.tsx`
- Settings: `lib/game-preferences/GamePreferencesProvider.tsx` (global, and
  the AI game's per-game override); per module
  `lib/persistent-settings/useAsyncStorageSettings.ts`
- i18n: `i18n/index.ts`
- Content copied from the web: the headers of `scripts/bundle-*.ts` and
  `scripts/port-help-texts.py`
- Running, building, looking at screens in a browser: `apps/mobile/README.md`;
  the web export's smoke check: `scripts/web-smoke.ts`
