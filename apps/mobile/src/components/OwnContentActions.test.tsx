import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("../theme", () => ({ feedbackColors: {}, spacing: {} }));
vi.mock("./FormError", () => ({ FormError: () => null }));
vi.mock("./List", () => ({
  ListIcon: () => null,
  ListRow: ({ testID }: { testID: string }) => <i data-testid={testID} />,
  ListSection: ({ children }: { children: ReactNode }) => children,
}));

import { OwnContentActions } from "./OwnContentActions";

afterEach(cleanup);

describe("OwnContentActions", () => {
  it.each([
    ["Edit and Delete for what can be edited", vi.fn(), 1],
    ["Delete alone for what is locked", undefined, 0],
  ])("offers %s", (_name, onEdit, editRows) => {
    render(
      <OwnContentActions
        editLabel="Edit"
        deleteLabel="Delete"
        onEdit={onEdit}
        onDelete={vi.fn()}
        busy={false}
        error={null}
        testIDPrefix="chunk"
        errorTestID="chunk-error"
      />,
    );
    expect(screen.queryAllByTestId("chunk-edit")).toHaveLength(editRows);
    expect(screen.queryAllByTestId("chunk-delete")).toHaveLength(1);
  });
});
