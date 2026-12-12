import { describe, expect, it, vi } from "vitest";

import {
  MODERATION_NOTICE_CLAIM_WINDOW_MS,
  getModerationNotice,
  postModerationNotice,
  subscribeModerationNotice,
  takeModerationNotice,
} from "./moderation-notice";

const failed = {
  kind: "failed",
  errorKey: "moderation.errors.generic",
} as const;

describe("moderation notice", () => {
  it("is taken once, and tells the subscribers each time it changes", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeModerationNotice(listener);

    postModerationNotice(failed, 1000);
    expect(getModerationNotice()).toMatchObject(failed);
    expect(takeModerationNotice(1000)).toMatchObject(failed);
    expect(takeModerationNotice(1000)).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it("drops a notice nobody took in time", () => {
    postModerationNotice(failed, 1000);
    expect(
      takeModerationNotice(1000 + MODERATION_NOTICE_CLAIM_WINDOW_MS + 1),
    ).toBeNull();
    expect(getModerationNotice()).toBeNull();
  });
});
