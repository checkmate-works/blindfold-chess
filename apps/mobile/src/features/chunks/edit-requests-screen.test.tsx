import type { ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const focus = vi.hoisted(() => ({ set: (_: boolean) => {} }));

vi.mock("react-native", () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Alert: {
      // The confirmation is taken at once: its last button is the action.
      alert: (
        _title: string,
        _message?: string,
        buttons?: { onPress?: () => void }[],
      ) => buttons?.at(-1)?.onPress?.(),
    },
    ScrollView: box,
    StyleSheet: { create: (styles: unknown) => styles },
    Text: box,
    View: box,
  };
});
vi.mock("expo-router", async () => {
  const { useEffect, useState } = await import("react");
  return {
    useLocalSearchParams: () => ({ slug: "back-rank" }),
    useFocusEffect: (effect: () => void | (() => void)) => {
      const [focused, setFocused] = useState(true);
      useEffect(() => {
        const others = focus.set;
        focus.set = (next) => {
          others(next);
          setFocused(next);
        };
      }, []);
      useEffect(() => (focused ? effect() : undefined), [effect, focused]);
    },
  };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("../../auth/membership", () => ({
  mayHaveUsername: () => true,
  viewerAvatarUrl: () => null,
}));
vi.mock("../../auth/use-auth", () => ({
  useAuth: () => ({ status: "signedIn" }),
}));
vi.mock("../../components", () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Button: (props: {
      onPress: () => void;
      disabled?: boolean;
      loading?: boolean;
      testID: string;
    }) => (
      <button
        data-testid={props.testID}
        disabled={props.disabled || props.loading}
        onClick={props.onPress}
      />
    ),
    ListRow: () => null,
    ListSection: box,
    Screen: box,
    SkeletonListSection: () => null,
  };
});
vi.mock("../../components/MemberAvatar", () => ({ MemberAvatar: () => null }));
vi.mock("../../components/MoreButton", () => ({ MoreButton: () => null }));
vi.mock("../../theme", () => ({
  borderRadius: {},
  fontSize: {},
  fontWeight: {},
  spacing: {},
  touchTarget: {},
  useTheme: () => ({ colors: {} }),
}));
vi.mock("../members/MemberLink", () => ({ MemberLink: () => null }));
vi.mock("../moderation", () => ({
  ModerationSnackbar: () => null,
  PlayerActionsSheet: () => null,
}));
vi.mock("./ChunkRow", () => ({ InReviewBadge: () => null }));
vi.mock("./ChunksPanels", () => ({ ChunksSignUpOffer: () => null }));
vi.mock("./chunks-api", () => ({
  chunkErrorKey: (code: string) => code,
  fetchChunkEditRequests: vi.fn(),
  resolveChunkEditRequest: vi.fn(),
}));

// The screen's test lives here because every file under `src/app` is a route.
import ChunkEditRequestsScreen from "../../app/chunks/[slug]/edit-requests";
import {
  fetchChunkEditRequests,
  resolveChunkEditRequest,
  type ChunkEditRequest,
} from "./chunks-api";

const request = (id: string): ChunkEditRequest => ({
  id,
  proposedTitle: "A better title",
  proposedDescription: null,
  comment: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  proposer: { userId: "ann", username: "ann" } as ChunkEditRequest["proposer"],
  self: false,
  checked: true,
});

it("lets the author go on after leaving while a request was handled", async () => {
  vi.mocked(fetchChunkEditRequests).mockResolvedValue({
    owner: true,
    requests: [request("1"), request("2")],
  });
  let answer: (result: { error: string }) => void = () => {};
  vi.mocked(resolveChunkEditRequest).mockReturnValue(
    new Promise((resolve) => {
      answer = resolve as typeof answer;
    }) as ReturnType<typeof resolveChunkEditRequest>,
  );
  render(<ChunkEditRequestsScreen />);
  fireEvent.click(await screen.findByTestId("chunk-edit-request-1-accept"));
  const other = () =>
    screen.getByTestId<HTMLButtonElement>("chunk-edit-request-2-accept");
  expect(other().disabled).toBe(true);

  await act(async () => focus.set(false));
  await act(async () => answer({ error: "offline" }));
  await act(async () => focus.set(true));

  expect(other().disabled).toBe(false);
});
