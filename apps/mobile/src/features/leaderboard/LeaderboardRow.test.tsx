import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { LeaderboardEntry } from "./leaderboard-api";

vi.mock("react-native", () => ({
  View: ({
    children,
    testID,
    accessibilityLabel,
  }: {
    children?: ReactNode;
    testID?: string;
    accessibilityLabel?: string;
  }) => (
    <div data-testid={testID} aria-label={accessibilityLabel}>
      {children}
    </div>
  ),
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  Pressable: ({
    children,
    testID,
    accessibilityLabel,
    onPress,
  }: {
    children?: ReactNode;
    testID?: string;
    accessibilityLabel?: string;
    onPress?: () => void;
  }) => (
    <button
      data-testid={testID}
      aria-label={accessibilityLabel}
      onClick={onPress}
    >
      {children}
    </button>
  ),
  Image: ({
    source,
    testID,
    onError,
  }: {
    source: { uri: string };
    testID?: string;
    onError?: () => void;
  }) => <img data-testid={testID} src={source.uri} alt="" onError={onError} />,
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
  }),
}));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  borderRadius: {},
  fontSize: {},
  fontWeight: {},
  touchTarget: {},
}));
vi.mock("../../components", () => ({
  MedalMark: ({ rank }: { rank: number }) => <i data-medal={rank} />,
  SkeletonBlock: () => null,
  SkeletonText: () => null,
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({
  default: ({ name }: { name: string }) => <i data-icon={name} />,
}));
const openRootScreen = vi.fn();
vi.mock("../../navigation/use-open-root-screen", () => ({
  useOpenRootScreen: () => openRootScreen,
}));

import { LeaderboardRow } from "./LeaderboardRow";

const base = {
  rank: 3,
  score: 30,
  incorrectAnswers: 1,
  timeTaken: 75,
};
const member: LeaderboardEntry = {
  ...base,
  player: {
    userId: "u2",
    username: "alice",
    displayName: "Alice",
    avatarUrl: "https://example.com/alice.jpg",
  },
  self: false,
};

function renderRow(entry: LeaderboardEntry, selfAvatarUrl?: string | null) {
  return render(<LeaderboardRow entry={entry} selfAvatarUrl={selfAvatarUrl} />);
}

const image = () => screen.queryByTestId("leaderboard-avatar-image");
const placeholder = () =>
  screen.queryByTestId("leaderboard-avatar-placeholder");

afterEach(cleanup);

describe("LeaderboardRow's avatar", () => {
  it("draws another member's avatar the server sent as having passed the check", () => {
    renderRow(member);

    expect(image()?.getAttribute("src")).toBe("https://example.com/alice.jpg");
    expect(placeholder()).toBeNull();
  });

  it("draws the person icon for a member the server sent no avatar for", () => {
    for (const avatarUrl of [null, undefined]) {
      renderRow({ ...member, player: { ...member.player!, avatarUrl } });

      expect(image()).toBeNull();
      expect(placeholder()).not.toBeNull();
      cleanup();
    }
  });

  it("falls back to the person icon when the picture fails to load", () => {
    renderRow(member);

    fireEvent.error(image()!);

    expect(image()).toBeNull();
    expect(placeholder()).not.toBeNull();
  });

  it("draws the person icon on an anonymous row, even with the viewer's avatar at hand", () => {
    renderRow(
      { ...base, player: null, self: false },
      "https://example.com/me.jpg",
    );

    expect(image()).toBeNull();
    expect(placeholder()).not.toBeNull();
  });

  it("draws the account's own avatar on the viewer's row, which the server sends without a player", () => {
    renderRow(
      { ...base, player: null, self: true },
      "https://example.com/me.jpg",
    );

    expect(image()?.getAttribute("src")).toBe("https://example.com/me.jpg");
  });

  it("draws the person icon on the viewer's row when the account has no avatar", () => {
    renderRow({ ...base, player: null, self: true }, null);

    expect(image()).toBeNull();
    expect(placeholder()).not.toBeNull();
  });

  it("leaves the row's accessibility label without the avatar", () => {
    renderRow(member);

    const label =
      'ownRanks.rank {"rank":3}, Alice, 30, leaderboard.incorrect {"count":1} · 1:15';
    expect(screen.getByLabelText(label)).toBeTruthy();
  });
});

describe("LeaderboardRow's link to the member's profile", () => {
  afterEach(() => openRootScreen.mockReset());

  it("opens another member's profile from their rank, name and numbers", () => {
    renderRow(member);

    fireEvent.click(screen.getByTestId("leaderboard-open-u2"));

    expect(openRootScreen).toHaveBeenCalledWith({
      pathname: "/members/[username]",
      params: { username: "alice" },
    });
  });

  it("has no report or block button on another member's row, whose profile has them", () => {
    const { container } = renderRow(member);

    expect(screen.queryByTestId("leaderboard-actions-u2")).toBeNull();
    expect(
      container.querySelector('[data-icon="ellipsis-horizontal"]'),
    ).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("links neither the viewer's own row nor an anonymous one", () => {
    renderRow({ ...base, player: null, self: true });
    renderRow({ ...base, player: null, self: false });

    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});

describe("LeaderboardRow's rank", () => {
  it("draws a medal for the top three, as the web does", () => {
    renderRow({ ...member, rank: 3 });

    expect(screen.getByTestId("leaderboard-medal")).toBeTruthy();
    expect(screen.queryByText('ownRanks.rank {"rank":3}')).toBeNull();
  });

  it("writes the rank below the podium", () => {
    renderRow({ ...member, rank: 4 });

    expect(screen.queryByTestId("leaderboard-medal")).toBeNull();
    expect(screen.getByText('ownRanks.rank {"rank":4}')).toBeTruthy();
  });
});
