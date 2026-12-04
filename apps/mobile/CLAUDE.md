# apps/mobile (Expo / React Native)

Expo Router app. Game logic comes from `@blindfold-chess/features`; the app
holds UI, navigation and storage. The per-module screens and hooks live in
`src/features/<module>/`, shared widgets in `src/components/`, navigation
helpers in `src/navigation/`, the theme in `src/theme/`.

The app follows the web's features but not its look: what reads as a web
page on a phone (a header band, a centred modal, grey underlined links) is
replaced by the platform's own parts or their common app equivalents.

## Navigation: tabs, a root stack, a session modal

`src/app/_layout.tsx` is the root native stack:

- `(tabs)` — the bottom tabs (`(tabs)/_layout.tsx`): Home, Dojo, Play,
  Practice, Learn, drawn by the OS through expo-router's `NativeTabs`
  (`expo-router/native-tabs`; on iOS 26 the floating Liquid Glass
  bar that shrinks on scroll, Material 3 on Android). Icons are SF Symbols on
  iOS and Material Community Icons (via `VectorIcon`) on Android, named once
  in `navigation/tab-icons.ts`; a screen that stands for a tab (onboarding's
  slides) draws the same picture with `expo-symbols`' `SymbolView`,
  a native module, so adding or upgrading it needs a new native build. Play sits
  in the middle and is the only way into an AI game (home has no game
  card); its badge counts the games in progress (`useInProgressGameCount`,
  re-read after every write to the saved games), grey rather than the OS's
  alert red. Each tab is a stack with only its entry screen (`TabStack` in
  `navigation/stack-options.tsx`, left-aligned 22pt title; on iOS 26
  without the glass capsule behind the title, and with the hairline under
  the header that pushed screens leave out). The tabs layout
  is also the onboarding gate: `/` is the home tab, and a first launch is
  redirected to `/onboarding`. `NativeTabs` is unstable API: re-check its
  props whenever the Expo SDK changes. Five is the iOS bar's limit before it
  folds the rest into "More", so Settings is not a tab: the person icon in
  the home header (`TabStack`'s `headerRight`) pushes mypage
  (`mypage.tsx`), and settings (`settings.tsx`) and Help & About
  (`about.tsx`: the tutorial replay, the contact and legal pages, and the
  native licenses screen `licenses/`; the web's FAQ is not linked: each of
  its answers is said where the question comes up — the Exp card's and
  level bar's "?" (`ExpHelpSheet`), the AI-game setup's "?" (the engine),
  and the light bulb an AI game shows after repeated ambiguous moves
  (`AmbiguousMoveHint`)) are rows there. Settings keeps only what the player sets.
- Detail screens are pushed on the root stack, above the tabs, so the tab
  bar hides on them: each module's setup at `practice/<route>/index.tsx`
  (URL `/practice/<route>`), the AI-game setup at `play/ai-game`, the saved
  games at `play/games`, learn articles at `learn/[slug]`, a dojo rank at
  `dojo/ranks/[slug]`, its guide at `dojo/guides/[rank]`, its exam at
  `dojo/exams/[rank]` and its requirements at `dojo/requirements/[rank]`.
  The account's pages are detail screens too: `mypage`, `settings`, `about`,
  `records` (My Records), `records-results` and `ranks`.
- **Modal or push:** a modal is for a task that ends where it was opened
  (sign-in, a session); a page that leads on to other screens is pushed.
  A root-stack screen pushed from inside a modal opens under the modal on
  iOS, so a modal can only reach one by closing first, which loses the way
  back. That is why the account's pages left the account modal: My Records'
  Take the Challenge now pushes the setup and back returns to My Records
  (or, when that setup is right underneath, goes back to it instead of
  stacking a copy: `routeBelow`, `navigation/route-below.ts`). Either way
  the setup opens on the key My Records is filtered by (coordinate quiz's
  `orientation`, legal moves' `piece`: `challengeKeyParams`), pushed as a
  param or set on the setup underneath; the setup writes it into its saved
  settings and clears it (`useSettingParam`, `lib/use-setting-param.ts`).
  A rank requirement's row opens its setup the same way, on the key the
  requirement names (legal moves' bishop, route planner's knight:
  `requirementTarget`), not on the piece practised last. A link
  from inside a modal to a pushed page closes the modal and then pushes:
  `useOpenRootScreen` (`navigation/use-open-root-screen.ts`) does it for
  parts drawn both on root-stack screens and in the session modal (the
  related-articles rows, a result's "View My Records"). A session's "play
  again" lands on its setup even when the session was opened from
  elsewhere (a resumed AI game: `useCloseSession`'s `closeOnto`), and a
  first sign-in resets the account modal to username setup alone, so it
  has the × and no way back into the sign-in screens.
- `(session)` — timed sessions, results and training runs
  (`(session)/practice/<route>/{session,result,training}.tsx`,
  `(session)/play/ai-game/*`), presented as one `fullScreenModal`. A full
  screen modal has no swipe-to-dismiss, so a timed run cannot be abandoned by
  an edge swipe; every screen in it closes it with `useCloseSession`
  (`navigation/use-close-session.ts`, which pops the modal off the root stack
  and falls back to an href when nothing is underneath; "back to menu"
  pops the setup too, landing wherever the setup was opened from, and an
  exam run's result leaves it out). The root layout's
  `unstable_settings.initialRouteName` keeps the tabs under every screen, so
  one opened straight from a link still has a back button. Session → result is
  a `router.replace` inside the modal. A module with `sessionHeader`
  (`navigation/practice-modules.ts`; every practice module now) gives its
  session a stack header like its result and training screens: the
  module's name and the ×. A timed challenge renders `PracticeSessionScreen`
  with `headerShown`: the hearts and the clock in a row of their own below.
  The × is the only way out: the web's Quit link under the score is not
  ported, nor training's End (the training ×, `PracticeTrainingScreen`,
  ends the run and says so), since a second exit drawn as a grey text link
  read as a web page. An action that is part of answering (training's
  Skip, the FEN drill's Skip) is a button in the answer area instead. With `countdownInBody` the countdown
  stands inside the body (over the board, or where the square will appear)
  instead of covering the screen. The free-play modules (knight tour,
  algebraic notation, FEN, position memory, recall, puzzle) have no clock or
  hearts, so they take the header from the flag alone and stack their own
  `ScrollView` and `BottomBar` under it. Timed sessions ask before leaving.
  Screens without a stack header (the AI game, the challenge gate) draw the
  × with `SessionTopBar`.

Screen titles and options are registered in the layouts, not in the
screens: `moduleSetupScreens` / `moduleSessionScreens`
(`navigation/module-stack-screens.tsx`) generate them for every module in
`navigation/module-routes.ts`, and `useStackScreenOptions` holds the shared
header style (page-coloured, no hairline, chevron-only back).

## UI parts

- **The look is flat** (the tokens are in `theme/surface.ts`, merged into
  `useTheme().colors`): the ground of every screen is `colors.page`, white.
  A panel (card, list, bottom bar, the dojo's stage cells) is white with a
  1px `panelBorder` and no shadow; rows inside it are split by
  `rowSeparator`. `colors.background` is not the page: it is the sunken
  fill laid inside a panel (a field, a track). Blue (`primary`) is for the
  main action — the primary button and text actions — and for the fill of
  every progress bar (run progress, level, EXP), while headers and tabs are
  ink. While pressed, a control changes only its fill
  (`primaryPressed`, `muted`, a belt's `tintPressed`), never its position,
  size or opacity. Colours always come from `useTheme().colors`; a screen
  never writes a hex.
- **Lists and settings** use `ListSection` / `ListRow` / `ListIcon`
  (`components/List.tsx`, the inset-grouped list), `SelectRow` (shows the
  value; picks a new one in a bottom sheet) and `SwitchRow` (platform switch)
  from `components/SettingRows.tsx`. Tab entry screens scroll in
  `TabScrollView` (automatic content insets, so the floating tab bar does not
  cover the last row).
- **Swipe to delete** is the saved games' rows only (`GameRow`): swiped
  left, a row uncovers a red Delete that deletes at once, beside the
  press-and-hold that deletes at once too and is the screen readers' way in,
  and the saved game's page Delete. None asks first: the "Game deleted"
  notice carries Undo (`restoreSavedGame`, back to the game's place in the
  list), and the HIG says to keep alerts off common, undoable actions.
  **Confirmations in general:** ask only before what Undo cannot take back
  (quitting a timed run, a puzzle's × once a move is made, resigning,
  deleting the account); a button is `destructive` only when it destroys
  data (not sign-out, not ending a knight tour, which shows its result).
  A confirmation that stays says what it costs: the AI game's take-back is
  kept in the operation log, and recall's "Auto-fill All" counts as missed
  in the recall rate. The swipe is `react-native-gesture-handler`'s
  `ReanimatedSwipeable`, which needs `GestureHandlerRootView` at the root
  layout; the library is a native module, so adding or upgrading it needs a
  new native build.
- List values move below the title on narrow screens or when system text is
  enlarged. Switch rows expose one labelled switch to accessibility services;
  their nested native switch is visual only for hit testing and reading.
- **Done is one mark:** `DoneMark` (`components/DoneMark.tsx`), a white
  check in a green circle — `"md"` in a row's `trailing`, `"sm"` beside a
  line of text. Never a bare "✓" or a green `checkmark` icon of its own; a
  plain check stays only for what is not "done" (a selected row, a valid
  input).
- **Filters over a list** are `FilterChips` (`components/FilterChips.tsx`):
  one row of single-choice pill chips (36pt drawn, 44pt on iOS / 48dp on Android to touch; the one
  on filled in `primary`) that runs to the screen's edges and scrolls
  sideways when it outgrows the screen, with "All" as a chip of its own.
  They are not `SelectableChip`s, which are the settings pickers.
- **Half modals:** `BottomSheet` (`components/BottomSheet.tsx`) for option
  lists, help and pickers inside a screen — it works inside the session
  modal and sizes to its content. It is the platform's own sheet
  (`@expo/ui`: SwiftUI `.sheet` on iOS, Material 3 on Android), so dragging,
  flinging, the backdrop and the grabber are the OS's; never rebuild them
  with `Modal` + `PanResponder`. `@expo/ui` is a native module: adding or
  upgrading it needs a new native build, not just a Metro reload. The
  account modal is an iOS card modal rather than a sheet, and the OS gives
  a grabber only to form sheets, so its layout draws one (`ModalGrabber`):
  every surface that closes on a drag down shows the bar.
  The help spotlight (`features/help/spotlight/`) has one scrim, mounted at
  the root layout and drawn under the sheet; the OS's backdrop is left as
  it is, since it blocks touches and keeps screen readers in the sheet. A
  screen registers a part with `useSpotlightTarget` and a page points at
  it with `SheetPage.spotlight`. Only the diagonal quiz's setup registers
  any today (`spotlightHelp`), and screens inside `(session)` cannot be
  reached yet.
- **Setup screens** take the web's sections, above the app's own
  two-button footer, as grouped panels (`ListSection`) rather than the web's
  underlined headings: `HowToPlaySection` (the `moduleHelp` how-to-play text
  over the module's demo), then "Game Settings" when the challenge has any
  (board orientation as the web's swatches, `BoardOrientationSelector`;
  the piece to drill as the web's piece buttons, `PieceSelector`), then the
  web's "Required Knowledge" / "Related Articles" as one row per article into
  the learn screen (`PracticeArticlesSection`, which looks up both the
  articles and the heading in `@blindfold-chess/features/practice-articles`'s
  table by the module's menuType, and by the setting's variant where a
  setting picks the subject — the heading is whichever of the two the
  web's page uses, and there is no free-text title, so a screen cannot
  drift to a third name; the piece drawn in a row's icon comes from
  `ARTICLE_PIECES`, `features/learn/article-pieces.ts`), then the
  sign-in row (`ChallengeRulesNote`). The setup should fit on one screen
  above its footer, so its articles are a row or two: where a setting picks
  the subject, only that subject's articles show (legal moves and route
  planner follow the selected piece; legal moves' random keeps all four),
  and a module may link an article the web's page does not (diagonal quiz)
  or leave out one the web lists (coordinate quiz's algebraic notation). The demo is the web's picture, but it
  plays the answer on a loop (`useDemoAnswerLoop`, one beat for every
  module). The header names the module, as the web page's title does.
  That is the challenge modules' shape (coordinate quiz, legal moves, board
  symmetry, square colors, diagonal quiz, route planner, quadrants).
  Quadrants is a challenge that is never recorded, so in place of the
  sign-in row it says so. A free-play module (no challenge, no training)
  has the web's shorter setup: its description or settings
  (`ListSection`), the related articles (`PracticeArticlesSection`, under
  whichever heading the table gives the module), and a
  single Start in the `BottomBar` — no demo and no sign-in row. Algebraic
  notation is the exception: its web setup is one line that does not say
  what a question looks like, so it takes the challenge modules'
  how-to-play section, the app's own text (`algebraicNotation.setup`, since
  the web has none to generate `moduleHelp` from) over the session's first
  question shrunk (`HowToPlayDemo`: a still small board after the move,
  its squares marked, over the four choices, the right one ringed in green
  on the loop; a board replaying the move beside that loop flickered). Its session lays the
  question out the same way, board capped to the screen's height and the
  choices in two columns, with Next pinned in a `BottomBar`: the web's
  stack of full-width choices with the explanation and Next under them ran
  past a phone's screen, so a tap only recoloured a choice. An answer
  scrolls the body to the verdict and explanation. The board waits under
  the web's play overlay (`BoardPlayOverlay`, shared with the puzzle
  result's `SolutionReplay`) and plays the move only when pressed, with a
  Replay link under it: played on arrival, the move was over before the
  player had seen which piece it was about. Its result is laid out as a
  challenge's, though the web's is a big score and a percentage: the
  accuracy bar with its stat line (`PracticeStatsResultCard`,
  `hideAverageTime`, since the quiz is untimed), then each question's
  position, choices and explanation in `ProblemDetailsList`. Recall
  starts from its PGN box and colour picker; puzzles from the list, then a
  detail page `practice/puzzle/[id]` on the root stack (title set by the
  screen's own `<Stack.Screen options>`). A puzzle result's Try Again closes
  back to that detail page and Back to List `dismissTo`s the list, or, when
  the puzzle was opened without it (home's daily puzzle), puts the list in
  the puzzle's place. Position memory has the same shape and no setup form:
  its screen is the list of featured problems (`FeaturedPositionsSection`,
  the puzzle list's `BoardThumb` rows), a detail page
  `practice/position-memory/[id]` laid out as a puzzle's (the memorising
  time and the display mode — the board, or the piece list as text — are
  set there and kept for the next problem and a puzzle's "Memorize only"),
  and a result whose footer is the puzzle's, Back to
  List and Try Again side by side in `ModeButtonRow` like every other
  practice result (`PracticeResultScreen`'s `featuredProblem` exits). A position-memory run
  is always one problem, wherever it is opened from (that page, a guide, an
  AI game, a dojo exam, a puzzle's page): the web's multi-problem session over its presets
  or the player's FENs is not ported, and Submit goes straight to the
  result. With one problem the web's skip and quit links were one act, so
  the session has neither: the header's × quits, and under Submit sit
  "View Again" (not on a game's position, which is never shown first) and
  "Show Answer" (not in a dojo exam, as the puzzle's exam) as buttons.
  A FEN run is one problem too, for the same reason: its setup picks one
  built-in problem (a single-choice list) or one FEN of the player's own,
  with no problem count or shuffle, Submit or Skip goes straight to the
  result, and the result is position memory's (`ProblemRecreationSections`).
  Its FEN is pinned under the header, outside the `ScrollView`: the board
  with a palette above and below it is taller than a phone's screen, and
  the player reads the FEN for every piece, the lower palette's too.
- **A recreation result** (position memory, FEN;
  `ProblemRecreationSections`) opens on its score in the
  same bordered panel as a challenge result's (`RecreationScoreCard`:
  "Accuracy" over the recreation bar, and "Accuracy: 87.5% (7/8)" as a
  small stat line under its legend),
  not the web's large centred "Accuracy: x% (a/b)" heading. Its boards each carry "Copy FEN" and "Analyze on
  Lichess" under them (`FenActions`). The player's board offers them only
  when it is a legal position (`analyzablePosition` from `chess-core`, which
  also cuts the castling rights and en-passant target carried over from the
  original down to what the rebuilt pieces support), and says why not
  otherwise. The board's tints and the progress bar share one palette, extra
  pieces in their own violet. The copy goes through `expo-clipboard`, a
  native module: adding or upgrading it needs a new native build.
- **Two-way answers** (square colors' light / dark, legal moves' legal /
  illegal) are `AnswerPair` (`components/AnswerPair.tsx`): the module paints
  the two buttons and sizes them; the pair owns the press shrink, the verdict
  ring (laid over the border, so it never moves the layout) and the dimmed
  other button. Without `onAnswer` it is a still picture for a setup demo.
- **Square entry** (board symmetry, diagonal quiz, route planner) is
  `CoordinateInput` (`components/CoordinateInput.tsx`), the web's
  `CoordinateInput`: the file row and the rank row, built from
  `CoordinateKeyRow` (which owns the keys' size, radius and colours; knight
  tour uses the row directly). It has two kinds of "off": `disabled` locks
  the whole pad at half opacity and keeps the staged keys filled (a
  verdict, a countdown), while `disabledFile` / `disabledRank` turn single
  keys off (diagonal quiz's file-then-rank steps). `showFiles` /
  `showRanks` draw one row, for a module that spaces the rows itself. What
  a press means stays in the module: the route planner's either-order
  reducer and piece row, the diagonal quiz's step hint, backspace and
  Clear. A module whose lock covers more than the keys (route planner)
  fades its own container and leaves `disabled` off, or the two opacities
  multiply.
- **Move entry** (AI game, puzzle, recall) is `ButtonInput`
  (`features/ai-game/components/ButtonInput.tsx`), the web's SAN keypad
  key for key: K Q R B N ×, the files, the ranks, + = # and the castlings,
  then the typed move with backspace, clear and submit. Each key appends to
  one string (`useNotationInput`'s text-builder actions), so a
  disambiguated move such as `Nbd2` is typed like any other. A move the
  screen refuses (the AI game's illegal move, the puzzle's wrong one) stays
  in the field and is named in a `Snackbar` whose "Edit" empties the field
  (`ButtonInputHandle.clear`); the first key typed takes the snackbar away.
  Emptying the field the moment the snackbar appeared read as the move
  vanishing on its own, so the field changes only when the player asks.
  Neither screen keeps a line under the board for it: the snackbar names
  the move, which tells a misread line from a slipped drag, and a line
  would take height from a board that is played on. Recall shows no
  snackbar, since its own result line already says what happened.
- **The AI game's board is also played on**, as on the web: while the
  board is uncovered (`'always'`, or an open peek) and it is the player's
  turn, `ChessBoard` takes `onMove` and accepts a tap on a piece then its
  destination, or a drag. The rules are the web board's, from the shared
  `classifyBoardClick` / `classifyMoveAttempt` (`useBoardMoveInput`): a
  first tap never counts, a reselect is free, a tap or drop on a square no
  legal move reaches counts one invalid attempt (`recordIllegalBoardMove`,
  with the squares), and a promotion waits for `PromotionPicker`. The
  board has one `PanResponder` over it and squares that take no touches,
  so positions are measured from its corner (`squareAtPoint`); it claims
  the touch in the capture phase and keeps it while a piece is held, and
  the session stops its `ScrollView` meanwhile (`onDragActiveChange`).
  A board move goes through the same `submitMove`, logged as `'board'`.
  The move dots follow `showPieceDestinations` and are off whenever the
  pieces are disguised (`areDestinationsObscured`).
  A puzzle's opened board (`PuzzleBoard`) is played on the same way
  and graded like a keypad answer, but draws every piece plainly: it gives
  `movableColor` (the side that may move) and no `playerColor`, which is
  what brings the blindfold piece preferences in.
- **The AI game's moves are not on the screen.** A move list always in
  view is the game written out, which blindfold play takes away, so the
  session draws none: the list icon in its top row opens `MoveHistory`
  (a scoresheet, one row per move number) in a `BottomSheet`, and the
  player looks only when they choose to, as with the board.
- **Recall is laid out as an AI game**, since it is opened from one: the
  same `InlineBoard`, covered by recall's own setting
  (`RecallSettings.boardVisibility`, tap-to-show by default, laid over the
  game preferences with a `GamePreferencesOverride` and changed from the
  gear's sheet; it is apart from the AI game's preference, since a look at
  the board means something else here), one result line kept above the
  keypad, the keypad,
  and the moves entered so far in a `MoveHistory` sheet behind the header's
  list icon. "I don't know" is pressed whenever the player is stuck, unlike
  an AI game's resign, so it (and "Auto-fill All" from the second) is
  pinned in a `BottomBar`, and the board shrinks to the height left
  (`fitBoard`, `features/recall/lib/fit-board.ts`) so that nothing scrolls;
  on a phone too short even for a 200pt board the buttons move under the
  keypad instead. The fitted board is smaller than a game's, but it only
  matters while open, so an opened board is drawn larger, at full width
  where it fits and never past the keypad's top edge (`ExpandedBoard`; a
  board ending inside a key row hid those keys and swallowed their taps),
  and shrinks back, still open, at the first key or a wrong move made on
  it. An uncovered board, fitted or enlarged, is played on as an AI
  game's is, and the move is graded like a typed one; it answers the side
  to move (`movableColor`), since the opponent's moves are the player's to
  enter when they are not filled in. An open board carries the AI game's eye badge
  (`HideBoardBadge`, also drawn on the larger board, where it reaches no
  lower than the keypad's top edge), which covers it again before the next
  move does. The larger board is given a `zIndex`
  above the one `InlineBoard` raises itself with (for its hide badge):
  without it the fitted board is drawn over the larger one from the second
  opening on, which the first opening does not show. "Auto-fill opponent's moves" is a setting, so it lives in
  the gear's sheet, with a chip beside the progress showing its state; it
  is kept in `RecallSettings`, so a recall from the setup starts where the
  last one left it, while one from an AI game or a saved game starts with
  it on (the `auto` param), as the web's game recall link does.
- **A puzzle is laid out the same way**, with two differences that come
  from what a puzzle is. Its covered board (`PuzzleBoard`) is the puzzle as
  text, the side to move and both sides' pieces, since that list is all a
  player solving blind has and a card of its own above the board left no
  room for a pinned footer on a standard phone. The cover is not a button:
  a peek counts against the run's EXP (the server adds peeks to wrong
  moves), so only "Show Board" at its foot opens the board, and reading the
  list with a finger on it costs nothing. And a right move does not close
  the board, as it does not on the web: closing it would charge a player
  solving on the board one peek per move where the web charges one. The
  header's eye covers it again. The opponent's reply and the progress are
  one row above the board (`OpponentReplyStrip`, which also taps and reads
  the reply out), not on the cover, which is gone while the board is open.
  "Show answer" is pinned in a `BottomBar` and the board fitted with
  recall's `fitBoard`; an exam run has no "Show answer" and so no footer,
  which `fitBoard` is told as a footer of 0, since it waits for every
  height to be measured. There is no result line: the board takes that
  height, a wrong move is a snackbar, and "Correct!" is laid over the
  board.
- **Two practices open from inside an AI game**, as on the web: the
  covered board (peek mask, `'never'` panel; `InlineBoard`'s
  `coveredAction`) carries "Recreate this position", a position-memory
  session on the live position that starts on the empty board
  (`gamePositionCheckSessionParams`: `skipMemorize`, and `start` for the
  "Starting position" tool), and the moves sheet ends with "Recall" over the
  game so far. Both are pushed inside the `(session)` stack with
  `from=game`, so the game stays mounted underneath; `useReturnToGame`
  (`navigation/use-return-to-game.tsx`) swaps their × for one that pops back
  to it, and their results lead with "Back to game" instead of closing the
  modal. Neither opens before the first move or while the engine thinks.
  An open peek carries an eye badge hung off the board's corner
  (`InlineBoard`'s `onHide`) that covers the board again without waiting
  for the player's move, so "Recreate this position" can follow a look.
  It hangs mostly below the corner, over only the corner square's bottom
  strip, because the open board is played on: a button on the corner
  square would swallow taps on it. The board's 8pt side margin leaves it
  no room beside the board, so its touch area grows downward to 44pt.
- **Picture boards** — a board that explains an answer and takes no tap on
  its squares (diagonal quiz's `DiagonalBoard`, route planner's
  `RouteBoard`, quadrants' `QuadrantBoard`) — are `StaticBoard`
  (`components/StaticBoard.tsx`): the module gives each square a tint
  (`squareTint`) and content (`renderSquare`); the board owns the themed
  squares, the coordinate letters, the rounded corners
  (`STATIC_BOARD_RADIUS`) and the size — up to `maxSize`, filling its
  container, or the screen less `horizontalInset` when the size must be
  known on the first frame. The letters are shown by default, since they
  are part of the explanation; a board played on passes the player's
  preference to `showCoordinates` instead, and `flipped` turns it to
  Black's side. A board answered by region (quadrants' quarters) lays its
  own touch targets and lines over the squares with `renderOverlay`,
  inside the board's clipped frame. A board the player answers square by
  square (coordinate quiz, FEN recreation, knight's tour) is not one. The
  AI-game `ChessBoard` and `FenBoard` are
  still separate: they differ in corner radius, label size and flipping.
  `FenBoard` takes `horizontalInset`, `squareTint` and `showCoordinates` for
  the FEN and position-memory answers. A board inside a padded panel must
  be capped (`ChessBoard`'s `maxSize`, `BoardPeek`'s `boardMaxSize`), or it
  runs past the panel's edge.
- **Around a tapped board** (coordinate quiz, quadrants): the side to move
  above it is `TurnIndicator` (`components/TurnIndicator.tsx`). The module
  passes the side and its own label, and `hidden` blanks the row during
  the countdown without moving the layout. `variant` is `"theme"`
  (coordinate quiz) or `"web"`, the web's greys (quadrants). A countdown
  that stands inside the body (`countdownInBody`) over the board is
  `BoardCountdown` (`components/BoardCountdown.tsx`), a sibling after the
  board in a wrapper the board fills. Give it the board's `borderRadius`,
  since the board's own clipping does not reach it.
- **Run progress** over a free-play session (algebraic notation,
  knight tour, recall) is `ProgressBar`
  (`components/ProgressBar.tsx`), the web's `ProgressBar`: "n / N" in
  tabular digits over an 8pt rounded track filled in `primary` (the web's
  is ink), clamped, with the progressbar role. A module passes only
  `current` and `total`.
- **Problem Details** under a challenge result (diagonal quiz, route
  planner, and algebraic notation's free-play result) is `ProblemDetailsList` (`components/ProblemDetailsList.tsx`):
  a `ListSection` titled `practiceResult.problemDetails` with one row per
  problem — "No.N", the module's subtitle, the verdict (OK / NG / skipped,
  or time-up in a neutral colour with a clock, never as one more wrong
  answer). Rows open independently, and the ones not answered right start
  open. The module supplies only `verdictOf` (fold its flags with
  `problemVerdict`), `renderSubtitle` and `renderDetails`; a module scored
  by points rather than right or wrong (FEN, position memory) draws its own
  badge with `renderVerdict` and opens no row at first
  (`initiallyOpen="none"`); a board sized
  from the window width subtracts `PROBLEM_DETAILS_INSET`. The session
  hands each problem's result to the result screen in a route param
  (`lib/result-params.ts` in each module), since `onComplete` carries only
  the totals.
- **A challenge result** has the web's sections in the web's order: the
  score card, which opens on the accuracy bar (`AccuracyBar`, right answers
  against the rest, with a legend) rather than a big headline count, then
  the figures as the web's small stat lines under it ("Accuracy: 50.0%
  (2/4)", "Avg. Time: 6.7s"; `PracticeResultCard`'s `statLines`), and a
  stat tile only for the coordinate quiz's points. The elapsed time is not
  shown: a timed run lasts its time limit. Then for a recorded run the EXP card
  (`ExpGainCard`) and "Your record" (`RecordCard`: this run with its change
  against the last, the last run, the best before, a row into My Records),
  or the sign-in row for a signed-out player, then the problem details and
  related articles. The EXP and the record come in the finish's `summary`
  (computed on the server as the web's result page does), so no rule of
  either is repeated here. Where a problem list has misses, the legend's
  incorrect count opens them (`ResultMistakesContext`, held by
  `PracticeResultScreen`); elsewhere it is plain text. The web's
  leaderboard preview is left out (the app shows no other user): in its
  place "Your record" lists the player's own place per period (the
  summary's `placements`), each row opening that board on the web. Its
  ads and its grid of same-band practices are left out too. The score
  card, the EXP card and "Your record" each name themselves with a
  `CardCaption` inside the frame (for a list, `ListSection`'s `eyebrow`),
  home's cards' 12pt bold grey caption, never a `SectionTitle` over one of
  them; inside, a label is ink and its value the grey of `ListRow`'s value.
- **Result stats:** a module that leaves one out (quadrants' average time)
  passes `hideAverageTime` to `PracticeStatsResultCard`; where stats are
  picked from `deriveResultStats`, pick by `key` (`ResultStatKey`), never by
  the translated label.
- **Help:** every help in the app is `PagedSheet` (`features/help/`): one
  page at a time in a bottom sheet, with dots, Previous and Next. Two kinds
  of pages go into it.
  A **screen tour** (`SCREEN_TOURS` in `screen-tours.ts`, texts under
  `tour.*`) says what the screen in front of the player holds, part by
  part; a page names the part in its title, and where the screen
  registers it, also points at it with the spotlight (Half modals). Home
  and the dojo have one (`ScreenTourSheet`; see Onboarding for how they
  open), and `practiceSetup` is the walk through a setup screen: the
  screen, training, the challenge. Those two mode pages are the app's own
  text, not the web's, written for when the introduction handed a new
  player a setup screen (it no longer does; see Onboarding).
  A **module's help** (`moduleHelpSheetPages`, `help-pages.ts`) is the web's
  text: how to play and the web tutorial's explanation steps. A module with
  `howToPlayOnSetup` leaves its how-to-play page out (`helpPagesFor`). For a
  module the web gives no help at all, the generated "about" page is the
  module's own one-line description, which says less than the setup
  screen's own how-to-play, so it goes too.
  A practice setup screen's header "?" opens the module's pages. The
  `practiceSetup` walk comes before them only on a setup opened with
  `?help=tour` (once the introduction's; no screen links so now), for as long as that screen stays mounted: once a
  player has seen one setup screen the walk says nothing the screen does
  not, and at the head of every challenge's "?" it only stood in the way.
  A module with no page left gets no "?" (coordinate quiz, legal moves,
  square colors, quadrants, algebraic notation). Diagonal quiz's
  `spotlightHelp` points the walk's mode pages at its buttons, but the
  introduction never opens that setup, so it is not reached today.
  The web draws a board under each tutorial step; a page of text alone
  says what to do but not what it looks like, so a setup screen can hand
  the sheet a picture per page (`helpVisuals`, `HelpVisuals`) built from
  the parts its run uses. Route planner's are the problem header over its
  `RouteBoard` and the strip and keypad playing the example's entry
  (`ROUTE_PLANNER_HELP_VISUALS`); board symmetry's are the text's example
  pairs on a board with the axis in red (`BOARD_SYMMETRY_HELP_VISUALS`);
  diagonal quiz's are its answer board, one line per page
  (`DIAGONAL_QUIZ_HELP_VISUALS`); knight tour's replay a tour on its
  `KnightTourBoard`, the opening with the run's crosses, then the whole
  tour numbered as the web tutorial plays it (`KNIGHT_TOUR_HELP_VISUALS`).
  FEN's read an example FEN rank by rank, the part of the string and the
  rank on the board marked together, then fill the web tutorial's position
  piece by piece under its FEN (`FEN_HELP_VISUALS`); recall's are the
  session's board and result line over the result's move strip, a game
  recalled move by move, then "I don't know" revealing the last move, then
  the colour picker beside the log either side leaves
  (`RECALL_HELP_VISUALS`). Animated pictures step with `useFrameLoop`
  (`features/help/use-frame-loop.ts`).
  `PracticeSetupScreen` finds the module from the route, so a setup screen
  needs nothing for it. `/practice/<route>?help=1` (`SETUP_HELP_PARAM`,
  `navigation/setup-help.ts`) opens the setup with the sheet up once the
  push has finished, on the module's own pages, past the walk: a guide's
  link to a web tutorial (`/practice/<module>/tutorial`) lands there when
  the sheet carries that tutorial's steps. `?help=tour` (`SETUP_TOUR_PARAM`)
  opens it on the walk.
  Puzzles and position memory have no setup screen, so their screens draw
  the "?" themselves: `HelpHeaderButton` in the header and `useHelpSheet`
  (`features/help/ScreenHelp.tsx`) for the sheet, on the list, a
  problem's page and, for puzzles, the session (beside the eye). Puzzles'
  pages are the app's own text (`puzzleHelp.*`, `puzzleHelpPages`), since
  the web has none: the covered board, the keypad typing a move
  (`ButtonInput`'s `demo`), the reply row, the board opening, the ways out.
  Position memory's open and close on the web's overview and tutorial
  (`moduleHelp.positionMemory`) with the app's own pages between them
  (`positionMemoryHelp.*`, `positionMemoryHelpPages`) for what the web
  says on its setup form and spotlight tour; the tutorial page's button
  closes the sheet and starts a run on the web tutorial's position on its
  60 s clock.
- **Transient messages** are `Snackbar` (`components/Snackbar.tsx`):
  Material's snackbar, drawn the same on iOS (which has no system
  counterpart) — one line along the bottom with at most one action, gone
  after 4 s (10 s with a screen reader on, and announced). It sits in a
  `SafeAreaView`, so it clears the home indicator and the iOS tab bar by
  itself; render it as the last child of the area it floats over (above a
  setup screen's `BottomBar`). Its colours are the inverse `snackbar*`
  surface tokens.
- **A rank-up is a sheet, not a box in the result**: `RankUpSheet`
  (`features/dojo/`), the web's achievement modal as a `BottomSheet`,
  comes up over a challenge's or an exam's result once the server says
  the run granted a rank (`ChallengeRecordStatus`, `ExamVerdictCard`), and
  over a won AI game. The OS presents one sheet at a time, so the AI game
  holds its finish sheet back (or takes it down) while the rank-up is up
  and brings it back once that is closed (`useOneSheetAtATime` and the
  sheet's `held` / `onClose`). It
  names the highest rank granted (`rankUpHeadline`) in its belt and puts
  the next rank's `RankGoalCard` under it as the next goal, with a button
  on to that rank's screen. A box that came only on a rank-up pushed the
  record card down when it arrived, since the saving skeleton could not
  hold room for it; a snackbar would be gone before the player had read
  their score. Render the sheet outside a `gap` column, or its empty host
  adds a gap. A run that met one of a rank's requirements for the first
  time without granting it gets `RequirementMetSheet` instead (decided by
  `requirement-met.ts`: a score reaching the bar the best before it did
  not, or a recorded pass of an exam problem the journey did not have): the
  rank's belt, "n of N met", and its `RankRequirementList` with the one
  just met marked done and the rest as rows into where they are met. A
  run that only repeats a met requirement shows nothing, so the sheet
  comes at most once per requirement.
- **An action that ends by leaving says what it did** on the screen it
  lands on: it posts to `navigation/screen-notice.ts` (a module store, since
  the two screens never meet), and that screen's `ScreenNoticeSnackbar`
  takes it once focused and shows it. Quitting a timed session ("Session
  quit", posted by `useQuitSession` after its confirmation), a training
  run's × ("Training ended"), deleting a saved game (done or failed),
  closing an unfinished AI game ("Game saved" with Resume, or the save's
  failure) and deleting the account ("Account deleted", or "Signed out"
  when the server refused the session, onto settings) post one.
  `PracticeSetupScreen` draws the snackbar itself; the play tab, the
  saved games, a saved game's page and settings render it as their last
  child. A notice nobody takes within 3 s is dropped, so one never turns up
  later on an unrelated screen. A new kind is a member of `ScreenNoticeKind`
  plus its line in `ScreenNoticeSnackbar`.
- **Loading never moves the layout.** Content that arrives after the first
  frame takes its room from the start: while nothing is known, draw a
  placeholder of the content's own shape (`components/Skeleton.tsx`:
  `SkeletonBlock`, `SkeletonText`, `SkeletonListRow`,
  `SkeletonListSection`, or a part's own skeleton such as
  `DailyPuzzleSkeleton` and `RankGoalCardSkeleton`), never a spinner or a
  "Loading…" row that the content then replaces with something taller, and
  never nothing that the content later pushes into. A section that is left
  out when it has nothing to show (home's daily puzzle and announcements)
  still draws its skeleton while loading. Public content a returning
  player has seen is drawn from its last good answer
  (`lib/cached-resource.ts`, stale-while-revalidate across launches); the
  account (`auth/account-snapshot.ts`) and the dojo record
  (`progress-sync.ts`) keep a per-user copy on the device for the same
  reason, so home opens on the player's own rank rather than 5kyu's. A
  centred spinner stays only on a detail page whose whole body is the
  content (a puzzle's or an announcement's page), where nothing below it
  can move.
- **Vibration** goes through `lib/haptics.ts` only, one function per
  event; nothing else imports `expo-haptics`. Settings' "Haptics" switch
  (AsyncStorage `"HAPTICS_ENABLED"`, on by default, read at startup with
  the language so each call checks it synchronously) silences them all.

  | Event                                      | Function               | Feel                 |
  | ------------------------------------------ | ---------------------- | -------------------- |
  | practice answer right / wrong              | `answerHaptics(ok)`    | light impact / error |
  | move refused (AI game, board, knight tour) | `moveRejectedHaptics`  | error notification   |
  | opponent moved (engine, puzzle reply)      | `opponentMovedHaptics` | medium impact        |
  | piece picked up on the AI-game board       | `pieceLiftedHaptics`   | selection            |

  A success that was expected (a legal move, a picker's choice) makes no
  vibration, so the error stays the one that stands out.

- **Header buttons** are `HeaderIconButton`; the session close button is
  `SessionCloseButton`.
- **Control geometry** comes from `controlSize` and `controlLabel` in
  `theme/index.ts`: compact actions and choices are at least 44pt on iOS / 48dp on Android, regular
  actions 48pt, footer actions 52pt. These are minimums, not fixed heights:
  labels wrap and grow with text scaling. Action labels use 15/20pt semibold
  type and 14pt corners. `ModeButtonRow` uses the footer size, equal widths
  and stretched heights; never override vertical padding at its call sites.
  `BeltButton` uses the regular geometry with belt colours. Selection controls
  keep stable label weight and show press feedback through fill; board swatches
  keep their size and mark selection with a badge. Header icon targets occupy
  a real 44pt (iOS) / 48dp (Android) square rather than relying on hit slop outside a smaller view.
  Controls that sit side by side (chips, pills, a strip of squares) reach
  44pt by their drawn size and the space between them, not by hit slop,
  which would overlap the neighbour's.
- **A board that is played on** (AI game, puzzle, recall, knight tour)
  stands `boardSideInset` (8pt) from each side of the screen
  (`useChessBoardSize`, `KnightTourBoard`'s default inset), so each square
  is a 44pt target from a 375pt phone up; its session column keeps its
  wider margin and lets the board out with `boardBleed`. A board only
  looked at (a result's replay) passes its column's margin as `maxSize` or
  `horizontalInset` instead, and a board fitted to the height left
  (`fitBoard`) may come out smaller, which its drag makes up for.
- **Text and the system text size:** reading text scales without limit —
  wrap it, and give its box `minHeight` / `minWidth`, never a fixed
  `height` / `width` that cuts it. Text drawn to a board's squares
  (coordinates, square names, move numbers) takes
  `allowFontScaling={false}`: it is sized from the square, and scaled it
  runs over the pieces. Text that must stay inside a fixed grid or badge
  (keypad keys, a count in a bar) scales up to a cap with
  `maxFontSizeMultiplier` (about 1.3–1.5).

- **Buttons pinned under scrolling content** (setup, session, result and
  onboarding footers) go in `BottomBar`, which pads the home indicator's
  inset itself so the bar runs to the bottom edge. Its screen leaves
  `"bottom"` out of `Screen`'s `edges`; padded there too, the inset shows as
  a grey strip under the bar.
- Web pages open through `lib/web-pages.ts`, never in a WebView. The
  information pages that hold only the service's own text (contact,
  terms, privacy) open in the in-app browser (`openWebPageInApp`:
  SFSafariViewController / a Custom Tab), so reading them does not leave
  the app. The leaderboards and the public profile, and the pages that
  need the web sign-in, open in the system browser (`openWebPage`): a page
  with other users' names or posts in it shown inside the app would make
  them the app's own user-generated content.
- **Leaving the app is one mark:** every control that opens a browser
  (either kind above, or another site such as Lichess) carries
  `EXTERNAL_LINK_ICON` (`components/external-link-icon.ts`, Ionicons
  `open-outline`) — `ListRow`'s `accessory="external"` on a row, `icon` on
  a `Button` or `BeltButton`, and `ExternalTextLink` for a link inside
  running text (the welcome sheet's "the web", a markdown link to another
  site). A control that opens one of the app's own screens never carries
  it.

## Content copied from the web

Generated, not edited by hand; re-run the script after the web changes:

- `scripts/port-help-texts.py` — the practice modules' how-to-play and
  tutorial texts (`moduleHelp.*` in the four dictionaries and
  `features/help/module-help-pages.ts`), recall's strings (`recall.*`) and
  the account screens' (`account.*`) and the puzzle screens' (`puzzle.*`,
  which also take `practice.common`'s white / black / play / replay).
- `pnpm bundle-glossary` (`scripts/bundle-glossary.ts`) — the web's glossary
  seed into `features/glossary/generated/`.
- `pnpm bundle-learn-content` (`scripts/bundle-learn-content.ts`) — the web's
  learn articles and SVG figures into `features/learn/generated/`. They
  render through `features/learn/markdown.ts` + `MarkdownView` (the markdown
  subset the articles use; LaTeX becomes plain text). Articles have no pt-BR
  text yet and fall back to English. An article ends with "Practice this",
  a row into each practice that links it (`ArticlePracticesSection`, the
  reverse of `PracticeArticlesSection` over the same table). The
  algebraic-notation article's sample game (`OperaGameDiagram`) has the
  recall result's controls with play / pause, the whole score on demand
  with each move a tap away, and "Recall this game", which opens the recall
  setup filled with the same game (its `SAMPLE_PGN`, `?sample=1`).
- `pnpm bundle-guides` (`scripts/bundle-guides.ts`) — the web's dojo guides
  (教本, `guides.pages` of the four dictionaries) into
  `features/guides/generated/`, with each paragraph's link card (asked of the
  web's `getGuideInlineLink`) and visual aid (component name and props, read
  out of the web's `VISUAL_AID_MAP` as text). They render through
  `GuidePageView`; every visual aid has a native drawing in
  `features/guides/visual-aids/renderers.tsx`, typed over the generated name
  union, so a component the web starts using fails the typecheck until it is
  drawn. A link card opens the app's screen when it has the page (a bundled
  article, a practice's setup, another guide) and the web otherwise. Three
  web pages become the app's own flows (`guideLinkTarget`): an instant
  position-memory problem (`/practice/position-memory/custom/<Base64URL
FEN>`) opens the session on that one problem over the guide with
  `from=guide`, whose result leads with "Back to guide" and replays the
  problem in place (`PracticeResultScreen`'s `exits`). The web's
  position-memory tutorial (`/practice/position-memory/tutorial`) is the
  same kind of guide problem, the Lucena position
  (`POSITION_MEMORY_TUTORIAL_FEN`) on the web tutorial's 60 s clock, which
  the result's replay keeps. A game from a
  position (`/games/new/position?fen=`) opens the AI-game setup with `fen`,
  which shows the starting position, gives the player the side to move for
  this game only, and passes `startingFen` to the session. Only
  the flat format is bundled; the script refuses a chaptered guide, which
  would need a chapter screen first.

Not from the web, but generated the same way: `pnpm bundle-licenses`
(`scripts/bundle-licenses.ts`) runs `expo export` for iOS and Android with
source maps and writes every package a bundled module came from, with its
licence file, into `features/licenses/generated/` for the licenses screen
(the source-map reading is `@blindfold-chess/license-notices`, shared with
the web's `/licenses`). Build-only packages (Babel, Metro) are therefore not
listed: they never reach a phone. Re-run it after a dependency change;
`catalog.test.ts` compares a fingerprint of the installed dependency graph
with the one the list was generated from, so a forgotten re-run fails
`pnpm test`. The screen is native rather than the web's `/licenses`, which
lists what the web bundles and not what the app ships; Stockfish, the one
GPL component, is shown first with its source repository. Native libraries
the iOS and Android builds link are not read by the script.

Shared data lives in `@blindfold-chess/features` instead where both apps
read it: the opening families (`openings`), and the guide
boards' positions and diagonal tables (`dojo-guides`).

## Accounts and recorded challenges

Signing in is optional; every practice works signed out. The app talks to
the server only through the web app's mobile API, `/api/mobile/v1/*`
(`apps/web/src/app/api/mobile/v1/`, guard `@/lib/mobile-api/auth`): the
Supabase access token goes in `Authorization: Bearer`, the routes reuse the
web's cores (`createProfileForUser`, `lib/challenge/attempts`,
`finishAttemptForUser`, `getUserRanks`) and the app never touches the
database. Sign-in calls Supabase Auth directly; sign-up goes through
`POST /sign-up` so the web's rate limit and password rules apply. Email
sign-up is confirmed with the code in the confirmation email, which the app
verifies itself (`verifyOtp`) to get its first session, not with the email's
link: the browser that link opens does not share the app's session. The code
appears only in the dashboard's "Confirm signup" template, copied from
`apps/web/supabase/templates/confirmation.html`, so a change there is pasted
into the dashboard too.
The global `fetch` is not React Native's: Expo SDK 58 swaps in `expo/fetch`
at startup, whose multipart encoder takes a file part only as something with
`bytes()` (an expo-file-system `File`) and throws on React Native's
`{ uri, name, type }` object before sending (`avatarFormData`).

- `src/auth/` — backend config (build variables `EXPO_PUBLIC_SUPABASE_URL`,
  `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_API_ORIGIN`; a
  development build without them uses the local stack on the Metro host; a
  release build without them has no accounts), the Supabase client (session
  in SecureStore), `callMobileApi` (retries a 401 once after a refresh) and
  the `useAuth` store.
- **The dojo** (`(tabs)/dojo`, `features/dojo/`) draws the belt ladder from
  `@blindfold-chess/features/dojo-ranks` (order, colours, requirements; the
  web seed is pinned to it by a test) and asks exactly the shared
  requirements, as the web does. Each rank is a journey of three stages
  built by `@blindfold-chess/features/dojo-journey`: learn (one step per
  guide page), practice (each `challenge_score` challenge finished once)
  and exam (the requirements). `useDojoJourney` is the one input every
  screen reads:
  - the rank is the server's only (the account's `highestRank`); nothing
    on the device raises it.
  - signed in: completed steps are `GET /dojo`'s `completedSteps` plus the
    user's pages not sent yet; best scores are the server's. Signed out:
    the device's guest marks, no scores.
  - the device's marks (`progress-store.ts`, AsyncStorage
    `"DOJO_PROGRESS"`) are kept per owner — `guest` (pages, challenges
    finished signed out) and `byUser[userId].pendingSteps` — so a shared
    device never gives one person's pages to another. The guest's pages go
    to the first account that signs in, once (`guestImported`); its
    challenge marks are never sent.
  - `syncDojoProgress` (`progress-sync.ts`, on focus and sign-in) imports
    the guest's pages, sends the pending ones (`POST /dojo/steps`, 100 per
    request), drops what the server answered for, then reads `GET /dojo`.
    A failed request keeps the pending pages for the next sync.
  - the guide screen marks a page read on Next. The last page's button
    marks it read and goes on to the next step of the learn stage the
    guide belongs to (`afterGuide`, `features/guides/after-guide.ts`,
    by `LEARN_GUIDES`): the stage's next guide with an unread page, at that
    page (`router.replace`, so guides do not pile up), or once the stage is
    read through the practice list narrowed to the rank (`router.dismissTo`:
    from the root stack, `navigate` to a tab would push a second set of
    tabs over the guide). Reading is one step of the journey, so finishing
    a guide leads straight on to the next one; a guide read before keeps
    the button ("Next guide" / "On to practice") so a reread can carry on
    the same way. The guide just finished counts as fully read when
    choosing, since its last mark may not be in the journey yet. Only
    `guide:` keys are ever reported.
  - an exam problem (`dojo/exams/[rank]`, then the problem's page
    `dojo/exams/[rank]/[problem]` — laid out like a puzzle's page, with the
    exam's patterns from `DOJO_EXAMS` — whose Start opens the position-memory
    or puzzle session with an `exam` param) is graded by its result screen
    (`exam-run.ts`, `ExamVerdictCard`): a signed-in player for whom the
    exam is the next rank or a held one sends the answer to
    `POST /dojo/exams/[rank]/[problem]` and the server grades and records
    it; anyone else is graded on the device and nothing is recorded.
  - 1kyu and 1dan ask for a won AI game, played in the app: their rows
    open the AI-game setup (`play/ai-game`, as it opens from the play tab,
    with the player's own per-game settings, whose default board is
    already `'peek'`), and the game's result report carries what the server
    grades (below, under the saved games). The web's publishing is not
    involved.
  - a rank's stage cells (`RankStageProgress`, a chevron on each line
    between them, since the stages come in order) are links on every rank
    and every screen they appear on; `stageTarget` (`stage-target.ts`)
    picks the destination so the screens cannot disagree. A cell is the way
    into its whole stage, so every cell opens that stage's list: learn →
    the learn tab, whose contents list every guide by rank, practice → the practice list narrowed
    to the rank (both tabs, opened with `openTab`: `router.dismissTo` from a
    root-stack screen such as the rank screen, where `navigate` reuses a
    route only when it is on top and would push a second set of tabs, but
    `router.navigate` from inside the tabs, where `dismissTo`'s `POP_TO`
    lands on the tab navigator, which drops it), exam → the rank's requirements screen
    (`dojo/requirements/[rank]`, `requirementsHref`): "Passed n / N" over
    `RankRequirementList`, so the player sees at a glance which
    requirements are already passed rather than landing in the first unmet
    one's screen. Once all are met (or the rank is held) it ends with a
    row to the next rank's screen (not its requirements: a rank starts
    with its guide and practice), none on 1dan. The requirements screen
    is pushed. The
    next-step button (`stepTarget`) is what goes straight to the one next
    thing (for learn, the next unread page itself, `?page=<n>`).
  - the learn tab (`(tabs)/learn`) is a table of contents by rank
    (`learnToc` in `features/learn/learn-toc.ts`, drawn by `LearnToc`), in
    ladder order, then "Columns" (the glossary list, `learn/glossary`, is
    held back from the first release and has no entry). A rank's section
    is a heading (the belt's dot, `BeltDot`, and the rank's name), its
    guide's row, then the articles its requirements' practices build on,
    indented under the heading as light rows of their title alone, with a
    dashed line (svg: iOS draws no one-sided dashed border) from under the
    dot to the section's last row. The sections sit on the page, not in
    `ListSection` panels, whose row separators would cross the line. Each
    article appears once, under the first rank that asks for it
    (`learnTableOfContents` from `@blindfold-chess/features/practice-articles`),
    so the contents split the articles; the ones no rank asks for are the
    columns, in `LEARN_CATEGORIES` order. A rank with neither a guide nor
    an article (1dan) has no section; 1kyu has its guide's row alone. The
    guide's row has the subject the guide teaches as its title (the web's
    curriculum section, bundled as `titles` by `bundle-guides`; the rank's
    name is the heading's, so the row does not repeat it). It shows the
    done mark once read through, "n / N" part way, nothing before the
    first page, and a press opens the guide at its first unread page
    (`/dojo/guides/<rank>?page=<n>`; the guide screen ignores a page it
    does not have). Read
    pages are counted by `features/guides/reading-progress.ts`, which the
    guide screen reads too: a page is read when any rank's journey has it
    done, since the unranked guide belongs to 5kyu's.
  - the rank screen (`dojo/ranks/[slug]`) lists the rank's related
    articles (`RelatedArticlesSection` over `articlesForRank`) between its
    card and its requirements: every article its practices build on, even
    one an earlier rank's section of the learn tab already holds, so 3kyu
    still lists the knight and bishop articles that the contents place
    under 4kyu.
- **Account pages** (root stack): mypage (the home header's entry: the
  avatar, which a tap changes or removes (`AvatarPicker`, `POST` / `DELETE
/avatar`; the system photo picker, so iOS asks for no photo permission,
  and no camera), the
  username, the web mypage's level bar (level, Exp through it and Exp to
  the next, from the shared `getLevelProgress`; the rank is the dojo
  tab's), the web mypage's "Activity" (EXP per UTC
  day over the last seven, as the web draws it on a phone; tap a bar for
  that day's split by module; `features/activity/`, `GET /activity`, the
  days counted by `@blindfold-chess/features/exp`'s calendar helpers so
  both apps bucket alike) and rows into records and ranks for a
  player with a username; for a suspended account (`account.banned`) a
  notice with a contact button in place of the chart and those rows, since
  the server refuses it on every endpoint but `/me` and they could only
  fail to load; the sign-up card over a faded sample for anyone
  else; settings and Help & About for everyone), settings (with the
  Account section), about (Help & About),
  records (My Records, the web's `/mypage/challenges`: period chips, the
  challenge and its key, best / average score against the previous period,
  the score trend drawn with SVG (`features/records/ScoreChart.tsx`), the
  five newest runs and Take the Challenge; `GET /records/dashboard`, with
  the stats and the series from the shared
  `@blindfold-chess/features/challenge-records` so both apps count the
  same; a recorded challenge's result screen closes the session and opens
  it over that challenge's setup, `?menu=` as on the web), records-results
  (every run, `GET /records/results`, the next page loading near the end)
  and ranks (the user's own rank per leaderboard, the web home's "Your
  Rankings"; `GET /leaderboard/ranks`), and delete-account (from settings'
  Account section: the consequences, then a system confirmation;
  `DELETE /account`, the web's own `deleteAccount`). It is done in the app,
  not on the web page, because the browser does not share the app's session;
  Guideline 5.1.1(v) asks for it in the app anyway. The server's
  `deleteAccount` also revokes the account's Sign in with Apple tokens at
  Apple, which is why the app reports them after an Apple sign-in (below). On success it signs out
  and goes back to settings with an "Account deleted" notice.
- `(account)` modal: welcome (the account offer, below), sign-in, sign-up, setup-username, registered — tasks that close back onto
  the screen that opened them. Whichever screen opens the modal gets the ×;
  the layout decides from the screen's place in the stack, since sign-up
  opens both ways. A username the server accepts does not close the modal:
  setup-username is replaced by `registered`, which shows the name, says
  what the account changes and closes on its one button. Closing at once
  left the player on the screen underneath with nothing said about the
  account, and whatever that screen said next read as the sign-up's result.
- **The account offer** (`welcome`, "Nicely done!") opens only as a
  signed-out player leaves a finished AI game (one with a move) or a
  challenge result whose score went unrecorded. The screen showing the
  run's end arms it while mounted (`useArmSignUpOffer`), and the session
  modal's ways back to where the run started — `useCloseSession`'s
  `close`, `closeOnto` and `closeToMenu`, so the result's ×, Play Again and
  Back to Menu — open it over the screen they land on, with `from=game` or
  `from=challenge` choosing what the mentor says an account adds.
  `closeAndPush` (an article, My Records), a game's review and Android's
  back button open nothing: the player went somewhere on purpose. It
  opens at most `SIGN_UP_OFFER_MAX_SHOWN` (3) times per device, a week
  apart (`features/account/sign-up-offer.ts`, AsyncStorage
  `"SIGN_UP_OFFER_HISTORY"`). It used to open on a tab's focus after
  onboarding, which gave it no context; a run's end is when an account
  would have changed something. Rank sheets come only from recorded runs
  and screen notices only from unfinished ones, so neither meets it.
- **One-tap sign-in** (`auth/oauth.ts`, `features/account/OAuthButtons.tsx`):
  Sign in with Apple on iOS through the native sheet and
  `signInWithIdToken`; Google, and Apple on Android, through Supabase's
  hosted page in an in-app browser session with PKCE, returning to
  `blindfold-chess://auth-callback`. Apple's button is on every iOS build;
  the others need the build variable `EXPO_PUBLIC_OAUTH_PROVIDERS`
  (`google`, or `google,apple` to offer Apple on Android too, which needs
  the web's Apple Services ID), and on iOS Google always sits beside
  Apple's (App Store Review Guideline 4.8). Before shipping a provider,
  enable it in the Supabase dashboard (Apple: the Services ID first, then
  the bundle ID, as client IDs; `apps/web/docs/authentication-setup.md`
  has the steps) and add `blindfold-chess://auth-callback` to the Redirect
  URLs (the local `config.toml` also allows Expo Go's
  `exp://**/--/auth-callback`; production must not). Either provider's
  first sign-in creates the user without a username, and
  `useFinishSignIn` sends it on to setup-username, as email sign-in does.
  After an Apple sign-in the app hands the server what lets it revoke the
  sign-in at account deletion (`POST /apple-token`): the sheet's one-time
  authorization code, or the browser session's `provider_refresh_token`.
  A failure there is only logged. The same Apple ID signs in on the web,
  since the web offers Apple too.

- **Challenges follow the web's rules** (60 s, `MISTAKE_LIMIT`): the six
  challenge sessions mount inside `ChallengeAttemptGate`
  (`features/challenge/`), which starts a server attempt when signed in and
  runs the shared session hook in remote mode (the server supplies and
  grades every question); signed out, the run is local. The result screen's
  `ChallengeRecordStatus` finishes the attempt (the web's resend rules) and
  says whether it was recorded. A run the session hook ended because its
  answers stopped reaching the server (`remoteFailed`) reaches the result
  with `interrupted=1` (`attemptResultParams`); it is not finished, and the
  line says the connection was lost, as the web does. Each challenge's setup takes only what the
  web's challenge takes (orientation, or the piece for legal moves / route
  planner, which are the leaderboard keys).
- **The app shows no other user.** Only the user's own ranks; full
  leaderboards, profiles and anything other users wrote stay on the web, so
  the app needs none of the reporting and blocking an app showing
  user-generated content must have. The profile fields the web's
  sign-up asks for, the username, the display name and the avatar, are set
  in the app too (the two names together on setup-username, each with a
  line saying what it is for, so the player can tell them apart), but the
  app shows the username and the avatar only to their owner and the display
  name on no screen at all; adding a screen that shows
  another user's name or picture brings Guideline 1.2 in. App Store
  Connect's App Privacy has to declare the avatar as Photos or Videos,
  linked to the user, not used for tracking, for app functionality. It was
  not declared when the upload was added; check it before submitting for
  review (App Privacy has no public API, so it is edited in the web UI).

- **Featured position-memory problems** (`GET /position-memory`, `GET
/position-memory/[id]`; both answer only the operators' picks,
  `featured_memory_positions`, toggled on the web's admin list): the web's
  user-made problems under the rule above, as the featured puzzles are. A
  run on one records free-play EXP for a signed-in player
  (`POST /position-memory/results`, which answers 404 for any position not
  featured, so a preset or custom FEN earns nothing, as on the web).

- **Puzzles** (`practice/puzzle`): the app lists the Daily Puzzle and the
  featured set only (`GET /puzzles`; `GET /puzzles/[id]` answers 404 for any
  other puzzle), solves them with the web's rules from
  `@blindfold-chess/features/puzzle`, and records a solved one for a
  signed-in player (`POST /puzzles/results`, free-play EXP). A puzzle's
  page also has the web's "Just memorize this position" beside "Start
  solving" (`ModeButtonRow`), labelled "Memorize only" (the app's own key,
  `puzzle.detail.memorize`: the web's text wrapped at half the footer's
  width). It pushes `practice/puzzle/memorize`, laid out as a featured
  problem's page with the same display mode and memorization time
  (`MemorizeSettingsSection`), whose Start opens a position-memory run on
  the puzzle's position with `from=puzzle` and no `id`, so nothing is
  recorded. Its result's "Back to Puzzle" pops that setup with the modal
  (`closeToMenu`), landing on the puzzle's page, and "Try Again" replays
  in place, as a guide's problem does. Authors,
  comments and the user-submitted pool stay on the web, under the rule
  above.

- **Likes** (`features/likes/`): the web's "Like this puzzle" on a puzzle's
  result (and the same on a featured position-memory problem's,
  `/position-memory/[id]/like`) and the heart with its total under an announcement
  (`GET`/`POST /puzzles/[id]/like`, `/announcements/[slug]/like`; the
  routes answer 404 for anything the app does not show). Only the viewer's
  own like and the total cross the wire, never who liked, so the rule
  above still holds: a like adds nothing another user can read in the app.
  A player who cannot like yet — signed out, or signed in without a
  username, whom the server refuses with `profileRequired` as the web
  does — gets `showAuthPrompt` (`features/account/auth-prompt.ts`), the
  web's `AuthPromptModal` as a native alert, whose choices open the account
  modal.

- **Sign-in invitations** are one component, `SignInRow`
  (`features/account/`): a challenge's setup and unrecorded result, a
  signed-out puzzle or featured position-memory result and a dojo exam use
  it with their own benefit line. A free-play result whose run the app does
  not send to the server (FEN, position memory on a guide's or a game's
  position, knight tour, algebraic notation, recall) has none:
  an account would not keep that run, so the row would promise something
  untrue.

- **Announcements** (`announcements`, and the last section of home): the
  public announcements only (`GET /announcements?page=&locale=`, `GET
/announcements/[slug]`, both public), each in the app's language where a
  translation exists, as on the web. The body renders with the learn
  articles' `MarkdownView`, followed by the like (above). Members-only
  announcements stay on the web: the app has no sign-in gate in front of a
  body.

Still web-only: creating puzzles and community positions, repertoires,
topics and articles, the home feed, Maia, password reset (the app opens the
web page), and starting an AI game from a position set up by hand, an
opening or a PGN: a game in the app starts from the standard position, or
from a guide's position when a guide's link card opens the setup. AI games
are kept on the device (`features/game-history/`, AsyncStorage
`"AI_GAME_HISTORY"`, newest first), like the web keeps them in
localStorage. At most `MAX_SAVED_GAMES` (10) are kept, and reaching it
stops new games instead of dropping the oldest, as the web's `MAX_GAMES`
does: the AI-game setup turns Start off and leads to the saved games, and
`saveGame` refuses a new id as the backstop. A game already kept is saved
again whatever the count. The session saves the game after every move, so one that was
left is listed as in progress (no `result`) and its row opens the session
again with `resume=<id>`; that is why the session's × asks nothing. A resumed
game is written again only once it changes (`session-changes.ts`), so
opening one moves nothing in the history. Instead, an unfinished game the
session saved posts a notice as the session goes away (`screen-notice.ts`,
so Android's back button counts too), once the latest write has settled,
and the screen it closes back to — the AI-game setup, the play tab, the
saved games or a saved game's page — shows "Game saved" with Resume, or
that the game could not be saved. The one thing an AI game
sends is its Exp report: as the game ends, `useAiGameExpGrant` posts a
signed-in player's game to `POST /games/results` (the web's
`saveGameResult`), with the move and aided-move counts from the session's
operation log (`useMoveOperationTracker`, shared with the web).

A win goes with its `rankEvidence` (`buildRankEvidence`,
`features/ai-game/lib/rank-evidence.ts`), which the server grades for the
1kyu and 1dan game requirements with the shared predicates and records
with the grant: the display settings the game started under
(`playSettings`), every change the session's gear made to them, anchored
at the half-moves played (`playSettingsLog`; a change an undo carried past
the game's end is brought back to its last move, as the server also does,
so a board revealed and then taken back still counts), and the lifetime operation totals, which undo
never shrinks (`operationTotals`, read for 1dan's peek allowance). All
three are kept with the saved game, so a resumed game keeps the snapshot
it was first saved with, its log and its peek count; a resumed game in
which the player only peeked is written too (`differsFromStart`'s
`recordKey`). A game saved before they were kept has no snapshot: it
resumes with totals seeded from its per-move logs (`sumOperationLogs`,
the web's legacy floor) but sends no evidence, since what the earlier part
was played under is unknown; it still earns its Exp. A stored record that
cannot be read is fail-closed the same way: the game stays, the snapshot
goes. When the answer lists `grantedRanks`, `RankUpSheet` announces the
highest, and the account and the dojo record are read again
(`refreshAccount`, `syncDojoProgress`) so the dojo tab shows them.

An AI game has no result screen (`resultInSession` in `module-routes.ts`).
A finished game stays on its board, uncovered in every visibility mode, with
the web's end-of-game mark on the losing king (`resolveTerminationMark` from
`@blindfold-chess/features/board-display`: `#` for a mate, a flag for a
resignation), and `GameFinishSheet` comes up over it a moment later: the
outcome and how it came about, the review row, and Back to Menu / Play
Again. Dragged away, it comes back from the button over the frozen
controls. A resignation is worded as the player's act ("You resigned")
rather than as a big red loss.

Take back and resign live in `GameMenuSheet`, behind the "…" at the end of
the session's top row, not beside the keypad: a row under the input sat a
thumb's slip from the submit key for actions a game needs once if at all.
Each row closes the sheet before its confirmation alert asks.

## Onboarding

A first launch opens `/onboarding`, a full-screen introduction
(`screens/OnboardingScreen.tsx`) in the mahjong app's layout (PaiForge
mahjong-scoring), so the two apps introduce themselves the same way. Its
slides are swiped sideways, one thing the app does per slide
(`features/onboarding/slides.ts`): practice, the dojo's belts, blindfold
play against the engine, and, for a guest only, what an account adds.

A slide is the tab's icon (`TAB_ICONS`, drawn with `SymbolView`), a heading
that keeps two lines, a line or two of text, then a sample of the screen in
a phone's outline (`DeviceFrame`) that runs under the footer. The samples
(`SlidePreview`) are the screens' own components with made-up values, laid
out at the device's width and scaled down, never screenshots: they come out
in the app's language and change when the screen does.

Outside the slides:

| Where         | Before the last slide | Last slide, guest          | Last slide, otherwise |
| ------------- | --------------------- | -------------------------- | --------------------- |
| top right     | "Skip"                | "Start without an account" | nothing               |
| footer button | "Next"                | "Sign up free"             | "Get started"         |
| under it      | sign-in link (guest)  | sign-in link               | nothing               |

The sign-in link ("I already have an account") is for a player who made
their account on the web. It is on every slide, so they need not read to
the end, and so the footer's height never changes between slides. The route
draws nothing until the session is read (`useAuth`'s `loading`), since
whether the viewer is a guest fixes the slides when the screen mounts.

Where each way out goes (`features/onboarding/onboarding-routes.ts`):

- "Skip" asked for no explanation: home without a tour, or back to Help &
  About when the introduction was replayed from there.
- "Start without an account" and "Get started" open home with
  `?onboarding=tour`, which `useOnboardingTour` reads, clears, and answers
  by raising home's `ScreenTourSheet` half a second later (once the
  introduction has slid away). Home's tour has no other way in, since its
  header's one slot is the person icon.
- "Sign up free" and the sign-in link open home plain and push `/sign-up`
  or `/sign-in` (the `(account)` modal) over it.

The introduction used to end each slide with a button into what the slide
showed (a practice's setup with `?help=tour`, the dojo with its tour, the
AI-game setup). Those went with the layout: two buttons whose labels changed
per slide took the room the sample has now. `SETUP_TOUR_PARAM` and the
`practiceSetup` walk are still in the code, but nothing opens a setup with
them at present.

The position is shown as dots (`PageDots`, read out as "2 of 4"), above the
button. Completion is persisted before navigation. Android's back button
goes one slide back. The account offer (`welcome`) is still not part of
onboarding; it comes at the end of a player's own game or challenge
(`(account)` modal above).

## Practice modules: the shared registry plus a mobile table

Which practice modules exist, and their slugs, come from the registry shared
with the web app (`@blindfold-chess/features/practice-registry`).
`src/navigation/practice-modules.ts` (`MOBILE_PRACTICE_MODULES`) lists the
ones mobile implements, in display order, keyed by registry slug, with only
the mobile-side presentation: icon, i18n namespace, a route directory when it
differs from the slug (quadrants), and whether a `training` screen exists.
The practice tab's list (`(tabs)/practice/index.tsx`, split into challenges
and free play by the registry's `hasChallenge`) and the screen registrations
(`navigation/module-routes.ts`) both read it, so a new module is one entry
there plus its route files (`practice/<route>/index.tsx` and
`(session)/practice/<route>/{session,result}.tsx`);
`src/navigation/__tests__/practice-modules.test.ts` checks each entry's
route files exist. The challenge rules (`MISTAKE_LIMIT`,
`CHALLENGE_TIME_LIMIT`) come from the same package.

**The practice catalogue uses illustrated cards** (`features/practice-list/`).
`PracticeCard` is kept short: the module title with the rank's belt pill
(`RankPill`) beside it, a static worked example (`PracticeCardVisual`, an
80pt board), and one footer line — the journey progress as a chip on the
left (green with the done mark once a single challenge is tried, neutral
for "Tried n / N") and "Details ›" on the right. The description is read
out but not drawn; the setup screen opens with it. The whole card opens
setup, except the pill: on the practice tab it opens the rank's
introduction in a `BottomSheet` (`RankSheet`: `RankGoalCard` and a button
on to the rank screen, nothing else that navigates). Illustrations have
no interactive children, timers or screen-reader stops. Every example is
laid on one band in a pale wash of the player's board colour (`cardGround`:
the theme's light square mixed into the white card, or on the dark scheme the
dark square mixed into the card), the way tiles sit on a table's felt; its
boards and white label tiles are edged with the panels' `panelBorder`
hairline, the answer tile ringed in primary. A neutral grey band was tried
first and read as a sunken field; the light square itself came next, but the
boards' light squares melted into it and the 2pt dark-square frame they then
needed stood out on the Lichess and monotone themes. The previews are sized
on the first frame (`horizontalInset={0}`), not measured, so a card the rank
filter remounts never waits on `onLayout`. `PracticeCardSection` spaces cards without
an enclosing list frame. Boards use the player’s board theme through `StaticBoard`;
small previews omit coordinate letters. Settings and history remain grouped
lists because they do not need practice illustrations.

**The list narrows by rank** (`features/practice-list/`). A practice's rank
is `rankForPracticeMenuType` from `@blindfold-chess/features/dojo-ranks`,
the same function the web's practice badges read. The chips are All plus
every rank at least one mobile practice belongs to (mukyu to 2kyu today;
1kyu and 1dan ask for AI games and would only ever list nothing). A
narrowed list keeps the challenge / free-play sections and drops the ones
left empty; a practice no rank asks for is under All only. Another screen
opens the list narrowed with `/practice?rank=<slug>` (`practiceListHref`);
the list applies the param and clears it with `router.setParams`, because
the tab stays mounted and an uncleared param would not change the next
time, leaving whatever filter the player picked in between. Each row shows
its practice's share of its rank's practice stage, counted from the same
`useDojoJourney` steps as the rank card (`practice-progress.ts`): the done mark
for a single challenge once tried, "n / N" for several (legal moves on
4kyu), nothing for mukyu practices or those without a challenge on their
rank.

**Training mode** (every challenge module, plus quadrants) is
the untimed `training.tsx` beside each module's timed `session.tsx`: it runs
on `useBatchTrainingSession` from `@blindfold-chess/features/practice-session`
with the module's pure question/answer functions, renders inside
`PracticeTrainingScreen` (an optional Skip button under the body, the
score), and is opened by the setup screen's second button
(`onStartTraining` on `PracticeSetupScreen`). It has a header with a × that
ends the run without asking, unlike the timed session, and goes back to
setup with "Training ended". Route planner's training runs its own loop over
`generateProblem` (its problems are not a question batch).

## i18n is a separate dictionary from the web app

Mobile uses i18next (`src/i18n/index.ts`) with its own resources in
`src/i18n/resources/{en,es,ja,pt-BR}.json` (flat, ~300 lines each). It shares
nothing with `apps/web/src/messages/*.json` except the locale helpers from
`@blindfold-chess/features/locale`. A string that exists on both platforms is
therefore edited twice, in two different key schemas, and a feature that
exists only on the web (Daily Puzzle, dojo, articles, …) has no mobile key at
all. `src/i18n/__tests__/parity.test.ts` keeps the four files' key sets equal.
Keys are read with `t("...")`; some call sites build the key from a namespace
variable (for example `features/help/help-pages.ts`), and those sites list the
concrete keys they produce in a comment so that a grep for the full key still
finds them.

iOS draws its own parts (Apple's Sign in with Apple button, system sheets)
in the language it picks for the app, not the one chosen in the app's
settings. The app ships no `.lproj` folders, so the languages are declared in
`ios.infoPlist.CFBundleLocalizations` in `app.json`
(`src/i18n/__tests__/ios-localizations.test.ts` keeps it equal to
`SUPPORTED_LOCALES`); without it iOS falls back to English on every device.
A language picked in the app that differs from the device's still leaves
those parts in the device's language. A change there needs a new native
build.

## Settings are device-local: one global board store, then per module

**Global board preferences.** `GamePreferencesProvider` /
`useGamePreferences` (`src/lib/game-preferences/`, mounted in
`src/app/_layout.tsx`) hold the mobile counterpart of the web's
`GamePreferencesContext`: show coordinates, last-move highlight, piece
visibility and obfuscation, pawn hiding, board theme, board visibility, move
input. The type, defaults and the sanitiser for a stored payload come from
`@blindfold-chess/features/game-preferences`, so both platforms read a stored
object with the same rules; the whole object sits under one AsyncStorage key
(`"GAME_PREFERENCES"`), written by `usePersistentSettings` through a storage
wrapper that sanitises on read. The settings tab edits it, and the AI-game
board components (`ChessBoard`, `BoardPeek`, `ButtonInput`) read it themselves
rather than taking it as props. Fields mobile has no UI for yet
(`enableAutoComplete`, the non-button input modes)
are kept in the object so it stays one type, but nothing reads them.

**An AI game plays under its own snapshot,** as on the web. The setup screen
starts from the global values, lets the player change the per-game ones
(`PerGamePreferences`: the difficulty ladder and the rows it is made of,
`perGameSettingRows`, which the settings tab shares) without writing them
back, and hands the result to the session as the `gamePrefs` route param.
The ladder is one `SelectRow`, like the engine's strength: the row shows
the active level and what it does ("Custom" when the rows below sit on no
level), and the sheet lists the levels with their descriptions. A
`BoardPreview` stays on the screen under it: a sample position drawn under
the unsaved choices, from the chosen colour's side, and left out when the
game has no board at all. Under it the rows a level sets
(`difficultySettingRows`) form their own "Level settings" section, apart
from the rows no level touches (`inGameDisplayRows`, "During the game"),
so that changing a row in the first group, and only there, turns the level
into "Custom"; the settings tab and the session's gear show both groups in
the same order through `perGameSettingRows`.
The session lays it over the global preferences with
`GamePreferencesOverride`, so the board components still just call
`useGamePreferences`; the gear in the session's top row edits that copy
mid-game.

**Per-module practice settings.** Each practice module keeps its own
settings through `useAsyncStorageSettings` (`src/lib/persistent-settings/`,
the AsyncStorage adapter for `usePersistentSettings` from
`@blindfold-chess/features/common/client`), under its own storage key
(`"COORDINATE_QUIZ_SETTINGS"` etc.). The language choice, the haptics
switch and the onboarding flag bypass the hook and use AsyncStorage
directly (`src/i18n/index.ts`, `src/lib/haptics.ts`,
`src/hooks/useOnboardingStatus.ts`). The web app's counterpart for per-module
settings is `useLocalStorageSettings`.

Storage keys differ per platform and nothing syncs, so "shared" means the
same engine and, where the module imports them from
`@blindfold-chess/features`, the same defaults and validation, not synced
values.

## Support: consumable in-app purchases

The app is free, with every feature and no ads, and runs on voluntary
support. Mypage's last row opens `app/support.tsx`, which sells support as
eight consumable in-app purchases, product IDs
`online.blindfoldchess.app.support.<n>` for n = 1, 5, 10, 20, 50, 100, 200,
500 (`features/support/support-products.ts`). Support unlocks nothing, and
the copy says so. On screen it is "Support" (支援), never a word for giving
to charity: App Store Review Guidelines 3.2.1(vi) and 3.2.2(iv) allow
in-app fundraising only for approved nonprofits.

- **Consumables, at fixed amounts.** Guideline 3.1.1 names in-app purchase
  as the way to take tips. The App Store sells only products registered at
  a price, so an amount the player types is not possible. A link to a
  payment page on the web is not allowed in the app outside the United
  States (3.1.1(a)), and an auto-renewing monthly product must keep giving
  something of value, which support does not. The screen shows the price
  string StoreKit returns for the player's storefront; neither code nor
  copy writes an amount.
- **No server verification, no account.** Since support grants nothing, a
  forged purchase gains nothing, so the app finishes each purchase as a
  consumable the moment it goes through and keeps no record: no server, no
  database, no sign-in (a guest can support too). The day support grants
  anything, purchases have to be verified on a server before it is given.
- **iOS only.** The row and the screen are drawn only where
  `isSupportAvailable(Platform.OS)` holds: the Android app is not released
  and has no products in Google Play, and the web export exists only to
  look at layouts.
- **`expo-iap`** talks to StoreKit: an Expo module on StoreKit 2 with a
  config plugin (`"expo-iap"` in `app.json`). RevenueCat was the other
  candidate and was turned down: it is a service for managing what
  purchases unlock, which a design that verifies nothing does not need.
  Only `features/support/use-support-purchase.ts` imports `expo-iap`; it
  connects while the support screen is open and nowhere else, so launch
  never touches StoreKit. The state transitions are a pure reducer
  (`support-purchase-state.ts`) tested without the native module, and the
  web export keeps `expo-iap` in the support route's lazily loaded chunk,
  which the web never opens.
- **No other way to pay is named.** The screen neither mentions nor links
  the web's support page or any outside payment (3.1.1(a)).

To add an amount, do both: add it to `SUPPORT_AMOUNTS`, and create the
consumable with the matching product ID in App Store Connect. The screen
lists only the products the store returns, so one Apple has not approved
yet stays out of the list rather than showing a broken row.

The simulator returns no products, so the screen shows its "unavailable"
text there. Try purchases on a device with a sandbox account, or through
TestFlight. `expo-iap` is a native module: adding or upgrading it needs a
new native build before the screen can work.

## TypeScript 7 works only because Expo no longer loads the compiler

`apps/mobile` is on TypeScript 7 like the rest of the workspace, and that
holds only as long as Expo's CLI never calls the TypeScript **JS API**.
TypeScript 7's npm package exports only `version` and `versionMajorMinor`.
Up to SDK 54, `@expo/cli` resolved the project's `typescript` and called
`ts.sys` / `readConfigFile` / `parseJsonConfigFileContent` to read `paths`
out of `tsconfig.json` for Metro, so under TS7 `expo start` died with
`TypeError: Cannot read properties of undefined (reading
'getCurrentDirectory')` before Metro started, and the app was pinned to 5.9.
From SDK 58 (verified against expo ~58.0.26 / @expo/cli 58 / RN 0.88.1),
`createTypescriptResolver` parses the tsconfig `extends` chain itself and
never loads the compiler.

`tsc --noEmit` passes under either compiler, so typecheck does not catch a
regression. After an SDK upgrade, run `expo start` and request a bundle, or
run `expo export --platform ios --platform android`; if it fails in tsconfig
handling, suspect TypeScript first. `typescript`, `react` and `react-dom` are
listed in `expo.install.exclude` so that `expo install --fix` and expo-doctor
leave them on the workspace versions instead of the SDK's recommended pins.
React must also match the version in `packages/features`, or Metro bundles
two copies; when React Native raises its React peer, raise React across the
workspace.

## Commands

`pnpm --filter mobile dev` (Expo), `lint`, `typecheck`, `test` (Vitest). The
Stockfish wasm is copied in by `copy-stockfish` (`scripts/copy-stockfish.ts`).

To look at screens without a simulator, `npx expo export --platform web`
(react-native-web is a dev dependency) and open the export in Chromium at a
phone viewport. It shows layout and flows; native-only parts differ there —
`NativeTabs` renders as a web tab strip at the top, and sheets and headers
are the web fallbacks — so check those on a device or simulator.
