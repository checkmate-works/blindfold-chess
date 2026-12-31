import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SavedGame } from "./game-history";

const {
  push,
  setParams,
  params,
  auth,
  saved,
  header,
  blur,
  deleteSavedGames,
  postScreenNotice,
} = vi.hoisted(() => ({
  push: vi.fn(),
  header: { right: undefined as (() => unknown) | undefined },
  blur: { run: undefined as (() => void) | undefined },
  deleteSavedGames: vi.fn(),
  postScreenNotice: vi.fn(),
  setParams: vi.fn(),
  params: { side: undefined as string | undefined },
  auth: {
    status: "signedOut",
    account: undefined as { highestRank: string | null } | undefined,
  },
  saved: { games: null as unknown },
}));
vi.mock("react-native", async () => ({
  ...(await import("../../test-support/react-native-mock")).reactNativeMock,
}));
vi.mock("expo-router", () => {
  const router = { push, setParams };
  const navigation = {
    setOptions: (options: { headerRight?: () => unknown }) => {
      header.right = options.headerRight;
    },
  };
  return {
    useRouter: () => router,
    useNavigation: () => navigation,
    // Runs the cleanup only when the test leaves the screen (`blur.run`).
    useFocusEffect: (effect: () => () => void) => {
      blur.run = effect();
    },
    useLocalSearchParams: () => ({ side: params.side }),
  };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../theme", () => ({
  spacing: {},
  useTheme: () => ({ colors: {} }),
}));
vi.mock("../../navigation/screen-notice", () => ({ postScreenNotice }));
vi.mock("../../navigation/HeaderTapGuard", () => ({
  HeaderTapGuard: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("./game-history", () => ({ MAX_SAVED_GAMES: 10, deleteSavedGames }));
vi.mock("../../auth/use-auth", () => ({
  useAuth: () => auth,
}));
vi.mock("../../components", () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    AboveFloatingActionButton: box,
    Button: ({
      title,
      onPress,
      disabled,
      testID,
    }: {
      title: string;
      onPress: () => void;
      disabled?: boolean;
      testID?: string;
    }) => (
      <button data-testid={testID} onClick={onPress} disabled={disabled}>
        {title}
      </button>
    ),
    FloatingActionBar: box,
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
      trailing,
      onPress,
      testID,
    }: {
      title: string;
      trailing?: ReactNode;
      onPress?: () => void;
      testID?: string;
    }) => (
      <button data-testid={testID} onClick={onPress}>
        {title}
        {trailing}
      </button>
    ),
    ListSection: box,
    SegmentedControl: ({
      options,
      onChange,
    }: {
      options: { value: string; label: string }[];
      onChange: (value: string) => void;
    }) =>
      options.map((o) => (
        <button key={o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      )),
    SkeletonListRow: () => null,
    TabScrollView: box,
  };
});
vi.mock("../ai-game/components/NewGameButton", () => ({
  NewGameButton: () => <i data-testid="new-game" />,
}));
vi.mock("../dojo/BeltBadge", () => ({ BeltBadge: () => null }));
vi.mock("../dojo/RankGoalCard", () => ({
  StandingPill: ({ standing }: { standing: string }) => <i>{standing}</i>,
}));
vi.mock("../dojo/requirements", () => ({
  parseHighestRank: (rank: string | null | undefined) => rank ?? undefined,
  requirementLabel: () => "",
}));
vi.mock("../moderation", () => ({ ModerationSnackbar: () => null }));
vi.mock("../shared-games/SharedGamesList", () => ({
  SharedGamesList: () => <i data-testid="shared-list" />,
}));
vi.mock("../shared-games/PublishGameButton", () => ({
  PublishGameButton: () => <i data-testid="publish" />,
}));
vi.mock("../../navigation/ScreenNoticeSnackbar", () => ({
  ScreenNoticeSnackbar: () => null,
}));
vi.mock("./PublishNudge", () => ({ PublishNudge: () => null }));
vi.mock("./GameRow", () => ({
  GameRow: ({
    game,
    selection,
  }: {
    game: SavedGame;
    selection?: { selected: boolean; onToggle: () => void };
  }) => (
    <p
      data-testid="game"
      data-picked={selection?.selected}
      onClick={selection?.onToggle}
    >
      {game.id}
    </p>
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

beforeEach(() => {
  push.mockReset();
  setParams.mockReset();
  params.side = undefined;
  auth.status = "signedOut";
  auth.account = undefined;
});
afterEach(cleanup);

describe("the player's own games on the play tab", () => {
  it("lists every game in the order chosen", () => {
    saved.games = games;
    render(<PlayTab />);
    expect(shown()).toEqual(["g0", "g1", "g2", "g3", "g4", "g5"]);

    fireEvent.click(screen.getByText("gameHistory.sort.created"));
    expect(shown()).toEqual(["g5", "g4", "g3", "g2", "g1", "g0"]);
  });

  it("offers no order for an empty list, but still the ranks a win earns", () => {
    saved.games = [];
    render(<PlayTab />);
    expect(screen.queryByText("gameHistory.sort.created")).toBeNull();
    fireEvent.click(screen.getByTestId("game-rank-1dan"));
    expect(push).toHaveBeenCalledExactlyOnceWith("/dojo/ranks/1dan");
  });

  it.each([
    [null, []],
    ["2kyu", []],
    ["1kyu", ["game-rank-1kyu"]],
    ["1dan", ["game-rank-1kyu", "game-rank-1dan"]],
  ])("marks the ranks a player whose highest is %s holds", (highest, held) => {
    saved.games = [];
    auth.status = "signedIn";
    auth.account = { highestRank: highest };
    render(<PlayTab />);
    expect(
      screen
        .queryAllByText("achieved")
        .map((mark) => mark.closest("button")?.dataset.testid),
    ).toEqual(held);
  });
});

describe("the play tab's sides", () => {
  const SHARED = "sharedGames.list.sides.shared";

  it("floats the button that adds to the side shown", () => {
    saved.games = games;
    render(<PlayTab />);
    expect(screen.getByTestId("new-game")).toBeTruthy();
    expect(screen.queryByTestId("publish")).toBeNull();

    fireEvent.click(screen.getByText(SHARED));
    expect(screen.getByTestId("publish")).toBeTruthy();
    expect(screen.queryByTestId("new-game")).toBeNull();
  });

  it("goes to the side another screen asks for, each time it asks", () => {
    saved.games = games;
    const { rerender } = render(<PlayTab />);
    for (let i = 1; i <= 2; i += 1) {
      fireEvent.click(screen.getByText(SHARED));
      expect(screen.getByTestId("shared-list")).toBeTruthy();

      params.side = "mine";
      rerender(<PlayTab />);
      expect(screen.queryByTestId("shared-list")).toBeNull();
      expect(setParams).toHaveBeenCalledTimes(i);
      expect(setParams).toHaveBeenLastCalledWith({ side: undefined });
      params.side = undefined;
      rerender(<PlayTab />);
    }
  });
});

describe("picking games to delete together", () => {
  const pressHeader = () => {
    const { getByTestId, unmount } = render(<>{header.right?.()}</>);
    fireEvent.click(getByTestId("saved-games-select"));
    unmount();
  };
  const press = (id: string) => fireEvent.click(screen.getByTestId(id));
  const pickRow = (id: string) => fireEvent.click(screen.getByText(id));
  const deleteButton = () =>
    screen.queryByTestId("saved-games-delete-selected");

  beforeEach(() => {
    saved.games = games;
    deleteSavedGames.mockReset().mockResolvedValue(undefined);
    postScreenNotice.mockReset();
  });

  it("deletes the picked games at once, with a notice that can bring them back", async () => {
    render(<PlayTab />);
    pressHeader();
    expect(screen.queryByTestId("new-game")).toBeNull();
    expect(deleteButton()).toHaveProperty("disabled", true);

    pickRow("g1");
    pickRow("g3");
    pickRow("g4");
    pickRow("g4");
    await act(async () => press("saved-games-delete-selected"));

    expect(deleteSavedGames).toHaveBeenCalledExactlyOnceWith(["g1", "g3"]);
    expect(postScreenNotice).toHaveBeenCalledExactlyOnceWith({
      kind: "gamesDeleted",
      games: [games[1], games[3]],
    });
    expect(deleteButton()).toBeNull();
    expect(screen.getByTestId("new-game")).toBeTruthy();
  });

  it("keeps the choice when the deletion fails, to try again", async () => {
    deleteSavedGames.mockRejectedValueOnce(new Error("full"));
    render(<PlayTab />);
    pressHeader();
    press("saved-games-select-all");
    await act(async () => press("saved-games-delete-selected"));

    expect(postScreenNotice).toHaveBeenCalledExactlyOnceWith({
      kind: "gameDeleteFailed",
    });
    expect(
      screen.getAllByTestId("game").map((row) => row.dataset.picked),
    ).toEqual(games.map(() => "true"));
  });

  it("ends when the other side is opened or the tab is left", () => {
    render(<PlayTab />);
    pressHeader();
    fireEvent.click(screen.getByText("sharedGames.list.sides.shared"));
    expect(deleteButton()).toBeNull();
    expect(header.right).toBeUndefined();
    fireEvent.click(screen.getByText("sharedGames.list.sides.mine"));
    expect(deleteButton()).toBeNull();

    pressHeader();
    expect(deleteButton()).not.toBeNull();
    act(() => blur.run?.());
    expect(deleteButton()).toBeNull();
  });

  it("is not offered with no game to pick", () => {
    saved.games = [];
    render(<PlayTab />);
    expect(header.right).toBeUndefined();
  });
});
