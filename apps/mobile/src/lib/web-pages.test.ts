import * as Clipboard from "expo-clipboard";
import { Alert, Linking } from "react-native";
import type { AlertButton } from "react-native";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Alert: { alert: vi.fn() },
  Linking: { openURL: vi.fn() },
}));
vi.mock("expo-clipboard", () => ({
  setStringAsync: vi.fn(() => Promise.resolve(true)),
}));
vi.mock("expo-web-browser", () => ({ openBrowserAsync: vi.fn() }));
vi.mock("i18next", () => ({
  default: {
    t: (key: string, options?: { url?: string }) =>
      options?.url ? `${key}(${options.url})` : key,
  },
}));

import { openExternalUrl, openWebPage, WEB_ORIGIN } from "./web-pages";

const openURL = vi.mocked(Linking.openURL);
const alert = vi.mocked(Alert.alert);

/** Lets the `catch` on the rejected `openURL` promise run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function alertButtons(): AlertButton[] {
  return alert.mock.calls[0]?.[2] ?? [];
}

describe("openExternalUrl", () => {
  beforeEach(() => {
    openURL.mockReset();
    alert.mockReset();
  });

  it("opens the URL and shows nothing when the system browser opens", async () => {
    openURL.mockResolvedValue(undefined);

    openExternalUrl("https://lichess.org/analysis");
    await settle();

    expect(openURL).toHaveBeenCalledWith("https://lichess.org/analysis");
    expect(alert).not.toHaveBeenCalled();
  });

  it("tells the player, with the address, when the system refuses to open it", async () => {
    const url = `${WEB_ORIGIN}/en/forgot-password`;
    openURL.mockRejectedValue(new Error(`Unable to open URL: ${url}`));

    openExternalUrl(url);
    await settle();

    expect(alert).toHaveBeenCalledWith(
      "externalLink.openFailedTitle",
      `externalLink.openFailedMessage(${url})`,
      expect.any(Array),
    );
  });

  it("copies the address from the alert's Copy Link button", async () => {
    const url = `${WEB_ORIGIN}/ja/forgot-password`;
    openURL.mockRejectedValue(new Error(`Unable to open URL: ${url}`));

    openExternalUrl(url);
    await settle();
    alertButtons()
      .find((b) => b.text === "externalLink.copyLink")
      ?.onPress?.();

    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(url);
  });

  it("offers a cancel-style Close beside Copy Link", async () => {
    openURL.mockRejectedValue(new Error("Unable to open URL"));

    openExternalUrl("https://example.com");
    await settle();

    expect(alertButtons().map((b) => [b.text, b.style])).toEqual([
      ["externalLink.close", "cancel"],
      ["externalLink.copyLink", undefined],
    ]);
  });
});

describe("openWebPage", () => {
  it("opens the web app's page in the given locale through openExternalUrl", async () => {
    openURL.mockReset();
    alert.mockReset();
    openURL.mockRejectedValue(new Error("Unable to open URL"));

    openWebPage("/forgot-password", "pt-BR");
    await settle();

    expect(openURL).toHaveBeenCalledWith(`${WEB_ORIGIN}/pt-BR/forgot-password`);
    expect(alert).toHaveBeenCalledTimes(1);
  });
});
