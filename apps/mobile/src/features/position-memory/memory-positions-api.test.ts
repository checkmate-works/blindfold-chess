import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../auth/api-client");

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  fetchMemoryPosition,
  fetchMemoryPositionList,
  saveMemoryPositionResult,
} from "./memory-positions-api";

const api = vi.mocked(callMobileApi);

const summary = {
  id: "m1",
  title: "Lucena",
  fen: "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1",
};

beforeEach(() => {
  api.mockReset();
});

describe("fetchMemoryPositionList", () => {
  it("returns the featured problems, dropping malformed entries", async () => {
    api.mockResolvedValue(json({ featured: [summary, { id: "x" }] }));
    await expect(fetchMemoryPositionList()).resolves.toEqual([summary]);
    expect(api).toHaveBeenCalledWith("/position-memory", { anonymous: true });
  });

  it("is failed for a body without a featured array, a non-2xx or no network", async () => {
    api.mockResolvedValueOnce(json({}));
    await expect(fetchMemoryPositionList()).resolves.toBe("failed");
    api.mockResolvedValueOnce(json({}, 500));
    await expect(fetchMemoryPositionList()).resolves.toBe("failed");
    api.mockResolvedValueOnce("offline" as never);
    await expect(fetchMemoryPositionList()).resolves.toBe("failed");
    api.mockResolvedValueOnce(new Response("<html></html>", { status: 200 }));
    await expect(fetchMemoryPositionList()).resolves.toBe("failed");
  });
});

describe("fetchMemoryPosition", () => {
  it("returns a problem with its description", async () => {
    const position = { ...summary, description: null, lastEditedAt: null };
    api.mockResolvedValue(json(position));
    await expect(fetchMemoryPosition("m 1")).resolves.toEqual(position);
    expect(api).toHaveBeenCalledWith("/position-memory/m%201", {
      tokenOptional: true,
    });
  });

  it("keeps the like count the page carries", async () => {
    const position = {
      ...summary,
      description: null,
      likeCount: 0,
      lastEditedAt: null,
    };
    api.mockResolvedValue(json(position));
    await expect(fetchMemoryPosition("m1")).resolves.toEqual(position);
  });

  it("keeps the time of the last edit, and reads a missing or mistyped one as null", async () => {
    const position = { ...summary, description: null };
    const lastEditedAt = "2026-12-01T00:00:00.000Z";
    api.mockResolvedValueOnce(json({ ...position, lastEditedAt }));
    await expect(fetchMemoryPosition("m1")).resolves.toEqual({
      ...position,
      lastEditedAt,
    });
    for (const other of [undefined, 7]) {
      api.mockResolvedValueOnce(json({ ...position, lastEditedAt: other }));
      await expect(fetchMemoryPosition("m1")).resolves.toEqual({
        ...position,
        lastEditedAt: null,
      });
    }
  });

  it("is notFound on a 404 and failed on a body without the fields", async () => {
    api.mockResolvedValueOnce(json({ error: "notFound" }, 404));
    await expect(fetchMemoryPosition("m1")).resolves.toBe("notFound");
    api.mockResolvedValueOnce(json(summary));
    await expect(fetchMemoryPosition("m1")).resolves.toBe("failed");
  });
});

describe("saveMemoryPositionResult", () => {
  it("posts the counts against the problem and reports whether it was taken", async () => {
    api.mockResolvedValueOnce(json({ success: true }));
    const input = { positionId: "m1", correctCount: 5, mistakes: 1 };
    await expect(saveMemoryPositionResult(input)).resolves.toBe(true);
    expect(api).toHaveBeenCalledWith("/position-memory/results", {
      method: "POST",
      body: input,
    });
    api.mockResolvedValueOnce(json({ error: "notFound" }, 404));
    await expect(saveMemoryPositionResult(input)).resolves.toBe(false);
  });
});
