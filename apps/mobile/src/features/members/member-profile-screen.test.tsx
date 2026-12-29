import type { ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { PlayerActionsSheetProps } from "../moderation";
import type { MemberProfile } from "./member-profile-api";

vi.mock("react-native", () => {
  const box = ({
    children,
    testID,
  }: {
    children?: ReactNode;
    testID?: string;
  }) => <div data-testid={testID}>{children}</div>;
  return {
    ActivityIndicator: () => null,
    Alert: { alert: vi.fn() },
    Pressable: () => null,
    ScrollView: box,
    Text: box,
    View: box,
    StyleSheet: { create: (styles: unknown) => styles },
  };
});
vi.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ username: "alice" }),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("@react-native-vector-icons/ionicons", () => ({ default: () => null }));
vi.mock("../../auth/use-auth", () => ({
  useAuth: () => ({ status: "signedIn", account: { username: "viewer" } }),
}));
vi.mock("../../components", () => ({
  Screen: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  ListSection: () => null,
  ListRow: () => null,
  Button: ({
    title,
    onPress,
    testID,
  }: {
    title: string;
    onPress: () => void;
    testID?: string;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {title}
    </button>
  ),
}));
vi.mock("../../components/MemberAvatar", () => ({ MemberAvatar: () => null }));
vi.mock("../dojo/BeltBadge", () => ({ BeltBadge: () => null }));
const sheet = vi.hoisted(() => ({
  props: null as PlayerActionsSheetProps | null,
}));
vi.mock("../moderation", () => ({
  ModerationSnackbar: () => null,
  PlayerActionsSheet: (props: PlayerActionsSheetProps) => {
    sheet.props = props;
    return null;
  },
}));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  borderRadius: {},
  fontSize: {},
  fontWeight: {},
  spacing: {},
  touchTarget: {},
}));
const { fetchMemberProfile, setMemberFollow } = vi.hoisted(() => ({
  fetchMemberProfile: vi.fn(),
  setMemberFollow: vi.fn(),
}));
vi.mock("./member-profile-api", () => ({
  countryFlag: () => null,
  countryName: () => "",
  memberFollowErrorKey: (code: string) => code,
  fetchMemberProfile,
  setMemberFollow,
}));
vi.mock("./MemberGamesSection", () => ({ MemberGamesSection: () => null }));
const useSharedGames = vi.hoisted(() => vi.fn());
vi.mock("../shared-games/use-shared-games", () => ({ useSharedGames }));
vi.mock("../articles/MemberArticlesSection", () => ({
  MemberArticlesSection: () => null,
}));
vi.mock("../articles/use-member-articles", () => ({
  useMemberArticles: () => ({
    state: { status: "loading" },
    loadingMore: false,
    loadMore: () => undefined,
  }),
}));

// The screen's test lives here because every file under `src/app` is a route.
import MemberProfileScreen from "../../app/members/[username]/index";

const ALICE: MemberProfile = {
  userId: "u1",
  username: "alice",
  displayName: "Alice",
  avatarUrl: null,
  bio: null,
  flair: null,
  country: null,
  rankSlug: null,
  self: false,
  following: false,
};

beforeEach(() => {
  fetchMemberProfile.mockResolvedValue(ALICE);
  setMemberFollow.mockReset();
  useSharedGames.mockReturnValue({ state: { status: "failed" } });
});
afterEach(cleanup);

it("keeps the profile when its games could not be read", async () => {
  useSharedGames.mockReturnValue({ state: { status: "failed" } });
  render(<MemberProfileScreen />);
  expect((await screen.findByTestId("member-profile-name")).textContent).toBe(
    "Alice",
  );
});

it("takes the profile off once the server will no longer show the member", async () => {
  useSharedGames.mockReturnValue({ state: { status: "notFound" } });
  render(<MemberProfileScreen />);
  expect(
    (await screen.findByText("memberProfile.notFound")).dataset.testid,
  ).toBe("member-profile-message");
  expect(screen.queryByTestId("member-profile-name")).toBeNull();
});

it("follows from the button under the name, which then says so", async () => {
  setMemberFollow.mockResolvedValue({ following: true });
  render(<MemberProfileScreen />);
  const button = await screen.findByTestId("member-profile-follow");
  expect(button.textContent).toBe("memberProfile.follow");

  await act(async () => button.click());
  expect(setMemberFollow).toHaveBeenCalledExactlyOnceWith("alice", true);
  expect(screen.getByTestId("member-profile-follow").textContent).toBe(
    "memberProfile.following",
  );
});

it.each<[string, Partial<MemberProfile>]>([
  ["on the viewer's own profile", { self: true }],
  ["when the server does not say whether it is followed", { following: null }],
])("has no Follow button %s", async (_, patch) => {
  fetchMemberProfile.mockResolvedValue({ ...ALICE, ...patch });
  render(<MemberProfileScreen />);
  await screen.findByTestId("member-profile-name");
  expect(screen.queryByTestId("member-profile-follow")).toBeNull();
});

it("offers Follow again on a followed member whose block was undone", async () => {
  fetchMemberProfile.mockResolvedValue({ ...ALICE, following: true });
  render(<MemberProfileScreen />);
  expect((await screen.findByTestId("member-profile-follow")).textContent).toBe(
    "memberProfile.following",
  );

  act(() => sheet.props?.onBlocked("u1"));
  expect(screen.queryByTestId("member-profile-follow")).toBeNull();
  expect(screen.getByTestId("member-profile-message").textContent).toBe(
    "memberProfile.blocked",
  );

  act(() => sheet.props?.onUnblocked("u1"));
  expect(screen.getByTestId("member-profile-follow").textContent).toBe(
    "memberProfile.follow",
  );
});
