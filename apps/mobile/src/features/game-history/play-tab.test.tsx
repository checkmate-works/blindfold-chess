import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SavedGame } from "./game-history";

const { push, saved } = vi.hoisted(() => ({
  push: vi.fn(),
  saved: { games: null as unknown },
}));
vi.mock("react-native", async () => ({
  ...(await import("../../test-support/react-native-mock")).reactNativeMock,
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../theme", () => ({ spacing: {} }));
vi.mock("../../auth/use-auth", () => ({
  useAuth: () => ({ status: "signedOut" }),
}));
vi.mock("../../components", () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    AboveFloatingActionButton: box,
    FLOATING_ACTION_BUTTON_ROOM: 0,
    FloatingOverTab: box,
    FilterChips: ({
      options,
      onSelect,
    }: {
      options: { value: string; label: string }[];
      onSelect: (value: string) => void;
    }) =>
      options.map((o) => (
        <button key={o.value} onClick={() => onSelect(o.value)}>
          {o.label}
        </button>
      )),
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
    ListSection: box,
    SegmentedControl: () => null,
    SkeletonListRow: () => null,
    TabScrollView: box,
  };
});
vi.mock("../ai-game/components/NewGameButton", () => ({
  NewGameButton: () => null,
}));
vi.mock("../dojo/BeltBadge", () => ({ BeltBadge: () => null }));
vi.mock("../dojo/requirements", () => ({ requirementLabel: () => "" }));
vi.mock("../moderation", () => ({ ModerationSnackbar: () => null }));
vi.mock("../shared-games/SharedGamesList", () => ({
  SharedGamesList: () => null,
}));
vi.mock("../../navigation/ScreenNoticeSnackbar", () => ({
  ScreenNoticeSnackbar: () => null,
}));
vi.mock("./PublishNudge", () => ({ PublishNudge: () => null }));
vi.mock("./GameRow", () => ({
  GameRow: ({ game }: { game: SavedGame }) => (
    <p data-testid="game">{game.id}</p>
  ),
}));
vi.mock("./useSavedGames", () => ({
  useSavedGames: () => ({ games: saved.games, reload: vi.fn() }),
}));

import PlayTab from "../../app/(tabs)/play";

/** Stored last played first; started in the opposite order. */
const games = Array.from({ length: 6 }, (_, i): SavedGame => ({
  id: `g${i}`,
  createdAt: `2026-01-0${i + 1}T00:00:00.000Z`,
  finishedAt: `2026-02-0${6 - i}T00:00:00.000Z`,
  playerColor: "white",
  skillLevel: 5,
  result: "win",
  moves: ["e4", "e5"],
}));
const shown = () => screen.getAllByTestId("game").map((e) => e.textContent);

beforeEach(() => push.mockReset());
afterEach(cleanup);

describe("the player's own games on the play tab", () => {
  it("puts all the games in the chosen order before taking the first few", () => {
    saved.games = games;
    render(<PlayTab />);
    expect(shown()).toEqual(["g0", "g1", "g2", "g3", "g4"]);

    fireEvent.click(screen.getByText("gameHistory.sort.created"));
    expect(shown()).toEqual(["g5", "g4", "g3", "g2", "g1"]);
  });

  it("opens the full list in the order chosen", () => {
    saved.games = games;
    render(<PlayTab />);
    fireEvent.click(screen.getByText("gameHistory.sort.created"));
    fireEvent.click(screen.getByText("gameHistory.seeAll"));
    expect(push).toHaveBeenCalledExactlyOnceWith({
      pathname: "/play/games",
      params: { sort: "created" },
    });
  });

  it("offers no order for an empty list, but still the ranks a win earns", () => {
    saved.games = [];
    render(<PlayTab />);
    expect(screen.queryByText("gameHistory.sort.created")).toBeNull();
    fireEvent.click(screen.getByTestId("game-rank-1dan"));
    expect(push).toHaveBeenCalledExactlyOnceWith("/dojo/ranks/1dan");
  });
});
