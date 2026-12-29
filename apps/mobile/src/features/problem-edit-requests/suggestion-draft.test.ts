import { afterEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";

import {
  clearSuggestionDraft,
  startSuggestionDraft,
  updateSuggestionDraft,
  useSuggestionDraft,
} from "./suggestion-draft";

const NONE = { themeIds: [], chunkIds: [] };

afterEach(() => {
  clearSuggestionDraft("puzzle|p1");
  clearSuggestionDraft("puzzle|p2");
});

describe("the suggestion being made", () => {
  it("starts empty, with the tags the problem already has kept apart", () => {
    const { result } = renderHook(() => useSuggestionDraft("puzzle|p1"));
    expect(result.current).toBeNull();

    act(() =>
      startSuggestionDraft("puzzle|p1", { themeIds: ["t1"], chunkIds: ["c1"] }),
    );

    expect(result.current).toEqual({
      key: "puzzle|p1",
      themeIds: [],
      chunkIds: [],
      excludedThemeIds: ["t1"],
      excludedChunkIds: ["c1"],
    });
  });

  it("keeps what the pickers choose, and starts over when the form opens again", () => {
    const { result } = renderHook(() => useSuggestionDraft("puzzle|p1"));
    act(() => startSuggestionDraft("puzzle|p1", NONE));
    act(() => updateSuggestionDraft("puzzle|p1", { themeIds: ["t2"] }));
    act(() => updateSuggestionDraft("puzzle|p1", { chunkIds: ["c2"] }));

    expect(result.current).toMatchObject({
      themeIds: ["t2"],
      chunkIds: ["c2"],
    });

    act(() => startSuggestionDraft("puzzle|p1", NONE));
    expect(result.current).toMatchObject({ themeIds: [], chunkIds: [] });
  });

  it("is not another problem's: a choice for one is neither read nor changed from another", () => {
    const first = renderHook(() => useSuggestionDraft("puzzle|p1"));
    const second = renderHook(() => useSuggestionDraft("puzzle|p2"));
    act(() => startSuggestionDraft("puzzle|p1", NONE));
    act(() => updateSuggestionDraft("puzzle|p2", { themeIds: ["t9"] }));
    act(() => clearSuggestionDraft("puzzle|p2"));

    expect(first.result.current).toMatchObject({ themeIds: [] });
    expect(second.result.current).toBeNull();
  });
});
