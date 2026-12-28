import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  usePositionStart,
  type PositionStart,
} from "../hooks/usePositionStart";
import { PositionSetupFields } from "./PositionSetupFields";

vi.mock("react-native", () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  Text: ({ children }: { children: ReactNode }) => children,
  View: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../../theme", () => ({
  fontSize: {},
  fontWeight: {},
  spacing: {},
  useTheme: () => ({ colors: {} }),
}));
vi.mock("../../../components", () => ({
  SideMark: () => null,
  SegmentedControl: (p: {
    options: { value: string }[];
    onChange: (value: string) => void;
    testIDPrefix: string;
  }) =>
    p.options.map(({ value }) => (
      <button
        key={value}
        data-testid={`${p.testIDPrefix}${value}`}
        onClick={() => p.onChange(value)}
      />
    )),
  TextField: (p: {
    value: string;
    onChangeText: (text: string) => void;
    hint: string;
    testID: string;
  }) => (
    <>
      <textarea
        data-testid={p.testID}
        value={p.value}
        onChange={(event) => p.onChangeText(event.target.value)}
      />
      <p data-testid="hint">{p.hint}</p>
    </>
  ),
}));
vi.mock("../../fen/components", () => ({
  FEN_EDITOR_BOARD_MAX_SIZE: 448,
  BoardTools: (p: { onClear: () => void; onLoadStart: () => void }) => (
    <>
      <button data-testid="clear" onClick={p.onClear} />
      <button data-testid="load-start" onClick={p.onLoadStart} />
    </>
  ),
  FenBoard: ({ fen }: { fen: string }) => <p data-testid="preview">{fen}</p>,
  FenBoardEditor: () => <p data-testid="editor" />,
}));
vi.mock("./PositionDetails", () => ({ PositionDetails: () => null }));

const START = "4k3/8/8/8/8/8/8/4K2R w K - 0 1";
const PASTED = "4k3/8/8/8/8/8/8/R3K3 b Q - 12 34";

let position: PositionStart;

function Host({ initialFen }: { initialFen?: string }) {
  position = usePositionStart({ initialFen });
  return <PositionSetupFields position={position} flipped={false} />;
}

const box = () => screen.getByTestId<HTMLTextAreaElement>("position-fen-input");
const type = (value: string) => fireEvent.change(box(), { target: { value } });

function openFen(initialFen?: string) {
  render(<Host initialFen={initialFen} />);
  fireEvent.click(screen.getByTestId("position-entry-fen"));
}

afterEach(cleanup);

describe("PositionSetupFields", () => {
  it("starts on the board editor and shows one way of entering at a time", () => {
    render(<Host />);
    expect(screen.queryByTestId("editor")).not.toBeNull();
    expect(screen.queryByTestId("position-fen-input")).toBeNull();

    fireEvent.click(screen.getByTestId("position-entry-fen"));
    expect(screen.queryByTestId("editor")).toBeNull();
    expect(screen.queryByTestId("position-side-w")).toBeNull();
    expect(box().value).toBe("");
  });

  it("keeps the side to move when the board is filled or cleared", () => {
    render(<Host />);
    fireEvent.click(screen.getByTestId("position-side-b"));

    fireEvent.click(screen.getByTestId("load-start"));
    expect(position.fen).toBe(
      "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1",
    );

    fireEvent.click(screen.getByTestId("clear"));
    expect(position.fen).toBe("8/8/8/8/8/8/8/8 b - - 0 1");
  });

  it("opens the box on the FEN of the position already set up", () => {
    openFen(START);
    expect(box().value).toBe(START);
  });

  it("takes a readable FEN at once and leaves the text as it was typed", () => {
    openFen();
    type(PASTED);
    expect(position.fen).toBe("4k3/8/8/8/8/8/8/R3K3 b Q - 0 1");
    expect(screen.getByTestId("preview").textContent).toBe(position.fen);
    expect(box().value).toBe(PASTED);
  });

  it("keeps the position and the text while the text cannot be read", () => {
    openFen(START);
    type("4k3/8/8");
    expect(box().value).toBe("4k3/8/8");
    expect(screen.getByTestId("hint").textContent).toBe(
      "aiGame.starts.position.fenUnreadable",
    );
    expect(screen.getByTestId("preview").textContent).toBe(START);

    // An emptied box is one about to be pasted into, not a mistake.
    type("");
    expect(box().value).toBe("");
    expect(screen.getByTestId("hint").textContent).toBe(
      "aiGame.starts.position.fenHint",
    );
    expect(position.fen).toBe(START);
  });

  it("shows the position's FEN again once it changes outside the box", () => {
    openFen(START);
    type(PASTED);
    act(() => position.setSideToMove("w"));
    expect(box().value).toBe("4k3/8/8/8/8/8/8/R3K3 w Q - 0 1");
  });
});
