import type { Href } from "expo-router";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { RankRequirement } from "@blindfold-chess/features/dojo-ranks";
import type { RankJourney } from "@blindfold-chess/features/dojo-journey";

import { DoneMark, ListIcon, ListRow, ListSection } from "../../components";
import { openWebPage } from "../../lib/web-pages";
import {
  GAME_REQUIREMENT_ICON,
  isGameRequirement,
  requirementLabel,
  requirementTarget,
} from "./requirements";

/**
 * What a rank asks for, one row per requirement, each marked met once it
 * is: the leading icon keeps telling the kind of requirement (a challenge,
 * an exam problem, the web) and the done mark (`DoneMark`) at the row's end
 * says it is met, the same mark as every other finished thing. A challenge
 * not passed yet that has a best score (signed in, tried at least once)
 * says how far it is from the bar ("Best 38 / needed 40") in place of the
 * hint to take it, so the player sees how close they are before starting;
 * without a score the hint stays.
 *
 * The rows are the exam stage of the rank's journey, so a row is met
 * exactly when that stage counts it (and every row of a rank already held
 * is). A challenge row opens the module's setup screen, where the
 * challenge starts, set to the piece or orientation the requirement names
 * (`requirementTarget`); an exam-problem row opens the rank's exam; a game
 * row (1kyu's and 1dan's win against the AI) opens the AI-game setup, since
 * a won game's result report is graded for it; a challenge the app has no
 * module for opens the web page where it is met, and says so.
 *
 * The screen passes the journey from its own `useDojoJourney`, so a screen
 * that also shows the stages reads and syncs the progress once.
 *
 * `alsoMet` marks one more requirement met than the journey knows of: the
 * one a run has just met, which the journey only learns at its next sync.
 * `openScreen` replaces the push of a row's screen, for a list drawn
 * inside the session modal, which must close before a root-stack screen
 * can open (`useOpenRootScreen`).
 */
export function RankRequirementList({
  journey,
  title,
  alsoMet,
  openScreen,
}: {
  readonly journey: RankJourney;
  readonly title?: string;
  readonly alsoMet?: RankRequirement;
  readonly openScreen?: (href: Href) => void;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const slug = journey.rank;
  const held = journey.standing === "achieved";
  const rows = journey.steps.flatMap((step) =>
    step.kind === "requirement"
      ? [
          {
            requirement: step.requirement,
            met: step.done || step.requirement === alsoMet,
            bestScore: step.bestScore,
          },
        ]
      : [],
  );
  const hasWebOnly = rows.some(
    ({ requirement }) => requirementTarget(requirement).kind === "web",
  );

  const subtitleOf = (
    requirement: RankRequirement,
    met: boolean,
    bestScore: number | undefined,
  ) => {
    if (met) return t("dojo.met");
    if (requirement.type === "challenge_score" && bestScore !== undefined) {
      return t("dojo.bestOfRequired", {
        best: bestScore,
        required: requirement.minScore,
      });
    }
    if (requirement.type === "exam_problem") return t("dojo.exam.hint");
    // The requirement's line is kept short; what a qualifying game needs
    // beyond it goes here, and in full on the AI-game setup's ribbon.
    if (requirement.type === "game_publish_win_hidden_board") {
      return t("dojo.gameHintHiddenBoard", { maxPeeks: requirement.maxPeeks });
    }
    if (isGameRequirement(requirement)) return t("dojo.gameHint");
    return requirementTarget(requirement).kind === "practice"
      ? t("dojo.challengeHint")
      : t("dojo.webOnly");
  };

  return (
    <ListSection
      title={title}
      footer={hasWebOnly && !held ? t("dojo.webOnlyNote") : undefined}
    >
      {rows.map(({ requirement, met, bestScore }, index) => {
        const target = requirementTarget(requirement);
        return (
          <ListRow
            key={index}
            testID={`requirement-${slug}-${index}`}
            leading={
              <ListIcon
                ionicon={
                  target.kind === "web"
                    ? "globe-outline"
                    : requirement.type === "exam_problem"
                      ? "school-outline"
                      : isGameRequirement(requirement)
                        ? GAME_REQUIREMENT_ICON
                        : "stopwatch-outline"
                }
              />
            }
            title={requirementLabel(requirement, t)}
            subtitle={subtitleOf(requirement, met, bestScore)}
            trailing={met ? <DoneMark /> : undefined}
            accessory={target.kind === "web" ? "external" : "chevron"}
            onPress={() =>
              target.kind === "practice"
                ? (openScreen ?? router.push)(target.pathname as Href)
                : openWebPage(target.path, i18n.language)
            }
          />
        );
      })}
    </ListSection>
  );
}
