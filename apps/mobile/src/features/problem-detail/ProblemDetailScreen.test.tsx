import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const back = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
const commentBlocked = vi.hoisted(() => vi.fn());

vi.mock("react-native", () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    ScrollView: box,
    Text: box,
    View: box,
    StyleSheet: { create: (styles: unknown) => styles },
  };
});
vi.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ canGoBack: () => true, back, push, replace: vi.fn() }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { date: string }) =>
      values ? `${key} ${values.date}` : key,
    i18n: { language: "en" },
  }),
}));
vi.mock("../../components", () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    BottomBar: box,
    ListIcon: () => null,
    ListRow: ({
      title,
      subtitle,
      onPress,
      testID,
    }: {
      title: string;
      subtitle: string;
      onPress: () => void;
      testID: string;
    }) => (
      <button data-testid={testID} onClick={onPress}>
        {title} / {subtitle}
      </button>
    ),
    ListSection: box,
    Screen: box,
    SectionTitle: box,
  };
});
vi.mock("../../components/ScreenMessage", () => ({
  ScreenMessage: () => null,
}));
vi.mock("../../lib/use-scroll-into-view", () => ({
  useScrollIntoView: () => ({}),
}));
vi.mock("../../navigation/ScreenNoticeSnackbar", () => ({
  ScreenNoticeSnackbar: () => null,
}));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  fontSize: {},
  spacing: {},
}));
vi.mock("../own-problems/OwnProblemSection", () => ({
  OwnProblemSection: () => null,
}));
vi.mock("../own-problems/OwnProblemMenu", () => ({
  OwnProblemMenu: ({ leave }: { leave: () => void }) => (
    <button onClick={leave}>deleted</button>
  ),
}));
vi.mock("../own-problems/own-problems-api", () => ({
  OWN_PROBLEM_ROUTES: { puzzle: { practice: "/practice/puzzle" } },
}));
vi.mock("../problem-author/use-problem-byline", () => ({
  useProblemByline: (
    _problem: unknown,
    _likeCount: unknown,
    _onActions: unknown,
    ownMenu: ReactNode,
  ) => ({
    row: ownMenu,
    isOwn: true,
    authorId: "author",
    pendingEditRequests: 0,
  }),
}));
vi.mock("../problem-edit-requests/ProblemSuggestRow", () => ({
  ProblemSuggestRow: () => null,
}));
vi.mock("../puzzle/components/DetailBoard", () => ({
  useDetailBoard: () => ({ board: null }),
}));
vi.mock("../topic-comments/TopicComments", () => ({
  TopicComments: () => null,
}));
vi.mock("./problem-comment-topic", () => ({ problemCommentTopic: () => ({}) }));
// The sheet reduced to what it calls back with.
vi.mock("../topic-comments/TopicCommentOverlays", () => ({
  useTopicCommentsController: () => ({
    list: {},
    closeActions: vi.fn(),
    onBlocked: commentBlocked,
    onReported: vi.fn(),
  }),
  TopicCommentOverlays: ({
    controller,
  }: {
    controller: {
      closeActions: () => void;
      onBlocked: (id: string) => void;
      onReported: (id: string) => void;
    };
  }) => (
    <>
      <button onClick={() => controller.onBlocked("author")}>block</button>
      <button onClick={() => controller.onBlocked("other")}>block other</button>
      <button onClick={() => controller.onReported("p1")}>report</button>
      <button onClick={() => controller.onReported("c1")}>
        report comment
      </button>
      <button onClick={controller.closeActions}>close</button>
    </>
  ),
}));

import { ProblemDetailScreen } from "./ProblemDetailScreen";

const problem = { id: "p1", title: "Mate", fen: "", description: null };

const renderPage = (loaded: object) =>
  render(
    <ProblemDetailScreen
      kind="puzzle"
      record={{ state: loaded, loaded } as never}
      title=""
      loadFailedText=""
      descriptionTitle=""
      help={{ open: vi.fn(), sheet: null } as never}
      showSideToMove
      boardTestID="board"
      footer={null}
    />,
  );

afterEach(cleanup);

describe("the edit history's row on a problem's page", () => {
  it("names the date of the last edit and opens the history", () => {
    renderPage({ ...problem, lastEditedAt: "2026-12-01T12:00:00.000Z" });
    const row = screen.getByTestId("problem-history");
    expect(row.textContent).toBe(
      "problemHistory.title / problemHistory.lastEdited Dec 1, 2026",
    );

    fireEvent.click(row);
    expect(push).toHaveBeenCalledExactlyOnceWith({
      pathname: "/practice/puzzle/history",
      params: { id: "p1" },
    });
  });

  it.each([null, undefined])(
    "is not there without a recorded edit (%s)",
    (lastEditedAt) => {
      renderPage({ ...problem, lastEditedAt });
      expect(screen.queryByTestId("problem-history")).toBeNull();
    },
  );
});

describe("a problem's page after Report, Block or its deletion", () => {
  beforeEach(() => {
    back.mockReset();
    commentBlocked.mockReset();
    renderPage(problem);
  });

  it("closes as the author is blocked, once even when the sheet then closes", () => {
    fireEvent.click(screen.getByText("report"));
    expect(back).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("block"));
    fireEvent.click(screen.getByText("close"));
    expect(back).toHaveBeenCalledOnce();
  });

  it("closes with the sheet once the problem is reported", () => {
    fireEvent.click(screen.getByText("report"));
    fireEvent.click(screen.getByText("close"));
    expect(back).toHaveBeenCalledOnce();
  });

  it("closes once the viewer has deleted the problem", () => {
    fireEvent.click(screen.getByText("deleted"));
    expect(back).toHaveBeenCalledOnce();
  });

  it("stays when a comment is reported or its author blocked", () => {
    fireEvent.click(screen.getByText("report comment"));
    fireEvent.click(screen.getByText("block other"));
    fireEvent.click(screen.getByText("close"));
    expect(commentBlocked).toHaveBeenCalledWith("other");
    expect(back).not.toHaveBeenCalled();
  });
});
