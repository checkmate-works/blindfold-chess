import type { ReactNode } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Screen } from "../Screen";
import { TabScrollView } from "../TabScrollView";

type Style = Record<string, unknown>;
type StyleProp = Style | false | null | undefined | StyleProp[];

function flatten(style: StyleProp): Style {
  if (Array.isArray(style)) {
    return Object.assign({}, ...style.map(flatten));
  }
  return style ? style : {};
}

// Each stand-in records the style it was given under its test id, so a test
// reads the flattened style each element would lay out with.
const styles = new Map<string, Style>();

vi.mock("react-native", () => ({
  StyleSheet: {
    create: (sheet: unknown) => sheet,
    flatten: (style: StyleProp) => flatten(style),
  },
  View: ({ children, style }: { children?: ReactNode; style: StyleProp }) => {
    styles.set("window", flatten(style));
    return <div data-testid="window">{children}</div>;
  },
  ScrollView: ({
    children,
    style,
    contentContainerStyle,
  }: {
    children?: ReactNode;
    style: StyleProp;
    contentContainerStyle: StyleProp;
  }) => {
    styles.set("scroll", flatten(style));
    styles.set("scroll-content", flatten(contentContainerStyle));
    return <div>{children}</div>;
  },
}));
vi.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({
    children,
    style,
    edges,
  }: {
    children?: ReactNode;
    style: StyleProp;
    edges?: readonly string[];
  }) => {
    styles.set("column", { ...flatten(style), edges });
    return <div data-testid="column">{children}</div>;
  },
}));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: { page: "page-colour" } }),
  spacing: { md: 16, xl: 24, xxl: 40 },
}));

const column = { width: "100%", maxWidth: 640, alignSelf: "center" };

afterEach(() => {
  cleanup();
  styles.clear();
});

describe("Screen", () => {
  it("holds its children in a centred column capped at 640 inside a window-wide view", () => {
    const { getByTestId } = render(
      <Screen>
        <span>child</span>
      </Screen>,
    );

    expect(getByTestId("window").contains(getByTestId("column"))).toBe(true);
    expect(getByTestId("column").textContent).toBe("child");
    expect(styles.get("window")).toEqual({
      flex: 1,
      backgroundColor: "page-colour",
    });
    expect(styles.get("column")).toMatchObject({
      flex: 1,
      ...column,
      backgroundColor: "page-colour",
    });
  });

  it("gives the caller's style and edges to the column that holds the children", () => {
    render(
      <Screen edges={["top"]} style={{ justifyContent: "center", gap: 12 }}>
        <span>child</span>
      </Screen>,
    );

    expect(styles.get("column")).toMatchObject({
      ...column,
      justifyContent: "center",
      gap: 12,
      edges: ["top"],
    });
    expect(styles.get("window")).not.toHaveProperty("justifyContent");
  });

  it("paints the window either side of the column with the caller's background", () => {
    render(
      <Screen style={{ backgroundColor: "caller-colour" }}>
        <span>child</span>
      </Screen>,
    );

    expect(styles.get("window")).toMatchObject({
      backgroundColor: "caller-colour",
    });
    expect(styles.get("column")).toMatchObject({
      backgroundColor: "caller-colour",
    });
  });
});

describe("TabScrollView", () => {
  it("spans the window and lays its content out in a centred column capped at 640", () => {
    render(
      <TabScrollView>
        <span>child</span>
      </TabScrollView>,
    );

    expect(styles.get("scroll")).toEqual({ flex: 1 });
    expect(styles.get("scroll-content")).toMatchObject(column);
  });

  it("keeps the caller's content style on top of the column", () => {
    render(
      <TabScrollView contentContainerStyle={{ gap: 8 }}>
        <span>child</span>
      </TabScrollView>,
    );

    expect(styles.get("scroll-content")).toMatchObject({ ...column, gap: 8 });
  });
});
