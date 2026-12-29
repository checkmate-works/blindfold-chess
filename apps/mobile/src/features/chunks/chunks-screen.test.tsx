import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ current: {} as unknown }));

vi.mock("react-native", () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    RefreshControl: () => null,
    ScrollView: box,
    View: box,
    StyleSheet: { create: (styles: unknown) => styles },
  };
});
vi.mock("expo-router", () => ({ useRouter: () => ({ push }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../auth/use-auth", () => ({ useAuth: () => auth.current }));
vi.mock("../../components", () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Screen: box,
    AboveFloatingActionButton: ({ children }: { children?: ReactNode }) => (
      <div data-testid="above-button">{children}</div>
    ),
    FilterChips: () => null,
    FloatingActionButton: ({
      onPress,
      accessibilityLabel,
      testID,
    }: {
      onPress: () => void;
      accessibilityLabel: string;
      testID: string;
    }) => (
      <button
        data-testid={testID}
        aria-label={accessibilityLabel}
        onClick={onPress}
      />
    ),
    useFloatingActionButtonClearance: () => 0,
  };
});
vi.mock("../../theme", () => ({ spacing: {} }));
vi.mock("./chunks-api", async () => ({
  CHUNK_FILTERS: (await import("@blindfold-chess/features/mobile-api"))
    .MOBILE_CHUNK_FILTERS,
  fetchChunks: vi.fn(),
}));
vi.mock("./ChunksPanels", () => ({
  ChunksPanels: () => <div data-testid="chunks" />,
  ChunksSignUpOffer: () => <div data-testid="offer" />,
}));
vi.mock("../moderation", () => ({
  ModerationSnackbar: () => <div data-testid="moderation-notice" />,
}));
vi.mock("../../navigation/ScreenNoticeSnackbar", () => ({
  ScreenNoticeSnackbar: () => <div data-testid="screen-notice" />,
}));
vi.mock("../problem-list/ProblemListSections", () => ({
  ProblemListSkeleton: () => null,
}));
vi.mock("../problem-list/use-paged-problems", () => ({
  usePagedProblems: () => ({ reload: vi.fn() }),
}));
vi.mock("../../lib/use-pull-to-refresh", () => ({
  usePullToRefresh: () => ({}),
}));

// The screen's test lives here because every file under `src/app` is a route.
import ChunksScreen from "../../app/chunks/index";

describe("the chunks list's create button", () => {
  beforeEach(() => {
    auth.current = { status: "signedIn", account: { username: "viewer" } };
  });
  afterEach(() => {
    cleanup();
    push.mockReset();
  });

  it("opens the form for a new chunk for a member", () => {
    render(<ChunksScreen />);
    fireEvent.click(screen.getByRole("button", { name: "chunks.list.write" }));
    expect(push).toHaveBeenCalledExactlyOnceWith("/chunks/new");
  });

  it.each([
    ["signed out", { status: "signedOut", account: null }],
    [
      "signed in without a username",
      { status: "signedIn", account: { username: null } },
    ],
  ])("is not drawn for a player %s, who sees the offer", (_, state) => {
    auth.current = state;
    render(<ChunksScreen />);
    expect(screen.getByTestId("offer")).toBeDefined();
    expect(screen.queryByTestId("chunk-create")).toBeNull();
  });

  it("is not drawn before it is known who is signed in", () => {
    auth.current = { status: "loading" };
    render(<ChunksScreen />);
    expect(screen.queryByTestId("chunk-create")).toBeNull();
  });

  it("keeps both notices in the area above it", () => {
    render(<ChunksScreen />);
    const above = screen.getByTestId("above-button");
    expect(above.contains(screen.getByTestId("screen-notice"))).toBe(true);
    expect(above.contains(screen.getByTestId("moderation-notice"))).toBe(true);
  });
});
