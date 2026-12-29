import { useState, type ReactNode } from "react";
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
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../theme", () => ({ feedbackColors: {}, spacing: {} }));
vi.mock("../../navigation/screen-notice", () => ({
  postScreenNotice: mocks.postScreenNotice,
}));
vi.mock("../position-compose/problem-edit-api", () => ({
  deleteProblem: mocks.deleteProblem,
}));
vi.mock("../../components/BottomSheet", () => ({
  BottomSheet: ({
    visible,
    onClose,
    children,
  }: {
    visible: boolean;
    onClose: () => void;
    children: ReactNode;
  }) =>
    visible ? (
      <div data-testid="sheet">
        <button data-testid="sheet-close" onClick={onClose} />
        {children}
      </div>
    ) : null,
}));
vi.mock("../../components/MoreButton", () => ({
  MoreButton: ({
    onPress,
    testID,
  }: {
    onPress: () => void;
    testID: string;
  }) => <button data-testid={testID} onClick={onPress} />,
}));
vi.mock("../../components/FormError", () => ({
  FormError: ({ message, testID }: { message: string; testID: string }) => (
    <p data-testid={testID}>{message}</p>
  ),
}));
vi.mock("../../components/List", () => ({
  ListIcon: () => null,
  ListRow: ({
    onPress,
    disabled,
    testID,
  }: {
    onPress: () => void;
    disabled: boolean;
    testID: string;
  }) => <button data-testid={testID} disabled={disabled} onClick={onPress} />,
  ListSection: ({ children }: { children: ReactNode }) => children,
}));

import { OwnProblemMenu } from "./OwnProblemMenu";
import type { OwnProblemKind } from "./own-problems-api";

const leave = vi.fn();
const button = (testID: string) =>
  screen.getByTestId<HTMLButtonElement>(testID);
const sheet = () => screen.queryByTestId("sheet");

/** The page's part: it holds whether the deletion is under way. */
function Page({ kind }: { kind: OwnProblemKind }) {
  const [deleting, setDeleting] = useState(false);
  return (
    <OwnProblemMenu
      kind={kind}
      id="p1"
      title="Mate"
      deleting={deleting}
      onDeletingChange={setDeleting}
      leave={leave}
    />
  );
}

const renderOpened = (kind: OwnProblemKind = "puzzle") => {
  const page = render(<Page kind={kind} />);
  fireEvent.click(button("own-problem-own-actions"));
  return page;
};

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

describe("the menu of a problem the viewer published", () => {
  it("keeps Edit and Delete out of the page until it is opened", () => {
    render(<Page kind="puzzle" />);
    expect(screen.queryByTestId("own-problem-edit")).toBeNull();
    expect(screen.queryByTestId("own-problem-delete")).toBeNull();
  });

  it.each([
    ["puzzle", "/practice/puzzle/compose/position"],
    ["memoryPosition", "/practice/position-memory/compose/position"],
  ] as const)(
    "closes and opens a %s in its own composer to edit",
    (kind, pathname) => {
      renderOpened(kind);
      fireEvent.click(button("own-problem-edit"));
      expect(sheet()).toBeNull();
      expect(mocks.push).toHaveBeenCalledExactlyOnceWith({
        pathname,
        params: { edit: "p1" },
      });
    },
  );

  it.each([
    ["puzzle", "puzzle"],
    ["memoryPosition", "memory"],
  ] as const)(
    "deletes a %s only once confirmed, then closes the page before saying so",
    async (kind, composeKind) => {
      const answer = holdDeletion();
      renderOpened(kind);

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
      expect(leave).not.toHaveBeenCalled();

      await answer(null);
      expect(sheet()).toBeNull();
      expect(leave).toHaveBeenCalledOnce();
      expect(mocks.postScreenNotice).toHaveBeenCalledExactlyOnceWith({
        kind: "positionDeleted",
        as: composeKind,
      });
      expect(leave).toHaveBeenCalledBefore(mocks.postScreenNotice);
    },
  );

  it("stays open with an error when the deletion fails, and can be tried again", async () => {
    const answer = holdDeletion();
    renderOpened();
    fireEvent.click(button("own-problem-delete"));
    confirm();
    await answer("offline");

    expect(screen.getByTestId("own-problem-delete-error").textContent).toBe(
      "ownProblems.deleteFailed",
    );
    expect(leave).not.toHaveBeenCalled();
    expect(mocks.postScreenNotice).not.toHaveBeenCalled();
    expect(button("own-problem-edit").disabled).toBe(false);
    expect(button("own-problem-delete").disabled).toBe(false);

    holdDeletion();
    fireEvent.click(button("own-problem-delete"));
    confirm();
    expect(screen.queryByTestId("own-problem-delete-error")).toBeNull();
  });

  it("says in an alert that the deletion failed once the sheet was closed", async () => {
    const answer = holdDeletion();
    renderOpened();
    fireEvent.click(button("own-problem-delete"));
    confirm();
    fireEvent.click(button("sheet-close"));
    await answer("offline");

    expect(mocks.alert).toHaveBeenLastCalledWith("ownProblems.deleteFailed");
    expect(leave).not.toHaveBeenCalled();
  });

  it("does not go back again when the page was left during the deletion", async () => {
    const answer = holdDeletion();
    const { unmount } = renderOpened();
    fireEvent.click(button("own-problem-delete"));
    confirm();
    unmount();
    await answer(null);

    expect(leave).not.toHaveBeenCalled();
    expect(mocks.postScreenNotice).toHaveBeenCalledOnce();
  });
});
