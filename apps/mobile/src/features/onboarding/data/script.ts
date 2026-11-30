/**
 * The mentor's onboarding script.
 *
 * It explains nothing: whoever installed a blindfold-chess app already knows
 * what blindfold chess is, so the mentor greets in one line and goes
 * straight to asking where to start. Nor does it ask how well the player
 * plays: a self-assessment would only serve to pick a destination for them,
 * and here the player picks the destination themselves — a game, a practice,
 * or the first guide — and the mentor adds one line on how it works before
 * the start button.
 */
import {
  GETTING_STARTED_ENDGAME_FEN,
  STARTING_FEN,
} from "@blindfold-chess/features/chess-core/fen";

import type { MobilePracticeModule } from "../../../navigation/practice-modules";

/**
 * The practices the chat offers; each opens its untimed training. Checked
 * against the practice-module slugs, since a choice card draws the module's
 * own practice-tab picture (`PracticeCardVisual`) for it.
 */
export const ONBOARDING_PRACTICES = [
  "coordinate-quiz",
  "square-colors",
  "route-planner",
] as const satisfies readonly MobilePracticeModule["slug"][];

/** The practices the chat offers; each opens its untimed training. */
export type OnboardingPractice = (typeof ONBOARDING_PRACTICES)[number];

/**
 * Where the onboarding chat sends the player when it ends. The routes each
 * one opens, and the tab put underneath, are in `onboarding-routes.ts`.
 */
export type OnboardingDestination =
  | { kind: "ai-game"; start: "endgame" | "standard" }
  | { kind: "training"; practice: OnboardingPractice }
  | { kind: "practice-list" }
  | { kind: "guide" };

/** What a choice card draws beside its text. */
export type ChoiceVisual =
  | { kind: "tab"; tab: "play" | "practice" | "learn" }
  | { kind: "board"; fen: string }
  | { kind: "practice"; slug: OnboardingPractice };

/**
 * One answer to a question, drawn as a card under it.
 *
 * Most choices lead on to another step (`nextId`): the mentor says how the
 * chosen thing works and offers a start button, so a mistaken tap can still
 * be taken back ("choose something else"). A choice with a `destination`
 * ends the chat the moment it is tapped, with no line and no button: it is
 * for the player who has said they will pick for themselves (browse the
 * practice list), and the list needs no explanation of how to start, so
 * anything in between would only keep them waiting.
 */
export type ScriptChoice = {
  id: string;
  labelKey: string;
  descriptionKey?: string;
  visual?: ChoiceVisual;
  /** A small pill on the card (the endgame's "Recommended"). */
  badgeKey?: string;
  /** Drawn as a plain text row under the cards (browse the list myself). */
  quiet?: boolean;
} & ({ nextId: string } | { destination: OnboardingDestination });

/**
 * One line of the mentor's script.
 *
 * - `statement` — the mentor says it and goes straight on to `nextId`; the
 *   player taps nothing.
 * - `question` — the mentor asks, the player picks one of `choices`, and
 *   the choice decides the next step (or ends the chat; see `ScriptChoice`).
 * - `finish` — the last line, with a button (`ctaKey`) that ends onboarding
 *   and opens `destination`.
 */
export type ScriptStep =
  | { id: string; type: "statement"; textKey: string; nextId: string }
  | { id: string; type: "question"; textKey: string; choices: ScriptChoice[] }
  | {
      id: string;
      type: "finish";
      textKey: string;
      ctaKey: string;
      destination: OnboardingDestination;
    };

export const ONBOARDING_START_ID = "start";

