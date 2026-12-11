import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  EARNED_RANK_SLUGS,
  rankStanding,
} from "@blindfold-chess/features/dojo-ranks";
import { PRACTICE_MODULE_REGISTRY } from "@blindfold-chess/features/practice-registry";

import { Button, ListRow, ListSection } from "../../components";
import type { GamePreferences } from "@blindfold-chess/features/game-preferences";

import { GamePreferencesOverride } from "../../lib/game-preferences";
import { CloseIconButton } from "../../navigation/CloseIconButton";
import { HeaderIconButton } from "../../navigation/HeaderIconButton";
import { MOBILE_PRACTICE_MODULES } from "../../navigation/practice-modules";
import { SessionTopBar } from "../../navigation/SessionTopBar";
import { spacing } from "../../theme";
import { AvatarPicker } from "../account/AvatarPicker";
import { ProfileHeading } from "../account/ProfileHeading";
import { sampleExpActivity } from "../activity/activity-sample";
import { ExpActivitySectionPreview } from "../activity/ExpActivitySection";
import { ButtonInput } from "../ai-game/components/ButtonInput";
import { GameInfo } from "../ai-game/components/GameInfo";
import { InlineBoard } from "../ai-game/components/InlineBoard";
import { BeltBadge } from "../dojo/BeltBadge";
import { RankGoalCard } from "../dojo/RankGoalCard";
import { RankLadder } from "../dojo/RankLadder";
import { PracticeCard } from "../practice-list/PracticeCard";
import { PracticeCardSection } from "../practice-list/PracticeCardSection";
import type { OnboardingSlide } from "./slides";

const noop = () => {};

const CHALLENGE_SLUGS = new Set<string>(
  PRACTICE_MODULE_REGISTRY.filter((m) => m.hasChallenge).map(
    (m) => m.slugKebab,
  ),
);

/** The practice tab's first challenges, as many as the frame can show. */
const SAMPLE_PRACTICES = MOBILE_PRACTICE_MODULES.filter((m) =>
  CHALLENGE_SLUGS.has(m.slug),
).slice(0, 3);

/** The practice tab's top: the challenge section's first cards. */
function PracticePreview() {
  const { t } = useTranslation();
  return (
    <PracticeCardSection title={t("practice.challengeSection")}>
      {SAMPLE_PRACTICES.map((module) => (
        <PracticeCard key={module.slug} module={module} />
      ))}
    </PracticeCardSection>
  );
}

/**
 * The dojo as a player with no rank yet finds it: the ladder, the first
 * goal, then the road to black belt. It is what opening the dojo after the
 * introduction shows; a sample with ranks already earned would be more
 * colourful and would not match.
 */
function DojoPreview() {
  const { t } = useTranslation();
  const [first] = EARNED_RANK_SLUGS;
  return (
    <View style={styles.tab}>
      <RankLadder highest={undefined} />
      <RankGoalCard slug={first} eyebrow={t("dojo.nextRank")} />
      <ListSection title={t("dojo.journeyTitle")}>
        {EARNED_RANK_SLUGS.map((slug) => (
          <ListRow
            key={slug}
            leading={<BeltBadge slug={slug} />}
            title={t(`ranks.names.${slug}`)}
            subtitle={t(`ranks.criteria.${slug}`)}
            // dojo.status.achieved, dojo.status.next, dojo.status.locked
            value={t(`dojo.status.${rankStanding(slug, undefined)}`)}
          />
        ))}
      </ListSection>
    </View>
  );
}

/** A game two plies in: 1. e4 e5, White (the player) to move. */
const SAMPLE_GAME = {
  fen: "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
  moves: ["e4", "e5"],
  aiMove: "1... e5",
  typed: "Nf3",
  skillLevel: 5,
} as const;

/**
 * The side of the panel that stands for the board. At the board's real
 * size it fills the frame and pushes the keypad, the part that shows how a
 * blindfold game is played, out of sight under the footer.
 */
const SAMPLE_BOARD_SIZE = 240;

