import { useState, type ReactNode } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import type { GamePlaySettings } from "@blindfold-chess/features/game-record";
import { afterEach, describe, expect, it, vi } from "vitest";

const header = vi.hoisted(() => ({
  set: (_: () => ReactNode): void => undefined,
}));

vi.mock("expo-router", () => {
  const navigation = {
    setOptions: (options: { headerRight: () => ReactNode }) =>
      header.set(options.headerRight),
  };
  return { useNavigation: () => navigation };
});
vi.mock("react-native", () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    ScrollView: Box,
    StyleSheet: { create: (styles: unknown) => styles },
    Text: Box,
    View: Box,
  };
});
vi.mock("@react-native-vector-icons/ionicons", () => ({ default: () => null }));
vi.mock("react-i18next", () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t, i18n: { language: "en" } }) };
});
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  borderRadius: {},
  fontSize: {},
  spacing: {},
}));
vi.mock("../../layout", () => ({ useContentWidth: () => 375 }));
vi.mock("../../lib/use-scroll-into-view", () => ({
  useScrollIntoView: () => ({ scrollRef: { current: null } }),
}));
vi.mock("../../components", () => ({
  BottomBar: () => null,
  Card: () => null,
  ListRow: () => null,
  ListSection: () => null,
  Screen: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  SectionTitle: () => null,
}));
vi.mock("../../navigation/HeaderIconButton", () => ({
  HeaderIconButton: ({
    accessibilityLabel,
    onPress,
  }: {
    accessibilityLabel: string;
    onPress: () => void;
  }) => <button onClick={onPress}>{accessibilityLabel}</button>,
}));
vi.mock("./OperationRecord", () => ({
  AidMarkerLegend: () => null,
  OperationSummarySection: () => null,
  PositionCaption: () => null,
}));
vi.mock("./PlaySettingsRecord", () => ({ PlaySettingsRecord: () => null }));
vi.mock("./SideMark", () => ({ SideMark: () => null }));
vi.mock("../recall/components/MoveNavigation", () => ({
  MoveNavigation: ({ onChange }: { onChange: (ply: number) => void }) => (
    <button onClick={() => onChange(0)}>to start</button>
  ),
}));
vi.mock("../ai-game/components/ChessBoard", () => ({
  useChessBoardSize: () => 343,
}));
// The viewer hides their own pieces, which no reviewed game should take on.
vi.mock("../../lib/game-preferences", async () => {
  const { createContext, use } = await import("react");
  const viewer = { showOwnPieces: false, boardVisibility: "always" };
  const Preferences = createContext<object>(viewer);
  return {
    GamePreferencesOverride: ({
      overrides,
      children,
    }: {
      overrides: object;
      children: ReactNode;
    }) => (
      <Preferences value={{ ...viewer, ...overrides }}>{children}</Preferences>
    ),
    useGamePreferences: () => ({ preferences: use(Preferences) }),
  };
});
vi.mock("../ai-game/components", async () => {
  const { useGamePreferences } = await import("../../lib/game-preferences");
  return {
    MoveHistory: () => null,
    ChessBoard: ({ finishedView }: { finishedView: string }) => {
      const { boardVisibility, showOwnPieces } =
        useGamePreferences().preferences;
      return (
        <p data-testid="board">
          {finishedView === "revealed"
            ? "revealed"
            : `${finishedView} ${boardVisibility} ${showOwnPieces}`}
        </p>
      );
    },
  };
});

import { GameReview } from "./GameReview";
import type { ReviewedGame } from "./reviewed-game";

const SIGHTED: GamePlaySettings = {
  boardVisibility: "always",
  showOwnPieces: true,
  showOpponentPieces: true,
  pieceShapeMode: "normal",
  pieceColors: "normal",
  pawnHideMode: "none",
};

/** The review under a header that draws what the screen puts in it. */
function Page({ records }: { records: Partial<ReviewedGame> }) {
  const [headerRight, setHeaderRight] = useState<() => ReactNode>(
    () => () => null,
  );
  header.set = (next) => setHeaderRight(() => next);
  const [game] = useState<ReviewedGame>({
    moves: ["e4", "e5"],
    playerColor: "white",
    result: "win",
    playedAt: "2026-01-01T00:00:00Z",
    ...records,
  });
  return (
    <>
      <header data-testid="header">{headerRight()}</header>
      <GameReview game={game} pgn="" />
    </>
  );
}

const board = () => screen.getByTestId("board").textContent;
const press = (name: string) => fireEvent.click(screen.getByText(name));

afterEach(cleanup);

describe("a reviewed game's board", () => {
  it("opens as the player saw the game, and the header's eye shows every piece and back", () => {
    render(
      <Page
        records={{ playSettings: { ...SIGHTED, boardVisibility: "never" } }}
      />,
    );
    expect(board()).toBe("asPlayed never true");
    press("gameHistory.review.revealPieces");
    expect(board()).toBe("revealed");
    press("gameHistory.review.showAsPlayed");
    expect(board()).toBe("asPlayed never true");
  });

  it("follows the settings changed mid-game to the position shown", () => {
    render(
      <Page
        records={{
          playSettings: SIGHTED,
          playSettingsLog: [
            { atMoveIndex: 2, key: "boardVisibility", to: "peek" },
          ],
        }}
      />,
    );
    expect(board()).toBe("asPlayed peek true");
    press("to start");
    expect(board()).toBe("asPlayed always true");
  });

  it.each([
    ["hid nothing", { playSettings: SIGHTED }],
    ["has no settings recorded", {}],
  ])("shows every piece, without the eye, for a game that %s", (_, records) => {
    render(<Page records={records} />);
    expect(board()).toBe("revealed");
    const { queryByText } = within(screen.getByTestId("header"));
    expect(queryByText("gameHistory.review.revealPieces")).toBeNull();
    expect(queryByText("gameHistory.review.flipBoard")).not.toBeNull();
  });
});
