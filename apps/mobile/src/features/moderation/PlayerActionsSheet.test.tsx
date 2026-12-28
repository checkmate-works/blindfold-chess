import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  ActivityIndicator: () => <i />,
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
    i18n: { language: "en" },
  }),
}));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  feedbackColors: {},
  fontSize: {},
  spacing: {},
}));
vi.mock("../../lib/web-pages", () => ({ openWebPage: vi.fn() }));
vi.mock("../../components", () => ({
  BottomSheet: ({
    visible,
    title,
    children,
  }: {
    visible: boolean;
    title: string;
    children?: ReactNode;
  }) =>
    visible ? (
      <section>
        <h2>{title}</h2>
        {children}
      </section>
    ) : null,
  Button: () => null,
  ListIcon: () => null,
  ListSection: ({ children }: { children?: ReactNode }) => (
    <div>{children}</div>
  ),
  ListRow: ({
    title,
    subtitle,
    onPress,
    testID,
  }: {
    title: string;
    subtitle?: string;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {title}
      {subtitle ? (
        <small data-testid={`${testID}-subtitle`}>{subtitle}</small>
      ) : null}
    </button>
  ),
}));
vi.mock("./ReportForm", () => ({
  EMPTY_REPORT_DRAFT: { reason: null, details: "" },
  ReportForm: () => <div data-testid="report-form" />,
}));
vi.mock("./block-actions", () => ({ blockWithUndo: vi.fn() }));
vi.mock("./moderation-api", () => ({ sendReport: vi.fn() }));

import type { ModeratedPlayer } from "./block-actions";
import { PlayerActionsSheet } from "./PlayerActionsSheet";

afterEach(cleanup);

function renderSheet(player: ModeratedPlayer) {
  render(
    <PlayerActionsSheet
      player={player}
      onClose={vi.fn()}
      onBlocked={vi.fn()}
      onUnblocked={vi.fn()}
    />,
  );
}

/** The Report row's line under it, and the form's title once it is tapped. */
function reportWording() {
  const subtitle =
    screen.queryByTestId("player-actions-report-subtitle")?.textContent ?? null;
  fireEvent.click(screen.getByTestId("player-actions-report"));
  const title = screen.getByRole("heading").textContent;
  return { subtitle, title };
}

const bob = { userId: "u2", name: "Bob" };

describe("PlayerActionsSheet", () => {
  it("says a comment on a published game is reported as the comment, as one under an announcement is", () => {
    renderSheet({
      ...bob,
      reportTarget: { targetType: "game_comment", targetId: "c1" },
    });
    const onGame = reportWording();
    cleanup();
    renderSheet({
      ...bob,
      reportTarget: { targetType: "topic_post", targetId: "p1" },
    });
    const onAnnouncement = reportWording();

    expect(onGame).toEqual({
      subtitle: "moderation.report.commentDescription",
      title: 'moderation.report.commentTitle {"name":"Bob"}',
    });
    expect(onAnnouncement).toEqual(onGame);
  });

  it("says a puzzle or a position-memory problem is reported as the problem", () => {
    renderSheet({
      ...bob,
      reportTarget: { targetType: "position", targetId: "p1" },
    });
    expect(reportWording()).toEqual({
      subtitle: "problemAuthor.report.description",
      title: 'problemAuthor.report.title {"name":"Bob"}',
    });
  });

  it("says a member's article is reported as the article", () => {
    renderSheet({
      ...bob,
      reportTarget: { targetType: "article", targetId: "a1" },
    });
    expect(reportWording()).toEqual({
      subtitle: "articles.report.description",
      title: 'articles.report.title {"name":"Bob"}',
    });
  });

  it("says an edit request is reported as the request", () => {
    renderSheet({
      ...bob,
      reportTarget: { targetType: "chunk_edit_request", targetId: "r1" },
    });
    expect(reportWording()).toEqual({
      subtitle: "chunks.editRequests.report.description",
      title: 'chunks.editRequests.report.title {"name":"Bob"}',
    });
  });

  it("says a published game is reported as the game, and a member as the member", () => {
    renderSheet({
      ...bob,
      reportTarget: { targetType: "game", targetId: "g1" },
    });
    expect(reportWording()).toEqual({
      subtitle: "sharedGames.detail.report.description",
      title: 'sharedGames.detail.report.title {"name":"Bob"}',
    });
    cleanup();

    renderSheet(bob);
    expect(reportWording()).toEqual({
      subtitle: null,
      title: 'moderation.report.title {"name":"Bob"}',
    });
  });
});
