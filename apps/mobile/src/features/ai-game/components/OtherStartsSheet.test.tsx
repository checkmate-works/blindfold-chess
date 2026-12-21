import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];

vi.mock("expo-router", () => ({
  useRouter: () => ({
    push: (href: string) => calls.push(`push ${href}`),
  }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../../components", () => ({
  BottomSheet: ({
    visible,
    title,
    children,
  }: {
    visible: boolean;
    title: string;
    children?: ReactNode;
  }) =>
    visible ? (
      <section>
        <h2>{title}</h2>
        {children}
      </section>
    ) : null,
  ListIcon: () => null,
  ListSection: ({ children }: { children?: ReactNode }) => (
    <div>{children}</div>
  ),
  ListRow: ({
    title,
    subtitle,
    onPress,
    testID,
  }: {
    title: string;
    subtitle?: string;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {title}
      {subtitle ? <small>{subtitle}</small> : null}
    </button>
  ),
}));

import { OtherStartsSheet } from "./OtherStartsSheet";

afterEach(() => {
  cleanup();
  calls.length = 0;
});

describe("OtherStartsSheet", () => {
  it("lists the position, the opening and the PGN start in the web's order, each with a line on what it does", () => {
    render(<OtherStartsSheet visible onClose={vi.fn()} />);
    expect(screen.getByRole("heading").textContent).toBe(
      "aiGame.starts.otherStarts",
    );
    expect(screen.getAllByRole("button").map((row) => row.textContent)).toEqual(
      [
        "aiGame.starts.position.titleaiGame.starts.position.description",
        "aiGame.starts.opening.titleaiGame.starts.opening.description",
        "aiGame.starts.pgn.titleaiGame.starts.pgn.description",
      ],
    );
  });

  it("closes the sheet before it opens the chosen start's screen", () => {
    const onClose = vi.fn(() => calls.push("close"));
    render(<OtherStartsSheet visible onClose={onClose} />);

    fireEvent.click(screen.getByTestId("other-start-pgn"));
    expect(calls).toEqual(["close", "push /play/ai-game/pgn"]);

    calls.length = 0;
    fireEvent.click(screen.getByTestId("other-start-opening"));
    expect(calls).toEqual(["close", "push /play/ai-game/opening"]);

    calls.length = 0;
    fireEvent.click(screen.getByTestId("other-start-position"));
    expect(calls).toEqual(["close", "push /play/ai-game/position"]);
  });

  it("draws nothing while closed", () => {
    render(<OtherStartsSheet visible={false} onClose={vi.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
