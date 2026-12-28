import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { parseDisplayMode } from "@blindfold-chess/features/position-memory";

import { Button } from "../../../components";
import { featuredProblemSessionParams } from "../../../features/fen/lib/route-params";
import { useProblemRevision } from "../../../features/position-compose/problem-changes";
import { MemorizeSettingsSection } from "../../../features/position-memory/MemorizeSettingsSection";
import { fetchMemoryPosition } from "../../../features/position-memory/memory-positions-api";
import { usePositionMemorySettings } from "../../../features/position-memory/settings";
import { usePositionMemoryHelp } from "../../../features/position-memory/use-position-memory-help";
import { ProblemDetailScreen } from "../../../features/problem-detail/ProblemDetailScreen";
import { useFetchedRecord } from "../../../lib/use-fetched-record";

/**
 * A featured position-memory problem's page (the web's
 * `/practice/position-memory/[id]`), laid out as a puzzle's page is: the
 * board at the top under its cover of the pieces as text (without the side
 * to move, as the web leaves it out here), opened by "Show Board" on it,
 * the author's description under it (running text under its heading, on
 * no panel: a `ListSection` panel holds rows, not prose), then the display mode (memorise from the board or from the piece list) and the
 * memorization time — the web's start form, both kept across problems —
 * and Start in the footer. Under the board is the line with the problem's
 * author and the heart (`useProblemByline`, which says who is shown an
 * author; Report and Block are on the profile the author's name opens). The
 * web's other problems and forks are not ported: neither is checked when it
 * is written, and the app shows of another member only what is. The comments
 * are at the end of the page.
 *
 * The viewer's own problem opens here too, featured or not (from their list,
 * `./mine`), and has the ways to edit and delete it
 * (`OwnProblemSection`). Saving an edit closes the composer onto this page,
 * mounted under it with the content from before, so the page reads the problem
 * again whenever one is saved: `useProblemRevision` is in the key of the read.
 * Until the answer comes the old content stays, rather than a spinner.
 *
 * Publishing one lands here, with the notice that says so
 * (`ProblemDetailScreen` draws it).
 */
export default function MemoryPositionDetail() {
  const { t } = useTranslation();
  const help = usePositionMemoryHelp();
  const router = useRouter();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { settings, updateSettings } = usePositionMemorySettings();
  const revision = useProblemRevision(id ?? "");
  const position = useFetchedRecord(`${id}|${revision}`, () =>
    fetchMemoryPosition(id ?? ""),
  );
  const { loaded } = position;

  return (
    <ProblemDetailScreen
      kind="memoryPosition"
      record={position}
      title={title ?? t("practice.positionMemory.title")}
      loadFailedText={t("positionMemory.list.loadFailed")}
      descriptionTitle={t("positionMemory.detail.descriptionSection")}
      help={help}
      showSideToMove={false}
      boardTestID="memory-position-detail-board"
      footer={
        loaded && (
          <Button
            title={t("positionMemory.detail.start")}
            icon="play"
            size="lg"
            fullWidth
            testID="memory-position-start"
            onPress={() =>
              router.push({
                pathname: "/practice/position-memory/session",
                params: featuredProblemSessionParams({
                  id: loaded.id,
                  fen: loaded.fen,
                  seconds: settings.memorizeSeconds,
                  display: parseDisplayMode(settings.displayMode),
                }),
              })
            }
          />
        )
      }
    >
      <MemorizeSettingsSection
        settings={settings}
        updateSettings={updateSettings}
      />
    </ProblemDetailScreen>
  );
}
