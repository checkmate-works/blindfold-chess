import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PositionDraftKind,
  PositionDraftSummary,
} from "@blindfold-chess/features/position-draft";

import { CreateProblemButton } from "./CreateProblemButton";
import type { DraftList } from "./use-draft-list";

const push = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({
  isMember: true,
  list: null as unknown,
}));

vi.mock("expo-router", () => ({ useRouter: () => ({ push }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("../../auth/use-auth", () => ({ useAuth: () => ({}) }));
vi.mock("../../auth/membership", () => ({
  mayHaveUsername: () => state.isMember,
}));
vi.mock("./use-draft-list", () => ({
  useDraftList: () => ({ list: state.list }),
}));
vi.mock("../../lib/format-local-date", () => ({
  formatLocalDate: (date: string) => date,
}));
vi.mock("../../components", () => {
  type Pressed = { onPress: () => void; disabled?: boolean; testID: string };
  const Press = ({ onPress, disabled, testID }: Pressed) => (
    <button data-testid={testID} disabled={disabled} onClick={onPress} />
  );
  return {
    FloatingActionButton: Press,
    ListRow: Press,
    ListIcon: () => null,
    ListSection: ({ children }: { children: ReactNode }) => children,
    BottomSheet: ({
      visible,
      children,
    }: {
      visible: boolean;
      children: ReactNode;
    }) => (visible ? <div data-testid="sheet">{children}</div> : null),
  };
});

const draft = (
  id: string,
  kind: PositionDraftKind = "puzzle",
): PositionDraftSummary => ({
  id,
  kind,
  title: null,
  fen: null,
  revision: 1,
  updatedAt: "2026-12-01",
  readable: true,
  unreadableReason: null,
});
const drafts = (ids: string[], limit = 20): DraftList => ({
  drafts: ids.map((id) => draft(id)),
  limit,
});
const press = (testID: string) => fireEvent.click(screen.getByTestId(testID));
const COMPOSER = "/practice/puzzle/compose/position";

describe("CreateProblemButton", () => {
  beforeEach(() => {
    state.isMember = true;
    state.list = drafts([]);
  });
  afterEach(() => {
    cleanup();
    push.mockReset();
  });

  it("opens an empty composer at once when there is no draft", () => {
    render(<CreateProblemButton kind="puzzle" />);
    press("puzzle-create");
    expect(push).toHaveBeenCalledWith({ pathname: COMPOSER, params: {} });
    expect(screen.queryByTestId("sheet")).toBeNull();
  });

  it("sends a player without a username to the composer's sign-up", () => {
    state.isMember = false;
    state.list = null;
    render(<CreateProblemButton kind="puzzle" />);
    press("puzzle-create");
    expect(push).toHaveBeenCalledWith({ pathname: COMPOSER, params: {} });
  });

  it("goes on with the newest draft, closing the sheet", () => {
    state.list = drafts(["a", "b"]);
    render(<CreateProblemButton kind="puzzle" />);
    press("puzzle-create");
    expect(push).not.toHaveBeenCalled();
    press("puzzle-create-continue");
    expect(push).toHaveBeenCalledWith({
      pathname: COMPOSER,
      params: { draft: "a" },
    });
    expect(screen.queryByTestId("sheet")).toBeNull();
  });

  it("leads to the drafts, and closes a new puzzle at the limit", () => {
    state.list = drafts(["a", "b"], 2);
    render(<CreateProblemButton kind="puzzle" />);
    press("puzzle-create");
    press("puzzle-create-new");
    expect(push).not.toHaveBeenCalled();
    press("puzzle-create-drafts");
    expect(push).toHaveBeenCalledWith("/practice/puzzle/drafts");
  });

  it("offers position memory its own drafts and leads to its own screens", () => {
    state.list = {
      drafts: [draft("p"), draft("m", "memory"), draft("n", "memory")],
      limit: 20,
    };
    render(<CreateProblemButton kind="memory" />);
    press("memory-create");
    press("memory-create-continue");
    expect(push).toHaveBeenLastCalledWith({
      pathname: "/practice/position-memory/compose/position",
      params: { draft: "m" },
    });
    press("memory-create");
    press("memory-create-new");
    expect(push).toHaveBeenLastCalledWith({
      pathname: "/practice/position-memory/compose/position",
      params: {},
    });
    press("memory-create");
    press("memory-create-drafts");
    expect(push).toHaveBeenLastCalledWith("/practice/position-memory/drafts");
  });
});
