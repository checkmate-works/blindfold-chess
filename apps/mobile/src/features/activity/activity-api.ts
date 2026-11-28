import { callMobileApi, type ApiFailure } from "../../auth/api-client";

/**
 * The signed-in player's Exp per day, as the web mypage's activity section
 * reads it (`GET /activity`). Days are UTC calendar days (`YYYY-MM-DD`),
 * the key the server buckets the Exp events under.
 */
export type ExpActivity = {
  /** Total Exp per day; a day without Exp is absent. */
  daily: Record<string, number>;
  /** The same totals split by practice module (`legal_moves`, `unknown`, …). */
  dailyByModule: Record<string, Record<string, number>>;
  /**
   * The instant the server took the range from. The days drawn are counted
   * back from it rather than from the phone's clock, so the chart never
   * asks for a day the answer does not cover.
   */
  asOf: Date;
};

type Failure = { error: ApiFailure | "serverError" };

function asAmounts(value: unknown): Record<string, number> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === "number" && Number.isFinite(entry[1]),
    ),
  );
}

export async function fetchExpActivity(): Promise<ExpActivity | Failure> {
  const response = await callMobileApi("/activity");
  if (typeof response === "string") return { error: response };
  if (!response.ok) return { error: "serverError" };
  const body = (await response.json().catch(() => undefined)) as
    Record<string, unknown> | undefined;
  const daily = asAmounts(body?.daily);
  const byModule = body?.dailyByModule;
  const asOf = typeof body?.asOf === "string" ? new Date(body.asOf) : undefined;
  if (
    !daily ||
    typeof byModule !== "object" ||
    byModule === null ||
    !asOf ||
    Number.isNaN(asOf.getTime())
  ) {
    return { error: "serverError" };
  }
  const dailyByModule = Object.fromEntries(
    Object.entries(byModule).flatMap(([day, modules]) => {
      const amounts = asAmounts(modules);
      return amounts ? [[day, amounts]] : [];
    }),
  );
  return { daily, dailyByModule, asOf };
}
