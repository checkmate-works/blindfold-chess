import { useEffect, useRef, type ReactNode } from "react";
import {
  AccessibilityInfo,
  StyleSheet,
  Text,
  View,
  type TextInstance,
} from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "../../components/Button";
import { DoneMark } from "../../components/DoneMark";
import { borderRadius, fontSize, spacing, useTheme } from "../../theme";
import { SwipePager, type SwipePagerHandle } from "./SwipePager";

/** What `MovePracticePager` hands to each card it asks its owner to draw. */
export type MovePracticeCard = {
  /** True only for the card shown. */
  shown: boolean;
  /**
   * Put on the card's first line of text. When the card turns, the screen
   * reader's focus moves there, as a help page's title takes it.
   */
  titleRef: (node: TextInstance | null) => void;
};

type Props = {
  count: number;
  /** The task shown. The owner keeps it and updates it from `onChange`. */
  current: number;
  /** A swipe or a button has moved to another task, `index`. */
  onChange: (index: number) => void;
  /**
   * The inside of task `index`'s card, called for every task. The card's
   * frame, fill and done mark are drawn here, not by the owner.
   */
  renderCard: (index: number, card: MovePracticeCard) => ReactNode;
  /** The tasks already answered correctly. */
  solved: ReadonlySet<number>;
};

/**
 * Move Practice Pager (入力練習のカード送り): the move-input practice's
 * tasks as cards turned sideways, with "Previous | 3 / 11 | Next" under
 * them. Both practices, the keyboard's and the voice input's, use it.
 *
 * @description
 * Only the cards turn. The owner draws the input (the keypad, the
 * microphone) below this pager, fixed, and builds it afresh for each card
 * (`key={current}`): an input inside the swiping row would turn the card
 * under the finger pressing its keys. Because it is built afresh, a move
 * half typed or a microphone still listening is dropped or stopped as the
 * card turns (`useVoiceMoveInput` stops when it unmounts). The whole
 * practice as eleven pages of a `PagedSheet` was not taken: it would mount
 * a keypad or a microphone on every page.
 *
 * The position is "3 / 11" in text, not dots. Apple's HIG (Page controls)
 * says "More than about 10 dots are hard to count at a glance." (read on
 * developer.apple.com on 2026-12-19), and the practices have 10 and 11
 * tasks, just past that line. Numbers stay exact past ten and make the two
 * practices look alike. A `ProgressBar` was not taken either: it reads as
 * progress, yet it would shrink when a swipe goes back. Previous and Next
 * are there for whoever does not know the swipe or does not use it, as
 * under a help sheet. On the last card Next becomes Start over, which
 * jumps to the first card without the animation: an animated scroll back
 * across ten cards lands on each card on the way, and each landing would
 * call `onChange` and rebuild the owner's input.
 *
 * A card answered correctly keeps a `DoneMark` in its corner until the
 * practice closes (the owner keeps `solved`): the cards can be visited in
 * any order, so the card itself has to say which are done. Next is the
 * primary button while the card shown is solved, and an outline one
 * otherwise, as Next was in the practices before the cards: the next step
 * is lit once this one is done.
 *
 * Turning a card, by a swipe or a button, moves the screen reader's focus
 * to the new card's first line (`titleRef`), as turning a help page moves
 * it to the page's title. Not on mounting: the sheet's opening places the
 * focus then.
 *
 * Use it inside a `BottomSheet`, edge to edge (`PagedSheet`'s `detail` is
 * edge to edge): the row of cards spans the whole sheet so that a card
 * slides in from its edge, and this part draws the side margins of the
 * cards and of the row of buttons itself.
 */
export function MovePracticePager({
  count,
  current,
  onChange,
  renderCard,
  solved,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const pager = useRef<SwipePagerHandle>(null);
  const titleRefs = useRef<(TextInstance | null)[]>([]);
  // Set when a card turns, so mounting does not move the reader's focus.
  const focusTitleOnTurn = useRef(false);

  useEffect(() => {
    if (!focusTitleOnTurn.current) return;
    focusTitleOnTurn.current = false;
    const title = titleRefs.current[current];
    if (title) AccessibilityInfo.sendAccessibilityEvent(title, "focus");
  }, [current]);

  if (count === 0) return null;

  const isFirst = current <= 0;
  const isLast = current >= count - 1;

  const onTurned = (next: number) => {
    focusTitleOnTurn.current = true;
    onChange(next);
  };

  return (
    <View style={styles.root}>
      <SwipePager
        ref={pager}
        testID="practice-pager"
        pageTestID="practice-card"
        count={count}
        current={current}
        // Read only as the pager mounts.
        startAt={current}
        onTurned={onTurned}
        renderPage={(i, shown) => (
          <View style={styles.slot}>
            <View style={[styles.card, { backgroundColor: colors.muted }]}>
              {renderCard(i, {
                shown,
                titleRef: (node) => {
                  titleRefs.current[i] = node;
                },
              })}
              {solved.has(i) && (
                <View style={styles.mark}>
                  <DoneMark size="sm" label={t("movePractice.solved")} />
                </View>
              )}
            </View>
          </View>
        )}
      />
      <View style={styles.controls}>
        <Button
          title={t("movePractice.previous")}
          variant="outline"
          size="sm"
          disabled={isFirst}
          onPress={() => pager.current?.turnTo(current - 1)}
          testID="practice-previous"
        />
        <Text
          accessibilityLabel={t("movePractice.position", {
            current: current + 1,
            total: count,
          })}
          style={[
            styles.position,
            styles.pushedRight,
            { color: colors.mutedForeground },
          ]}
          testID="practice-position"
        >
          {`${current + 1} / ${count}`}
        </Text>
        <Button
          title={isLast ? t("movePractice.restart") : t("movePractice.next")}
          variant={solved.has(current) ? "primary" : "outline"}
          size="sm"
          style={styles.pushedRight}
          onPress={() =>
            isLast
              ? pager.current?.turnTo(0, { animated: false })
              : pager.current?.turnTo(current + 1)
          }
          testID="practice-next"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.md,
  },
  slot: {
    flex: 1,
    paddingHorizontal: spacing.lg,
  },
  card: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: borderRadius.md,
  },
  mark: {
    position: "absolute",
    top: spacing.sm,
    right: spacing.sm,
  },
  // The row wraps once large text sizes make the two buttons and the
  // position wider than the sheet. `justifyContent: "space-between"` would
  // put a wrapped Next at the start of its line, under Previous, so the
  // position and Next each take an automatic left margin instead: on one
  // line the free room splits evenly between the two margins, which looks
  // the same as space-between, and on a wrapped line Next still sits at
  // the right, with the position above it.
  controls: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  pushedRight: {
    marginLeft: "auto",
  },
  position: {
    fontSize: fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
});
