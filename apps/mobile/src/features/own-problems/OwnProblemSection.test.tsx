import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  alert: vi.fn(),
  deleteProblem: vi.fn(),
  postScreenNotice: vi.fn(),
}));

vi.mock("react-native", () => ({
  Alert: { alert: mocks.alert },
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("../../theme", () => ({ spacing: {} }));
vi.mock("../../navigation/screen-notice", () => ({
  postScreenNotice: mocks.postScreenNotice,
}));
vi.mock("../position-compose/problem-edit-api", () => ({
  deleteProblem: mocks.deleteProblem,
}));
vi.mock("./own-problems-api", () => ({
  OWN_PROBLEM_ROUTES: {
    puzzle: { practice: "/practice/puzzle" },
    memoryPosition: { practice: "/practice/position-memory" },
  },
}));
vi.mock("../../components", () => {
  type Pressed = {
    onPress: () => void;
    disabled?: boolean;
    loading?: boolean;
    testID: string;
  };
  const Press = ({
    onPress,
    disabled,
    loading,
    testID,
    subtitle,
  }: Pressed & { subtitle?: string }) => (
    <button
      data-testid={testID}
      disabled={disabled || loading}
      onClick={onPress}
    >
      {subtitle}
    </button>
  );
  return {
    Button: Press,
    ListRow: Press,
    ListIcon: () => null,
    ListSection: ({ children }: { children: ReactNode }) => children,
    FormError: ({ message, testID }: { message: string; testID: string }) => (
      <p data-testid={testID}>{message}</p>
    ),
  };
});

import { OwnProblemSection } from "./OwnProblemSection";

const onDeleted = vi.fn();
const button = (testID: string) =>
  screen.getByTestId<HTMLButtonElement>(testID);

/** Presses the destructive button of the question last asked. */
const confirm = () => {
  const buttons = mocks.alert.mock.lastCall?.[2] as {
    style: string;
    onPress?: () => void;
  }[];
  act(() => buttons.find(({ style }) => style === "destructive")?.onPress?.());
};

/** Holds the deletion open until it is answered with an error name or null. */
const holdDeletion = () => {
  const { promise, resolve } = Promise.withResolvers<string | null>();
  mocks.deleteProblem.mockReturnValue(promise);
  return (error: string | null) =>
    act(async () => {
      resolve(error);
      await promise;
    });
};

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe("the author's actions on a published problem", () => {
  it.each([
    ["puzzle", "/practice/puzzle/compose/position"],
    ["memoryPosition", "/practice/position-memory/compose/position"],
  ] as const)("opens a %s in its own composer to edit", (kind, pathname) => {
    render(
      <OwnProblemSection
        kind={kind}
        id="p1"
        pendingEditRequests={0}
        onDeleted={onDeleted}
      />,
    );
    fireEvent.click(button("own-problem-edit"));
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith({
      pathname,
      params: { edit: "p1" },
    });
  });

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
          onDeleted={onDeleted}
        />,
      );
      const row = button("own-problem-edit-requests");
      expect(row.textContent).toBe("problemEditRequests.row.pendingCount");
      fireEvent.click(row);
      expect(mocks.push).toHaveBeenCalledExactlyOnceWith({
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
        onDeleted={onDeleted}
      />,
    );
    expect(button("own-problem-edit-requests").textContent).toBe(
      "problemEditRequests.row.nonePending",
    );
  });

  it.each([
    ["puzzle", "puzzle"],
    ["memoryPosition", "memory"],
  ] as const)(
    "deletes a %s only once confirmed, then closes the page before saying so",
    async (kind, composeKind) => {
      const answer = holdDeletion();
      render(
        <OwnProblemSection
          kind={kind}
          id="p1"
          pendingEditRequests={0}
          onDeleted={onDeleted}
        />,
      );

      fireEvent.click(button("own-problem-delete"));
      expect(mocks.alert).toHaveBeenCalledExactlyOnceWith(
        `ownProblems.${kind}.deleteConfirm.title`,
        `ownProblems.${kind}.deleteConfirm.message`,
        expect.anything(),
      );
      expect(mocks.deleteProblem).not.toHaveBeenCalled();

      confirm();
      expect(mocks.deleteProblem).toHaveBeenCalledExactlyOnceWith(
        composeKind,
        "p1",
      );
      expect(button("own-problem-edit").disabled).toBe(true);
      expect(button("own-problem-delete").disabled).toBe(true);
      expect(onDeleted).not.toHaveBeenCalled();

      await answer(null);
      expect(onDeleted).toHaveBeenCalledOnce();
      expect(mocks.postScreenNotice).toHaveBeenCalledExactlyOnceWith({
        kind: "positionDeleted",
        as: composeKind,
      });
      expect(onDeleted).toHaveBeenCalledBefore(mocks.postScreenNotice);
    },
  );

  it("stays with an error when the deletion fails, and can be tried again", async () => {
    const answer = holdDeletion();
    render(
      <OwnProblemSection
        kind="puzzle"
        id="p1"
        pendingEditRequests={0}
        onDeleted={onDeleted}
      />,
    );
    fireEvent.click(button("own-problem-delete"));
    confirm();
    await answer("offline");

    expect(screen.getByTestId("own-problem-delete-error").textContent).toBe(
      "ownProblems.deleteFailed",
    );
    expect(onDeleted).not.toHaveBeenCalled();
    expect(mocks.postScreenNotice).not.toHaveBeenCalled();
    expect(button("own-problem-edit").disabled).toBe(false);
    expect(button("own-problem-delete").disabled).toBe(false);

    holdDeletion();
    fireEvent.click(button("own-problem-delete"));
    confirm();
    expect(screen.queryByTestId("own-problem-delete-error")).toBeNull();
  });

  it("does not go back again when the page was left during the deletion", async () => {
    const answer = holdDeletion();
    const { unmount } = render(
      <OwnProblemSection
        kind="puzzle"
        id="p1"
        pendingEditRequests={0}
        onDeleted={onDeleted}
      />,
    );
    fireEvent.click(button("own-problem-delete"));
    confirm();
    unmount();
    await answer(null);

    expect(onDeleted).not.toHaveBeenCalled();
    expect(mocks.postScreenNotice).toHaveBeenCalledOnce();
  });
});
