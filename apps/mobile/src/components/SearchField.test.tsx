import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SearchField } from "./SearchField";

type Style = Record<string, unknown>;
type StyleProp = Style | false | null | undefined | StyleProp[];

function flatten(style: StyleProp): Style {
  if (Array.isArray(style)) {
    return Object.assign({}, ...style.map(flatten));
  }
  return style ? style : {};
}

// One object the tests switch between platforms; the field reads
// `Platform.OS` while rendering, so a change takes effect on the next render.
const platform = vi.hoisted(() => ({ OS: "ios" as "ios" | "android" }));

vi.mock("react-native", () => ({
  Platform: platform,
  StyleSheet: {
    create: (sheet: unknown) => sheet,
    flatten: (style: StyleProp) => flatten(style),
  },
  View: ({ children, style }: { children?: ReactNode; style: StyleProp }) => (
    <div data-style={JSON.stringify(flatten(style))}>{children}</div>
  ),
  TextInput: ({
    value,
    onChangeText,
    clearButtonMode,
    testID,
    style,
  }: {
    value: string;
    onChangeText: (text: string) => void;
    clearButtonMode?: string;
    testID?: string;
    style: StyleProp;
  }) => (
    <input
      value={value}
      onChange={(event) => onChangeText(event.target.value)}
      data-clear-button-mode={clearButtonMode}
      data-style={JSON.stringify(flatten(style))}
      data-testid={testID}
    />
  ),
  Pressable: ({
    children,
    onPress,
    accessibilityLabel,
    testID,
  }: {
    children?: ReactNode;
    onPress: () => void;
    accessibilityLabel?: string;
    testID?: string;
  }) => (
    <button
      type="button"
      onClick={onPress}
      aria-label={accessibilityLabel}
      data-testid={testID}
    >
      {children}
    </button>
  ),
}));
vi.mock("@react-native-vector-icons/ionicons", () => ({
  default: ({ name }: { name: string }) => <i data-icon={name} />,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../theme", () => ({
  spacing: { sm: 8 },
  touchTarget: { actionSize: 48 },
  useTheme: () => ({
    colors: { foreground: "foreground", mutedForeground: "muted-foreground" },
  }),
}));

afterEach(() => {
  cleanup();
  platform.OS = "ios";
});

function renderField(value: string, onChangeText = vi.fn()) {
  render(
    <SearchField
      value={value}
      onChangeText={onChangeText}
      placeholder="Search"
      testID="search"
      style={{ backgroundColor: "muted", marginBottom: 16 }}
    />,
  );
  return onChangeText;
}

describe("SearchField on Android", () => {
  it("draws no clear button while the field is empty", () => {
    platform.OS = "android";
    renderField("");
    expect(screen.queryByTestId("search-clear")).toBeNull();
  });

  it("draws a labelled clear button while there is text, and pressing it empties the field", () => {
    platform.OS = "android";
    const onChangeText = renderField("knight");
    const clear = screen.getByTestId("search-clear");
    expect(clear.getAttribute("aria-label")).toBe("common.clearText");
    expect(clear.querySelector("[data-icon='close-circle']")).not.toBeNull();
    fireEvent.click(clear);
    expect(onChangeText).toHaveBeenCalledWith("");
  });

  it("keeps the typed text clear of the button on the right", () => {
    platform.OS = "android";
    renderField("knight");
    const style = JSON.parse(
      screen.getByTestId("search").getAttribute("data-style") ?? "{}",
    ) as Style;
    expect(style.paddingRight).toBe(48);
  });
});

describe("SearchField on iOS", () => {
  it("leaves clearing to the system's own button and draws none of its own", () => {
    renderField("knight");
    expect(screen.queryByTestId("search-clear")).toBeNull();
    expect(
      screen.getByTestId("search").getAttribute("data-clear-button-mode"),
    ).toBe("while-editing");
  });
});

describe("SearchField's box", () => {
  it("draws the caller's box on the field and moves its margins to the wrapper, so the clear button spans the drawn box", () => {
    renderField("");
    const input = screen.getByTestId("search");
    const inputStyle = JSON.parse(
      input.getAttribute("data-style") ?? "{}",
    ) as Style;
    const wrapperStyle = JSON.parse(
      input.parentElement?.getAttribute("data-style") ?? "{}",
    ) as Style;
    expect(inputStyle.backgroundColor).toBe("muted");
    expect(inputStyle.marginBottom).toBeUndefined();
    expect(wrapperStyle.marginBottom).toBe(16);
  });
});
