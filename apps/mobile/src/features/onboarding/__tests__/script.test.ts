import { describe, expect, it } from "vitest";

import ja from "../../../i18n/resources/ja.json";
import {
  ONBOARDING_SCRIPT,
  ONBOARDING_START_ID,
  type OnboardingDestination,
  type ScriptStep,
} from "../data/script";

function nextIds(step: ScriptStep): string[] {
  if (step.type === "statement") return [step.nextId];
  if (step.type === "question") {
    return step.choices.flatMap((c) => ("nextId" in c ? [c.nextId] : []));
  }
  return [];
}

/** Destinations a step ends the chat on: a finish's, or a choice's own. */
function destinationsOf(step: ScriptStep): OnboardingDestination[] {
  if (step.type === "finish") return [step.destination];
  if (step.type === "question") {
    return step.choices.flatMap((c) =>
      "destination" in c ? [c.destination] : [],
    );
  }
  return [];
}

function lookup(key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown> | undefined)?.[part],
      ja,
    );
}

describe("ONBOARDING_SCRIPT", () => {
  it("keys every step by its own id", () => {
    for (const [id, step] of Object.entries(ONBOARDING_SCRIPT)) {
      expect(step.id).toBe(id);
    }
  });

  it("points only at steps that exist", () => {
    for (const step of Object.values(ONBOARDING_SCRIPT)) {
      for (const next of nextIds(step)) {
        expect(ONBOARDING_SCRIPT[next], `${step.id} → ${next}`).toBeDefined();
      }
    }
  });

  it("gives each choice of a question its own id", () => {
    for (const step of Object.values(ONBOARDING_SCRIPT)) {
      if (step.type !== "question") continue;
      const ids = step.choices.map((c) => c.id);
      expect(new Set(ids).size, step.id).toBe(ids.length);
    }
  });

  it("reaches every step from the start and ends on the seven destinations", () => {
    const seen = new Set<string>();
    const destinations: OnboardingDestination[] = [];
    const walk = (id: string, depth: number) => {
      expect(depth, "the script has a loop").toBeLessThan(20);
      seen.add(id);
      const step = ONBOARDING_SCRIPT[id];
      destinations.push(...destinationsOf(step));
      for (const next of nextIds(step)) walk(next, depth + 1);
    };
    walk(ONBOARDING_START_ID, 0);
    expect([...seen].sort()).toEqual(Object.keys(ONBOARDING_SCRIPT).sort());
    expect(destinations).toHaveLength(7);
    expect(destinations).toEqual(
      expect.arrayContaining<OnboardingDestination>([
        { kind: "ai-game", start: "endgame" },
        { kind: "ai-game", start: "standard" },
        { kind: "training", practice: "coordinate-quiz" },
        { kind: "training", practice: "square-colors" },
        { kind: "training", practice: "route-planner" },
        { kind: "practice-list" },
        { kind: "guide" },
      ]),
    );
  });

  it("says one line before the first question, and explains nothing", () => {
    const statements: string[] = [];
    let step = ONBOARDING_SCRIPT[ONBOARDING_START_ID];
    while (step.type === "statement") {
      statements.push(step.id);
      step = ONBOARDING_SCRIPT[step.nextId];
    }
    expect(statements).toEqual([ONBOARDING_START_ID]);
    expect(step.type).toBe("question");
  });

  it("offers a handoff before leaving the chat to browse practices", () => {
    const quiet = Object.values(ONBOARDING_SCRIPT).flatMap((step) =>
      step.type === "question" ? step.choices.filter((c) => c.quiet) : [],
    );
    expect(quiet.length).toBeGreaterThan(0);
    for (const choice of quiet) {
      expect("nextId" in choice, choice.id).toBe(true);
      if ("nextId" in choice) {
        expect(ONBOARDING_SCRIPT[choice.nextId]).toMatchObject({
          type: "finish",
          destination: { kind: "practice-list" },
        });
      }
    }
  });

  it("names only keys that exist in the dictionary", () => {
    for (const step of Object.values(ONBOARDING_SCRIPT)) {
      const keys = [
        step.textKey,
        ...(step.type === "question"
          ? step.choices.flatMap((c) =>
              [c.labelKey, c.descriptionKey, c.badgeKey].filter(
                (key): key is string => key !== undefined,
              ),
            )
          : []),
        ...(step.type === "finish" ? [step.ctaKey] : []),
      ];
      for (const key of keys) {
        expect(typeof lookup(key), key).toBe("string");
      }
    }
  });
});
