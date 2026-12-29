import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());

vi.mock("expo-router", () => ({ useRouter: () => ({ push }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("./own-problems-api", () => ({
  OWN_PROBLEM_ROUTES: {
    puzzle: { practice: "/practice/puzzle" },
    memoryPosition: { practice: "/practice/position-memory" },
  },
}));
vi.mock("../../components", () => ({
  ListRow: ({
    onPress,
    disabled,
    testID,
    subtitle,
  }: {
    onPress: () => void;
    disabled: boolean;
    testID: string;
    subtitle: string;
  }) => (
    <button data-testid={testID} disabled={disabled} onClick={onPress}>
      {subtitle}
    </button>
  ),
  ListIcon: () => null,
  ListSection: ({ children }: { children: ReactNode }) => children,
}));

import { OwnProblemSection } from "./OwnProblemSection";

const row = () => screen.getByTestId("own-problem-edit-requests");

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe("the author's section on a published problem", () => {
  it.each([
    ["puzzle", "/practice/puzzle/edit-requests"],
    ["memoryPosition", "/practice/position-memory/edit-requests"],
  ] as const)(
    "opens the pattern suggestions of a %s inside the app",
    (kind, pathname) => {
      render(
        <OwnProblemSection
          kind={kind}
          id="p1"
          pendingEditRequests={2}
          disabled={false}
        />,
      );
      expect(row().textContent).toBe("problemEditRequests.row.pendingCount");
      fireEvent.click(row());
      expect(push).toHaveBeenCalledExactlyOnceWith({
        pathname,
        params: { id: "p1" },
      });
    },
  );

  it("says so when no suggestion is waiting", () => {
    render(
      <OwnProblemSection
        kind="puzzle"
        id="p1"
        pendingEditRequests={0}
        disabled={false}
      />,
    );
    expect(row().textContent).toBe("problemEditRequests.row.nonePending");
  });
});
