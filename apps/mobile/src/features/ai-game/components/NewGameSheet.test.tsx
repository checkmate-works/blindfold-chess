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

import { NewGameSheet } from "./NewGameSheet";

afterEach(() => {
  cleanup();
  calls.length = 0;
});

describe("NewGameSheet", () => {
  it("lists the standard game first, then the other starts in the web's order, each with a line on what it does", () => {
    render(<NewGameSheet visible onClose={vi.fn()} />);
    expect(screen.getByRole("heading").textContent).toBe(
      "aiGame.starts.newGame",
    );
    expect(screen.getAllByRole("button").map((row) => row.textContent)).toEqual(
      [
        "aiGame.starts.standard.titleaiGame.starts.standard.description",
        "aiGame.starts.position.titleaiGame.starts.position.description",
        "aiGame.starts.opening.titleaiGame.starts.opening.description",
        "aiGame.starts.pgn.titleaiGame.starts.pgn.description",
      ],
    );
  });

  it("closes the sheet before it opens the chosen start's screen", () => {
    const onClose = vi.fn(() => calls.push("close"));
    render(<NewGameSheet visible onClose={onClose} />);

    fireEvent.click(screen.getByTestId("new-game-standard"));
    expect(calls).toEqual(["close", "push /play/ai-game"]);

    calls.length = 0;
    fireEvent.click(screen.getByTestId("new-game-pgn"));
    expect(calls).toEqual(["close", "push /play/ai-game/pgn"]);

    calls.length = 0;
    fireEvent.click(screen.getByTestId("new-game-opening"));
    expect(calls).toEqual(["close", "push /play/ai-game/opening"]);

    calls.length = 0;
    fireEvent.click(screen.getByTestId("new-game-position"));
    expect(calls).toEqual(["close", "push /play/ai-game/position"]);
  });

  it("draws nothing while closed", () => {
    render(<NewGameSheet visible={false} onClose={vi.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
