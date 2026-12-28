import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const back = vi.hoisted(() => vi.fn());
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
  useRouter: () => ({ canGoBack: () => true, back, replace: vi.fn() }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "en" } }),
}));
vi.mock("../../components", () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return { BottomBar: box, Screen: box, SectionTitle: box };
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
  OwnProblemSection: ({ onDeleted }: { onDeleted: () => void }) => (
    <button onClick={onDeleted}>deleted</button>
  ),
}));
vi.mock("../own-problems/own-problems-api", () => ({ OWN_PROBLEM_ROUTES: {} }));
vi.mock("../problem-author/use-problem-byline", () => ({
  useProblemByline: () => ({ row: null, isOwn: true, authorId: "author" }),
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

describe("a problem's page after Report, Block or its deletion", () => {
  beforeEach(() => {
    back.mockReset();
    commentBlocked.mockReset();
    render(
      <ProblemDetailScreen
        kind="puzzle"
        record={{ state: problem, loaded: problem } as never}
        title=""
        loadFailedText=""
        descriptionTitle=""
        help={{ open: vi.fn(), sheet: null } as never}
        showSideToMove
        boardTestID="board"
        footer={null}
      />,
    );
  });
  afterEach(cleanup);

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
