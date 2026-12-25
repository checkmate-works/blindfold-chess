import { useEffect } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useAuth, type AuthStatus } from "../../auth/use-auth";
import { NotificationBell } from "./NotificationBell";
import { fetchUnreadNotificationCount } from "./notifications-api";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
// The home tab is "focused" once, as it mounts.
vi.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) =>
    useEffect(effect, [effect]),
  useRouter: () => ({ push }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../auth/use-auth", () => ({ useAuth: vi.fn() }));
vi.mock("./notifications-api", () => ({
  fetchUnreadNotificationCount: vi.fn(),
}));
vi.mock("../../navigation/HeaderIconButton", () => ({
  HeaderIconButton: ({
    accessibilityLabel,
    badge,
    onPress,
  }: {
    accessibilityLabel: string;
    badge: boolean;
    onPress: () => void;
  }) => (
    <button
      aria-label={accessibilityLabel}
      data-badge={String(badge)}
      onClick={onPress}
    />
  ),
}));

function as(status: AuthStatus) {
  vi.mocked(useAuth).mockReturnValue({ status } as ReturnType<typeof useAuth>);
}

beforeEach(() => {
  push.mockReset();
  vi.mocked(fetchUnreadNotificationCount).mockReset().mockResolvedValue(3);
});
afterEach(cleanup);

it.each<AuthStatus>(["signedOut", "unavailable", "loading"])(
  "is there without a dot, and reads no count, when the player is %s",
  (status) => {
    as(status);
    render(<NotificationBell />);
    const bell = screen.getByRole("button", { name: "notifications.bell" });
    expect(bell.dataset.badge).toBe("false");
    expect(fetchUnreadNotificationCount).not.toHaveBeenCalled();
    bell.click();
    expect(push).toHaveBeenCalledExactlyOnceWith("/notifications");
  },
);

it("has a dot, and says so, while something is unread for a signed-in player", async () => {
  as("signedIn");
  render(<NotificationBell />);
  const bell = await screen.findByRole("button", {
    name: "notifications.bellUnread",
  });
  expect(bell.dataset.badge).toBe("true");
});

it("does not leave one player's dot for the next", async () => {
  as("signedIn");
  const { rerender } = render(<NotificationBell />);
  await waitFor(() =>
    expect(screen.getByRole("button").dataset.badge).toBe("true"),
  );

  as("signedOut");
  rerender(<NotificationBell />);
  expect(screen.getByRole("button").dataset.badge).toBe("false");

  vi.mocked(fetchUnreadNotificationCount).mockResolvedValue("failed");
  as("signedIn");
  rerender(<NotificationBell />);
  await waitFor(() =>
    expect(fetchUnreadNotificationCount).toHaveBeenCalledTimes(2),
  );
  expect(screen.getByRole("button").dataset.badge).toBe("false");
});
