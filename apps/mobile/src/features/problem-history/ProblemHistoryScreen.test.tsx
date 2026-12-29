import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MobileProblemRevisionChange } from "@blindfold-chess/features/mobile-api";

vi.mock("react-native", () => {
  const box = ({
    children,
    accessibilityLabel,
  }: {
    children?: ReactNode;
    accessibilityLabel?: string;
  }) => <div aria-label={accessibilityLabel}>{children}</div>;
  return {
    ScrollView: box,
    Text: box,
    View: box,
    StyleSheet: { create: (styles: unknown) => styles },
  };
});
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: "p1" }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("../../components", () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return { Card: box, Screen: box, StaticBoard: () => null };
});
vi.mock("../../components/ScreenMessage", () => ({
  ScreenMessage: ({ message }: { message: string | null }) => (
    <p>{message ?? "spinner"}</p>
  ),
}));
vi.mock("../../components/use-fen-squares", () => ({
  useFenSquares: () => () => null,
}));
vi.mock("../../layout", () => ({ useContentWidth: () => 390 }));
vi.mock("../../theme", () => ({
  fontSize: {},
  fontWeight: {},
  spacing: {},
  useTheme: () => ({ colors: {} }),
}));
vi.mock("./problem-history-api", () => ({ fetchProblemHistory: vi.fn() }));

import { fetchProblemHistory } from "./problem-history-api";
import { ProblemHistoryScreen } from "./ProblemHistoryScreen";

const fetchHistory = vi.mocked(fetchProblemHistory);

const show = (...changes: MobileProblemRevisionChange[]) => {
  fetchHistory.mockResolvedValue({
    revisions: [{ id: "r1", createdAt: "2026-12-01T12:00:00.000Z", changes }],
  });
  render(<ProblemHistoryScreen kind="puzzle" />);
  return screen.findByText("Dec 1, 2026");
};

beforeEach(() => fetchHistory.mockReset());
afterEach(cleanup);

describe("the edit history of a problem", () => {
  it("asks for the problem of the route, behind a spinner", async () => {
    fetchHistory.mockResolvedValue({ revisions: [] });
    render(<ProblemHistoryScreen kind="memoryPosition" />);

    expect(screen.getByText("spinner")).toBeTruthy();
    expect(fetchHistory).toHaveBeenCalledWith({
      kind: "memoryPosition",
      id: "p1",
    });
    await screen.findByText("problemHistory.empty");
  });

  it("says that there are no edits", async () => {
    fetchHistory.mockResolvedValue({ revisions: [] });
    render(<ProblemHistoryScreen kind="puzzle" />);

    expect(await screen.findByText("problemHistory.empty")).toBeTruthy();
  });

  it.each(["notFound", "failed"] as const)(
    "says that it could not be read when the answer is %s",
    async (answer) => {
      fetchHistory.mockResolvedValue(answer);
      render(<ProblemHistoryScreen kind="puzzle" />);

      expect(await screen.findByText("problemHistory.loadFailed")).toBeTruthy();
    },
  );

  it("keeps an edit it cannot show, and says so", async () => {
    await show();

    expect(screen.getByText("problemHistory.unknownChange")).toBeTruthy();
  });

  it("shows a title before and after the edit", async () => {
    await show({ field: "title", from: "Old name", to: "New name" });

    expect(screen.getByText("problemHistory.fields.title")).toBeTruthy();
    expect(screen.getByText("problemHistory.before")).toBeTruthy();
    expect(screen.getByText("Old name")).toBeTruthy();
    expect(screen.getByText("problemHistory.after")).toBeTruthy();
    expect(screen.getByText("New name")).toBeTruthy();
  });

  it.each([null, ""])("names an empty value (%j)", async (from) => {
    await show({ field: "description", from, to: "Text" });

    expect(screen.getByText("problemHistory.emptyValue")).toBeTruthy();
    expect(screen.getByText("Text")).toBeTruthy();
  });

  it("says that a withheld text changed, with no before and after", async () => {
    await show({ field: "description", withheld: true });

    expect(screen.getByText("problemHistory.textWithheld")).toBeTruthy();
    expect(screen.queryByText("problemHistory.before")).toBeNull();
  });

  it("names each board by its side and FEN, and writes the FEN under it", async () => {
    await show({ field: "fen", from: "8/8 w", to: "8/8 b" });

    expect(screen.getByLabelText("problemHistory.before: 8/8 w")).toBeTruthy();
    expect(screen.getByLabelText("problemHistory.after: 8/8 b")).toBeTruthy();
    expect(screen.getByText("8/8 w")).toBeTruthy();
    expect(screen.getByText("8/8 b")).toBeTruthy();
  });

  it("numbers the answer lines only when there are several", async () => {
    await show({
      field: "solution",
      from: [[{ san: "Qh7#", note: "mate" }]],
      to: [[{ san: "Qh7#", note: null }], [{ san: "Qh8#", note: null }]],
      notesWithheld: false,
    });

    expect(screen.getByText("Qh7# (mate)")).toBeTruthy();
    expect(screen.getByText("1. Qh7#")).toBeTruthy();
    expect(screen.getByText("2. Qh8#")).toBeTruthy();
    expect(screen.queryByText("problemHistory.notesWithheld")).toBeNull();
  });

  it("says that the notes are withheld, under the moves", async () => {
    await show({
      field: "solution",
      from: [[]],
      to: [[{ san: "Qh7#", note: null }]],
      notesWithheld: true,
    });

    expect(screen.getByText("problemHistory.emptyValue")).toBeTruthy();
    expect(screen.getByText("Qh7#")).toBeTruthy();
    expect(screen.getByText("problemHistory.notesWithheld")).toBeTruthy();
  });
});
