import type { ReactNode } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const scroll = vi.hoisted(() => ({ props: {} as Record<string, unknown> }));
vi.mock("react-native", async () => ({
  ...(await import("../../test-support/react-native-mock")).reactNativeMock,
  ScrollView: ({ children, ...props }: { children?: ReactNode }) => {
    scroll.props = props;
    return <div>{children}</div>;
  },
}));
vi.mock("../../layout", () => ({
  contentColumn: { maxWidth: 640 },
  wideContentColumn: { maxWidth: 960 },
}));
vi.mock("../../theme", () => ({ spacing: { md: 16, xl: 24, xxl: 40 } }));

import { TabScrollView } from "../../components/TabScrollView";

afterEach(cleanup);

it("leaves a tab that does not pull to refresh as it was", () => {
  const { container } = render(<TabScrollView>child</TabScrollView>);
  const { refreshControl, ...rest } = scroll.props;
  expect(refreshControl).toBeUndefined();
  expect(rest).toEqual({
    contentInsetAdjustmentBehavior: "automatic",
    style: { flex: 1 },
    contentContainerStyle: [
      { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 40, gap: 24 },
      { maxWidth: 640 },
      undefined,
    ],
  });
  expect(container.textContent).toBe("child");
});

it("hands the refresh control to the scroll view, everything else unchanged", () => {
  render(<TabScrollView>child</TabScrollView>);
  const { refreshControl: _none, ...without } = scroll.props;
  const control = <i />;
  render(<TabScrollView refreshControl={control}>child</TabScrollView>);
  expect(scroll.props).toEqual({ ...without, refreshControl: control });
});
