import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PositionDraftKind,
  PositionDraftSummary,
} from "@blindfold-chess/features/position-draft";

import { DraftsScreen } from "./DraftsScreen";

const push = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ list: null as unknown }));

vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  RefreshControl: () => null,
  ScrollView: ({ children }: { children: ReactNode }) => children,
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: object) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
  }),
}));
vi.mock("../../auth/use-auth", () => ({
  useAuth: () => ({ status: "signedIn" }),
}));
vi.mock("../../auth/membership", () => ({ mayHaveUsername: () => true }));
vi.mock("./use-draft-list", () => ({
  useDraftList: () => ({ list: state.list, reload: vi.fn(), remove: vi.fn() }),
}));
vi.mock("./drafts-api", () => ({ deleteDraft: vi.fn() }));
vi.mock("./ComposeSignUpOffer", () => ({ ComposeSignUpOffer: () => null }));
vi.mock("./DraftRow", () => ({
  DraftActionsSheet: () => null,
  DraftRow: ({
    draft,
    onOpen,
  }: {
    draft: PositionDraftSummary;
    onOpen: () => void;
  }) => <button data-testid="draft" title={draft.id} onClick={onOpen} />,
}));
vi.mock("../problem-list/ProblemListSections", () => ({
  ProblemListSkeleton: () => null,
}));
vi.mock("../../lib/use-pull-to-refresh", () => ({
  usePullToRefresh: () => ({}),
}));
vi.mock("../../navigation/ScreenNoticeSnackbar", () => ({
  ScreenNoticeSnackbar: () => null,
}));
vi.mock("../../components", () => ({
  Screen: ({ children }: { children: ReactNode }) => children,
  ListIcon: () => null,
  ListSection: ({
    children,
    footer,
  }: {
    children: ReactNode;
    footer?: string;
  }) => (
    <section>
      {children}
      {footer !== undefined && <p>{footer}</p>}
    </section>
  ),
  ListRow: ({
    title,
    value,
    onPress,
    disabled,
    testID,
  }: {
    title: string;
    value?: string;
    onPress?: () => void;
    disabled?: boolean;
    testID?: string;
  }) => (
    <button data-testid={testID} disabled={disabled} onClick={onPress}>
      {title}
      {value !== undefined && `: ${value}`}
    </button>
  ),
}));

const draft = (id: string, kind: PositionDraftKind): PositionDraftSummary => ({
  id,
  kind,
  title: null,
  fen: null,
  revision: 1,
  updatedAt: "2026-12-01",
  readable: true,
  unreadableReason: null,
});
const press = (testID: string) => fireEvent.click(screen.getByTestId(testID));

describe("DraftsScreen", () => {
  beforeEach(() => {
    state.list = {
      drafts: [
        draft("p", "puzzle"),
        draft("m", "memory"),
        draft("n", "memory"),
      ],
      limit: 20,
    };
  });
  afterEach(() => {
    cleanup();
    push.mockReset();
  });

  it.each([
    ["puzzle", ["p"], "/practice/puzzle"],
    ["memory", ["m", "n"], "/practice/position-memory"],
  ] as const)(
    "lists the %s drafts and goes on with one in its own composer",
    (kind, ids, base) => {
      render(<DraftsScreen kind={kind} />);
      const rows = screen.getAllByTestId("draft");
      expect(rows.map((row) => row.title)).toEqual(ids);
      fireEvent.click(rows[0]);
      expect(push).toHaveBeenLastCalledWith({
        pathname: `${base}/compose/position`,
        params: { draft: ids[0] },
      });
      press(`${kind}-drafts-create`);
      expect(push).toHaveBeenLastCalledWith(`${base}/compose/position`);
    },
  );

  it("counts both kinds against the limit and leads to the other's", () => {
    render(<DraftsScreen kind="puzzle" />);
    screen.getByText('positionCompose.drafts.total {"total":3,"limit":20}');
    expect(screen.getByTestId("puzzle-drafts-others").textContent).toBe(
      "memoryCompose.drafts.title: 2",
    );
    press("puzzle-drafts-others");
    expect(push).toHaveBeenLastCalledWith("/practice/position-memory/drafts");
  });

  it("closes a new problem at the limit even when the other kind fills it", () => {
    state.list = { drafts: [draft("p", "puzzle")], limit: 1 };
    render(<DraftsScreen kind="memory" />);
    expect(screen.queryByTestId("draft")).toBeNull();
    press("memory-drafts-create");
    expect(push).not.toHaveBeenCalled();
    screen.getByText('positionCompose.drafts.full {"limit":1}');
    press("memory-drafts-others");
    expect(push).toHaveBeenLastCalledWith("/practice/puzzle/drafts");
  });

  it("says nothing of the other kind while it has no drafts", () => {
    state.list = { drafts: [draft("p", "puzzle")], limit: 20 };
    render(<DraftsScreen kind="puzzle" />);
    expect(screen.queryByTestId("puzzle-drafts-others")).toBeNull();
  });
});
