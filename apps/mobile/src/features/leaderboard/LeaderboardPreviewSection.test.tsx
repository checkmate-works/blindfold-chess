import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock(
  "react-native",
  async () =>
    (await import("../../test-support/react-native-mock")).reactNativeMock,
);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  borderRadius: {},
  fontSize: {},
  fontWeight: {},
  touchTarget: {},
}));
vi.mock("../../auth/use-auth", () => ({
  useAuth: () => ({ status: "signedOut" }),
}));
vi.mock("../../components", () => ({
  MedalMark: () => null,
  SkeletonBlock: () => null,
  SkeletonText: () => null,
  ListSection: ({ children }: { children?: ReactNode }) => (
    <div>{children}</div>
  ),
  ListRow: ({
    title,
    onPress,
    testID,
  }: {
    title: string;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {title}
    </button>
  ),
}));
vi.mock("@react-native-vector-icons/ionicons", () => ({ default: () => null }));
vi.mock("./use-leaderboard-preview", () => ({ PREVIEW_ROWS: 3 }));
const steps: unknown[] = [];
vi.mock("../../navigation/use-open-root-screen", () => ({
  useOpenRootScreen: () => (href: unknown) => steps.push(href),
}));

import { LeaderboardPreviewSection } from "./LeaderboardPreviewSection";
import type { LeaderboardPreviewState } from "./use-leaderboard-preview";

afterEach(() => {
  cleanup();
  steps.length = 0;
});

function renderSection(state: LeaderboardPreviewState) {
  render(
    <LeaderboardPreviewSection
      module="legal_moves"
      boardKey="knight"
      state={state}
      onLeave={() => steps.push("closed")}
    />,
  );
}

const weekly: LeaderboardPreviewState = {
  status: "loaded",
  period: "weekly",
  entries: [
    {
      rank: 1,
      score: 30,
      incorrectAnswers: 0,
      timeTaken: 60,
      player: { userId: "u2", username: "alice", displayName: "Alice" },
      self: false,
    },
  ],
};

const board = (period: string) => ({
  pathname: "/leaderboard/[module]/[key]",
  params: { module: "legal_moves", key: "knight", period },
});

describe("LeaderboardPreviewSection", () => {
  it("opens the same board on the period it shows, once the sheet is closed", () => {
    renderSection(weekly);

    fireEvent.click(screen.getByTestId("leaderboard-preview-view-all"));

    expect(steps).toEqual(["closed", board("weekly")]);
  });

  it("closes the sheet before a member's profile opens", () => {
    renderSection(weekly);

    fireEvent.click(screen.getByTestId("leaderboard-open-u2"));

    expect(steps).toEqual([
      "closed",
      { pathname: "/members/[username]", params: { username: "alice" } },
    ]);
  });

  it("still leads to the board when the preview failed to load", () => {
    renderSection({ status: "failed" });

    expect(screen.getByText("leaderboard.loadFailed")).toBeTruthy();
    fireEvent.click(screen.getByTestId("leaderboard-preview-view-all"));

    expect(steps).toEqual(["closed", board("all-time")]);
  });
});
