import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DraftStatusLine } from "./DraftStatusLine";

const announced = vi.hoisted(() => vi.fn());

// The shared stand-in drops styles, and the colour and the held height are
// what this component decides, so its views and texts keep theirs here.
vi.mock("react-native", async () => {
  const flat = (style: unknown): object =>
    Object.assign({}, ...[style].flat(3).filter(Boolean));
  type Props = { children?: ReactNode; testID?: string; style?: unknown };
  return {
    ...(await import("../../test-support/react-native-mock")).reactNativeMock,
    View: ({ children, testID, style }: Props) => (
      <div data-testid={testID} style={flat(style)}>
        {children}
      </div>
    ),
    Text: ({ children, testID, style }: Props) => (
      <span data-testid={testID} style={flat(style)}>
        {children}
      </span>
    ),
  };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../components/Button", () => ({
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
vi.mock("../../layout/use-font-scale", () => ({ useFontScale: () => 1 }));
vi.mock("../../lib/live-region", () => ({
  useLiveRegion: (message: string | null) => {
    announced(message);
    return {};
  },
}));
vi.mock("../../theme", () => ({
  controlLabel: { lineHeight: 20 },
  controlSize: { sm: { paddingVertical: 11 } },
  fontSize: {},
  spacing: {},
  touchTarget: { actionSize: 44 },
  useTheme: () => ({
    colors: { mutedForeground: "gray", destructive: "red" },
  }),
}));

afterEach(cleanup);

const STATUSES = [
  "idle",
  "saving",
  "saved",
  "pendingLocal",
  "conflict",
  "error",
] as const;

describe("DraftStatusLine", () => {
  it.each([
    ["saving", "gray"],
    ["saved", "gray"],
    ["pendingLocal", "gray"],
    ["conflict", "red"],
    ["error", "red"],
  ] as const)("says %s in its own words, in %s", (status, color) => {
    render(<DraftStatusLine status={status} />);

    const text = screen.getByText(`positionCompose.status.${status}`);
    expect(text.style.color).toBe(color);
  });

  it("draws no text while idle", () => {
    render(<DraftStatusLine status="idle" onRetry={() => {}} />);

    expect(screen.getByTestId("draft-status").textContent).toBe("");
  });

  it.each(STATUSES)("holds the same height while %s", (status) => {
    render(<DraftStatusLine status={status} onRetry={() => {}} />);

    expect(screen.getByTestId("draft-status").style.minHeight).toBe("44px");
  });

  it("gives the reason of a failed save in place of the general line", () => {
    render(<DraftStatusLine status="error" errorMessage="Too many drafts" />);

    expect(screen.getByText("Too many drafts")).toBeTruthy();
    expect(screen.queryByText("positionCompose.status.error")).toBeNull();
  });

  it("does not show a leftover error message once the save succeeded", () => {
    render(<DraftStatusLine status="saved" errorMessage="Too many drafts" />);

    expect(screen.queryByText("Too many drafts")).toBeNull();
  });

  it.each(["pendingLocal", "error"] as const)(
    "offers Retry while %s",
    (status) => {
      const onRetry = vi.fn();
      render(<DraftStatusLine status={status} onRetry={onRetry} />);

      fireEvent.click(screen.getByTestId("draft-status-retry"));
      expect(onRetry).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["idle", "saving", "saved", "conflict"] as const)(
    "offers no Retry while %s",
    (status) => {
      render(<DraftStatusLine status={status} onRetry={() => {}} />);

      expect(screen.queryByTestId("draft-status-retry")).toBeNull();
    },
  );

  it("offers no Retry when the caller gives none", () => {
    render(<DraftStatusLine status="error" />);

    expect(screen.queryByTestId("draft-status-retry")).toBeNull();
  });

  it("announces how a save ended, not that one started", () => {
    const { rerender } = render(<DraftStatusLine status="saving" />);
    expect(announced).toHaveBeenLastCalledWith(null);

    rerender(<DraftStatusLine status="saved" />);
    expect(announced).toHaveBeenLastCalledWith("positionCompose.status.saved");
  });
});
