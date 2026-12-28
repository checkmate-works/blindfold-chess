import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { ModeButtonRow } from "../../../components";
import { ProblemDetailScreen } from "../../../features/problem-detail/ProblemDetailScreen";
import { useProblemRevision } from "../../../features/position-compose/problem-changes";
import { fetchPuzzle } from "../../../features/puzzle/puzzles-api";
import { usePuzzleHelp } from "../../../features/puzzle/use-puzzle-help";
import { useFetchedRecord } from "../../../lib/use-fetched-record";

/**
 * A puzzle's page (the web's `/practice/puzzle/[id]`): the board at the top
 * under its cover of the side to move and the pieces as text, opened by
 * "Show Board" on it (not counted as a peek here, as on the web; see
 * `useDetailBoard`), "About This Puzzle" with the author's description
 * under it (running text under its heading, on no panel: a `ListSection`
 * panel holds rows, not prose), and the footer's two actions side by side: "Start solving" (primary) and
 * "Memorize only", the web's "Just memorize this position" under a label
 * short enough to stay on one line beside it. It pushes
 * `practice/puzzle/memorize`, where the display mode and the memorization
 * time are set before a position-memory run on the puzzle's position
 * (`from=puzzle`), so the position is recreated without being solved. The
 * web's new game from here is not ported (a game in the app starts from the
 * standard position), and its other puzzles are not either: the list is one
 * step back. The comments are at the end of the page, those that contain the
 * solution covered until tapped.
 *
 * Under the board is the line with the puzzle's author and the heart
 * (`useProblemByline`, which says who is shown an author) and "⋯" for Report,
 * which names the puzzle, and Block, so a puzzle can be liked
 * before it is solved, as on the web, and not only from the result screen.
 *
 * The viewer's own problem opens here too, featured or not (from their list,
 * `./mine`), and has the ways to edit and delete it
 * (`OwnProblemSection`). Saving an edit closes the composer onto this page,
 * mounted under it with the content from before, so the page reads the puzzle
 * again whenever one is saved: `useProblemRevision` is in the key of the read.
 * Until the answer comes the old content stays, rather than a spinner.
 *
 * Publishing a puzzle replaces the composer with this page, so that Back does
 * not return to an emptied form; `ProblemDetailScreen` shows the notice that
 * it was published.
 */
export default function PuzzleDetail() {
  const { t } = useTranslation();
  const help = usePuzzleHelp();
  const router = useRouter();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const revision = useProblemRevision(id ?? "");
  const puzzle = useFetchedRecord(`${id}|${revision}`, () =>
    fetchPuzzle(id ?? ""),
  );
  const { loaded } = puzzle;

  return (
    <ProblemDetailScreen
      kind="puzzle"
      record={puzzle}
      title={title ?? t("puzzle.title")}
      loadFailedText={t("puzzle.loadFailed")}
      descriptionTitle={t("puzzle.detail.descriptionSection")}
      help={help}
      showSideToMove
      boardTestID="puzzle-detail-board"
      footer={
        loaded && (
          <ModeButtonRow
            secondary={{
              title: t("puzzle.detail.memorize"),
              icon: "eye-off-outline",
              testID: "puzzle-memorize-only",
              onPress: () =>
                router.push({
                  pathname: "/practice/puzzle/memorize",
                  params: { fen: loaded.fen },
                }),
            }}
            primary={{
              title: t("puzzle.detail.startSolving"),
              icon: "play",
              testID: "puzzle-start",
              onPress: () =>
                router.push({
                  pathname: "/practice/puzzle/session",
                  params: { id: loaded.id },
                }),
            }}
          />
        )
      }
    />
  );
}
