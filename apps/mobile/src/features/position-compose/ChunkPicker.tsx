import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { ReactNode } from "react";
import { POSITION_DRAFT_MAX_TAG_IDS } from "@blindfold-chess/features/position-draft";

import { mayHaveUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import {
  BOARD_THUMB_SIZE,
  BoardThumb,
  ListRow,
  ListSection,
  Screen,
  SectionTitle,
  SkeletonListRow,
} from "../../components";
import { chunkAuthorName, chunkStatusLabel } from "../chunks/ChunkRow";
import { fetchChunks, type ChunkSummary } from "../chunks/chunks-api";
import { ModerationSnackbar } from "../moderation";
import { ProblemListSections } from "../problem-list/ProblemListSections";
import { usePagedProblems } from "../problem-list/use-paged-problems";
import { usePositionTags } from "./use-position-tags";
import { ScreenNoticeSnackbar } from "../../navigation/ScreenNoticeSnackbar";
import {
  borderRadius,
  fontSize,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";

/**
 * The chunks to link a problem to: first those chosen when the screen was
 * opened, then every chunk, a page at a time. As with the themes, a tap
 * takes effect at once and Back finishes. A whole screen; who holds the
 * choice is the caller's: the problem being written (`ComposeChunksScreen`)
 * or a suggestion for another member's problem.
 *
 * @description
 * A chunk is text another member wrote, so this screen meets the three
 * conditions of every screen that shows some:
 *
 * 1. It is closed to anyone who could neither report nor block: without an
 *    account with a username the sign-up offer stands here and no chunk is
 *    asked for.
 * 2. Both reads drop what this viewer may not see: the list (`GET /chunks`)
 *    and the chosen ones (`GET /position-tags`). They send another member's
 *    chunk only once the text check has passed it, by an author the app can
 *    name, never across a block and never one the viewer reported. Both are
 *    read again when the viewer comes back to the screen.
 * 3. Report and Block are one tap away, on the chunk's own page, which the
 *    button at the end of each row opens. The row itself is taken by
 *    choosing. That page closes onto this screen after either, so the
 *    notices it leaves are drawn here.
 *
 * The titles are drawn as plain text, as written.
 *
 * The chosen ones have a section of their own because a chunk the draft
 * holds may be many pages down the list. The section does not grow or shrink
 * with the taps: rows moving under the finger would make the next tap land
 * on another chunk, and a chunk removed by mistake is still there to take
 * back. One that the server does not send (its author blocked, say) keeps a
 * row without its text, or it could never be removed.
 *
 * `excludedIds` are left out of the list: the chunks a problem already has,
 * when what is chosen is what to add to it.
 */
export function ChunkPicker({
  selected: held,
  onChange,
  excludedIds = NO_IDS,
  signUpOffer,
}: {
  /** `null` while there is nothing to choose for (the screen draws empty). */
  selected: readonly string[] | null;
  onChange: (chunkIds: readonly string[]) => void;
  excludedIds?: readonly string[];
  /** What stands here for someone without an account with a username. */
  signUpOffer: ReactNode;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const isMember = mayHaveUsername(auth);
  const list = usePagedProblems(
    useCallback((page: number) => fetchChunks("all", page), []),
    isMember,
  );
  const listed: readonly ChunkSummary[] =
    list.state.status === "loaded" ? list.state.problems : NO_CHUNKS;

  const selected = held ?? NO_IDS;
  const [openedWith] = useState(selected);
  // Also one chosen here that has left the list since, or that came with the
  // server's version of the draft: it would have no row otherwise.
  const sectionIds = [
    ...openedWith,
    ...selected.filter(
      (id) =>
        !openedWith.includes(id) && !listed.some((chunk) => chunk.id === id),
    ),
  ];
  const tags = usePositionTags(isMember ? sectionIds : NO_IDS);

  if (auth.status !== "loading" && !isMember) {
    return (
      <Screen edges={["bottom"]} style={styles.offer}>
        {signUpOffer}
      </Screen>
    );
  }
  if (held === null) return <Screen edges={["bottom"]}>{null}</Screen>;

  const full = selected.length >= POSITION_DRAFT_MAX_TAG_IDS;
  const toggle = (id: string) =>
    onChange(
      selected.includes(id)
        ? selected.filter((other) => other !== id)
        : [...selected, id],
    );
  const rowProps = (id: string) => {
    const chosen = selected.includes(id);
    return {
      chosen,
      disabled: full && !chosen,
      onToggle: () => toggle(id),
    };
  };
  const chunkOf = (id: string) =>
    tags.chunksById.get(id) ?? listed.find((chunk) => chunk.id === id);
  const sectionFailed =
    tags.status === "failed" && sectionIds.some((id) => !chunkOf(id));

  return (
    <Screen edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.count, { color: colors.mutedForeground }]}>
          {t("positionCompose.tags.selectedCount", {
            count: selected.length,
            max: POSITION_DRAFT_MAX_TAG_IDS,
          })}
        </Text>
        {sectionIds.length > 0 && (
          <ListSection title={t("positionCompose.tags.selectedSection")}>
            {sectionIds.map((id, index) => {
              const chunk = chunkOf(id);
              if (chunk) {
                return <ChunkChoice key={id} chunk={chunk} {...rowProps(id)} />;
              }
              if (tags.status === "loading") {
                return (
                  <SkeletonListRow
                    key={id}
                    index={index}
                    subtitle
                    leadingSize={BOARD_THUMB_SIZE}
                  />
                );
              }
              // After a failed read the one row below offers to try again.
              if (tags.status === "failed") return null;
              const { chosen, disabled, onToggle } = rowProps(id);
              return (
                <ListRow
                  key={id}
                  title={t("positionCompose.tags.chunkUnavailable")}
                  subtitle={t("positionCompose.tags.chunkUnavailableHint")}
                  leading={<View style={styles.noBoard} />}
                  accessory={chosen ? "check" : "none"}
                  trailing={
                    chosen ? undefined : <View style={styles.checkRoom} />
                  }
                  disabled={disabled}
                  onPress={onToggle}
                  testID={`compose-chunk-unavailable-${index}`}
                />
              );
            })}
            {sectionFailed && (
              <ListRow
                title={t("problemList.loadFailed")}
                subtitle={t("problemList.tapToRetry")}
                accessory="none"
                onPress={tags.reload}
                testID="compose-chunks-selected-failed"
              />
            )}
          </ListSection>
        )}
        <SectionTitle style={styles.allTitle}>
          {t("positionCompose.tags.allChunks")}
        </SectionTitle>
        <ProblemListSections
          list={list}
          renderRow={(chunk) =>
            excludedIds.includes(chunk.id) ? null : (
              <ChunkChoice
                key={chunk.id}
                chunk={chunk}
                {...rowProps(chunk.id)}
              />
            )
          }
          empty={
            <ListSection>
              <ListRow
                title={t("chunks.list.empty.all")}
                testID="compose-chunks-empty"
              />
            </ListSection>
          }
          subtitle
          testID="compose-chunks"
        />
      </ScrollView>
      <ScreenNoticeSnackbar />
      <ModerationSnackbar />
    </Screen>
  );
}

const NO_IDS: readonly string[] = [];
const NO_CHUNKS: readonly ChunkSummary[] = [];

/** One chunk: the row chooses it, the button at its end opens its page. */
function ChunkChoice({
  chunk,
  chosen,
  disabled,
  onToggle,
}: {
  chunk: ChunkSummary;
  chosen: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <View style={styles.choice}>
      <View style={styles.choiceRow}>
        <ListRow
          leading={<BoardThumb fen={chunk.representativeFen} />}
          title={chunk.title}
          subtitle={t("chunks.list.rowDetail", {
            status: chunkStatusLabel(t, chunk.status),
            author: chunkAuthorName(t, chunk),
          })}
          accessory={chosen ? "check" : "none"}
          // Keeps the check mark's room, so that the title does not wrap
          // anew, and the rows below do not move, as it comes and goes.
          trailing={chosen ? undefined : <View style={styles.checkRoom} />}
          disabled={disabled}
          onPress={onToggle}
          testID={`compose-chunk-${chunk.slug}`}
        />
      </View>
      <Pressable
        onPress={() =>
          router.push({
            pathname: "/chunks/[slug]",
            params: { slug: chunk.slug, title: chunk.title },
          })
        }
        accessibilityRole="button"
        accessibilityLabel={t("positionCompose.tags.openChunk", {
          title: chunk.title,
        })}
        testID={`compose-chunk-${chunk.slug}-open`}
        style={({ pressed }) => [
          styles.open,
          pressed && { backgroundColor: colors.muted },
        ]}
      >
        <Ionicons
          name="information-circle-outline"
          size={22}
          color={colors.linkPrimary}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  offer: {
    padding: spacing.md,
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  count: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  allTitle: {
    marginTop: spacing.sm,
  },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: spacing.xs,
  },
  choiceRow: {
    flex: 1,
  },
  open: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    borderRadius: borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  checkRoom: {
    width: 20,
  },
  noBoard: {
    width: BOARD_THUMB_SIZE,
    height: BOARD_THUMB_SIZE,
  },
});
