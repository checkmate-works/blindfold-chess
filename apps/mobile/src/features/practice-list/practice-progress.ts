import type { TFunction } from "i18next";
import {
  practiceProgressMark,
  type PracticeProgress,
} from "@blindfold-chess/features/dojo-journey";

/**
 * What a practice row shows for its progress, and how it is read out:
 * `"done"` is the app's done mark (`DoneMark`), `"count"` a "n / N" value.
 */
export type PracticeProgressLabel =
  | { readonly kind: "done"; readonly accessibilityLabel: string }
  | {
      readonly kind: "count";
      readonly value: string;
      readonly accessibilityLabel: string;
    };

/**
 * The words for the mark both apps' practice cards draw
 * (`practiceProgressMark`, which decides when it is the done mark and when
 * a count): read out as "Tried" / "Tried n / N" rather than the bare mark or
 * numbers.
 */
export function practiceProgressLabel(
  progress: PracticeProgress | undefined,
  t: TFunction,
): PracticeProgressLabel | undefined {
  const mark = practiceProgressMark(progress);
  if (mark === undefined) return undefined;
  if (mark.kind === "done") {
    return { kind: "done", accessibilityLabel: t("practice.tried") };
  }
  const { done, total } = mark;
  return {
    kind: "count",
    value: t("dojo.rankProgress", { done, total }),
    accessibilityLabel: t("practice.triedCount", { done, total }),
  };
}