export const ONBOARDING_SCRIPT: Record<string, ScriptStep> = {
  start: {
    id: "start",
    type: "statement",
    textKey: "onboarding.script.greeting",
    nextId: "first_step",
  },
  // Three ways in, in the order and with the icons of the app's own tabs
  // (Play, Practice, Learn), so the answer doubles as a map of the app. A
  // play-or-not question would leave no way in for someone who wants to
  // read first; the guide is its own answer rather than a fourth practice
  // card because it is not a practice.
  first_step: {
    id: "first_step",
    type: "question",
    textKey: "onboarding.script.firstStep",
    choices: [
      {
        id: "play",
        labelKey: "onboarding.script.choicePlay",
        visual: { kind: "tab", tab: "play" },
        nextId: "position",
      },
      {
        id: "practice",
        labelKey: "onboarding.script.choicePractice",
        visual: { kind: "tab", tab: "practice" },
        nextId: "practice_pick",
      },
      {
        id: "learn",
        labelKey: "onboarding.script.choiceLearn",
        visual: { kind: "tab", tab: "learn" },
        nextId: "finish_guide",
      },
    ],
  },
  // The starting position, chosen from a picture of each board. The endgame
  // comes first and is recommended: with three pieces the game can be
  // followed without looking, a likelier first success than holding the
  // standard start's thirty-two pieces in one's head.
  position: {
    id: "position",
    type: "question",
    textKey: "onboarding.script.position",
    choices: [
      {
        id: "endgame",
        labelKey: "onboarding.script.choiceEndgame",
        descriptionKey: "onboarding.script.choiceEndgameDescription",
        visual: { kind: "board", fen: GETTING_STARTED_ENDGAME_FEN },
        badgeKey: "onboarding.script.recommended",
        nextId: "finish_endgame",
      },
      {
        id: "standard",
        labelKey: "onboarding.script.choiceStandard",
        descriptionKey: "onboarding.script.choiceStandardDescription",
        visual: { kind: "board", fen: STARTING_FEN },
        nextId: "finish_standard",
      },
    ],
  },
  // Three practices, each with the same picture as its practice-tab card,
  // so the player recognises it later in the list. Each opens untimed
  // training: a first run with a clock and a mistake limit is too soon.
  // The labels are the practice tab's own titles (practice.<i18nKey>.title).
  practice_pick: {
    id: "practice_pick",
    type: "question",
    textKey: "onboarding.script.practicePick",
    choices: [
      {
        id: "coordinate-quiz",
        labelKey: "practice.coordinateQuiz.title",
        descriptionKey: "onboarding.script.coordinateQuizDescription",
        visual: { kind: "practice", slug: "coordinate-quiz" },
        nextId: "finish_coordinate_quiz",
      },
      {
        id: "square-colors",
        labelKey: "practice.squareColors.title",
        descriptionKey: "onboarding.script.squareColorsDescription",
        visual: { kind: "practice", slug: "square-colors" },
        nextId: "finish_square_colors",
      },
      {
        id: "route-planner",
        labelKey: "practice.routePlanner.title",
        descriptionKey: "onboarding.script.routePlannerDescription",
        visual: { kind: "practice", slug: "route-planner" },
        nextId: "finish_route_planner",
      },
      {
        id: "browse",
        labelKey: "onboarding.script.choiceBrowse",
        quiet: true,
        destination: { kind: "practice-list" },
      },
    ],
  },
  // Before a game the mentor says only which side the player has and, for
  // the endgame, what to do with it. The AI's level and the way to look at
  // the board are left unsaid: the level was chosen for the player and asks
  // nothing of them, and the session's own controls show how to uncover the
  // board, so a line about either would be read once and add a wait.
  finish_endgame: {
    id: "finish_endgame",
    type: "finish",
    textKey: "onboarding.script.readyEndgame",
    ctaKey: "onboarding.startAiGame",
    destination: { kind: "ai-game", start: "endgame" },
  },
  finish_standard: {
    id: "finish_standard",
    type: "finish",
    textKey: "onboarding.script.readyStandard",
    ctaKey: "onboarding.startAiGame",
    destination: { kind: "ai-game", start: "standard" },
  },
  finish_coordinate_quiz: {
    id: "finish_coordinate_quiz",
    type: "finish",
    textKey: "onboarding.script.readyCoordinateQuiz",
    ctaKey: "onboarding.startPractice",
    destination: { kind: "training", practice: "coordinate-quiz" },
  },
  finish_square_colors: {
    id: "finish_square_colors",
    type: "finish",
    textKey: "onboarding.script.readySquareColors",
    ctaKey: "onboarding.startPractice",
    destination: { kind: "training", practice: "square-colors" },
  },
  finish_route_planner: {
    id: "finish_route_planner",
    type: "finish",
    textKey: "onboarding.script.readyRoutePlanner",
    ctaKey: "onboarding.startPractice",
    destination: { kind: "training", practice: "route-planner" },
  },
  finish_guide: {
    id: "finish_guide",
    type: "finish",
    textKey: "onboarding.script.readyGuide",
    ctaKey: "onboarding.startGuide",
    destination: { kind: "guide" },
  },
};