/** The sample is a blindfold game whatever the player's own setting is. */
const BLINDFOLD: Partial<GamePreferences> = { boardVisibility: "never" };

/**
 * An AI game in progress, played blind, as the game screen lays it out: the
 * top row (the ×, whose turn it is, and the moves, settings and game menu
 * buttons; no flip, which a blind game does not offer), the panel that
 * stands where the board would be, carrying the engine's reply and the
 * position check, and the keypad with the player's answer typed in.
 */
function PlayPreview() {
  const { t } = useTranslation();
  return (
    <GamePreferencesOverride overrides={BLINDFOLD} onUpdate={noop}>
      <View style={styles.play}>
        <View style={styles.topBar}>
          <SessionTopBar
            close={<CloseIconButton onPress={noop} testID="preview-close" />}
          >
            <View style={styles.topRow}>
              <GameInfo
                isPlayerTurn
                isAiThinking={false}
                gameStatus="in_progress"
                skillLevel={SAMPLE_GAME.skillLevel}
              />
              <HeaderIconButton
                icon="list"
                accessibilityLabel={t("aiGame.session.moves")}
                onPress={noop}
              />
              <HeaderIconButton
                icon="settings-outline"
                accessibilityLabel={t("common.gameSettings")}
                onPress={noop}
              />
              <HeaderIconButton
                icon="ellipsis-horizontal"
                accessibilityLabel={t("aiGame.session.gameMenu")}
                onPress={noop}
              />
            </View>
          </SessionTopBar>
        </View>
        <InlineBoard
          fen={SAMPLE_GAME.fen}
          moves={[...SAMPLE_GAME.moves]}
          playerColor="white"
          flipped={false}
          revealed={false}
          onReveal={noop}
          thinking={false}
          announcedAiMove={SAMPLE_GAME.aiMove}
          maxSize={SAMPLE_BOARD_SIZE}
          coveredAction={
            <Button
              title={t("aiGame.session.positionCheck")}
              icon="grid-outline"
              variant="outline"
              size="sm"
              onPress={noop}
            />
          }
        />
        <ButtonInput
          fen={SAMPLE_GAME.fen}
          onSubmit={noop}
          demo={{ input: SAMPLE_GAME.typed, submittable: true }}
        />
      </View>
    </GamePreferencesOverride>
  );
}

/** The made-up Exp of the sample account. */
const SAMPLE_TOTAL_EXP = 2480;

/**
 * Mypage with an account: the heading with its level bar over a week of
 * activity (`sampleExpActivity`, a made-up week on this week's dates).
 */
function AccountPreview() {
  const { t } = useTranslation();
  const [activity] = useState(() => sampleExpActivity(new Date()));
  return (
    <View style={styles.tab}>
      <ProfileHeading
        username={t("mypage.preview.username")}
        totalExp={SAMPLE_TOTAL_EXP}
        avatar={<AvatarPicker avatarUrl={null} />}
      />
      <ExpActivitySectionPreview activity={activity} />
    </View>
  );
}

/**
 * The sample screen an introduction slide shows inside its `DeviceFrame`.
 *
 * @description
 * Each is the screen's own components drawn with made-up values, not a
 * screenshot. A screenshot has to be retaken per language and after every
 * change to the screen, and adds to the app's size; components come out in
 * the app's language and change when the screen does. The frame is what
 * makes them take no touches and hides them from screen readers.
 */
export function SlidePreview({ slide }: { readonly slide: OnboardingSlide }) {
  switch (slide) {
    case "practice":
      return <PracticePreview />;
    case "dojo":
      return <DojoPreview />;
    case "play":
      return <PlayPreview />;
    case "account":
      return <AccountPreview />;
  }
}

const styles = StyleSheet.create({
  // The gap between a tab's blocks (`TabScrollView`).
  tab: {
    gap: spacing.xl,
  },
  play: {
    gap: spacing.md,
  },
  // The game screen's top bar runs from the screen's edge with its own
  // inset, where the frame's body is already inset.
  topBar: {
    marginHorizontal: -spacing.md,
  },
  // The game screen's `topRow`.
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    gap: spacing.xs,
  },
});
