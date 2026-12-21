import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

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
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("../../auth/use-auth", () => ({
  useAuth: () => ({ status: "signedIn", account: { username: "viewer" } }),
}));
vi.mock("../../components", () => ({
  Screen: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  ListSection: () => null,
  ListRow: () => null,
}));
vi.mock("../../components/MemberAvatar", () => ({ MemberAvatar: () => null }));
vi.mock("../dojo/BeltBadge", () => ({ BeltBadge: () => null }));
vi.mock("../moderation", () => ({
  ModerationSnackbar: () => null,
  PlayerActionsSheet: () => null,
}));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  borderRadius: {},
  fontSize: {},
  fontWeight: {},
  spacing: {},
  touchTarget: {},
}));
vi.mock("./member-profile-api", () => ({
  countryFlag: () => null,
  countryName: () => "",
  fetchMemberProfile: () =>
    Promise.resolve({
      userId: "u1",
      username: "alice",
      displayName: "Alice",
      avatarUrl: null,
      bio: null,
      flair: null,
      country: null,
      rankSlug: null,
      self: false,
    }),
}));
vi.mock("./MemberGamesSection", () => ({ MemberGamesSection: () => null }));
const useSharedGames = vi.hoisted(() => vi.fn());
vi.mock("../shared-games/use-shared-games", () => ({ useSharedGames }));

// The screen's test lives here because every file under `src/app` is a route.
import MemberProfileScreen from "../../app/members/[username]/index";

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
