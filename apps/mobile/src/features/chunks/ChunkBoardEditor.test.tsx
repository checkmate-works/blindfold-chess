import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BoardAnnotations } from "@blindfold-chess/features/board-annotations";

import { ChunkBoardEditor } from "./ChunkBoardEditor";

vi.mock("react-native", async () => ({
  ...(await import("../../test-support/react-native-mock")).reactNativeMock,
  Platform: { OS: "ios" },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@blindfold-chess/icons", () => ({ ChessPieceIcon: () => null }));
vi.mock("./BoardAnnotationLayer", () => ({ BoardAnnotationLayer: () => null }));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  withAlpha: (color: string) => color,
  boardBleed: 0,
  fontSize: {},
  spacing: {},
  touchTarget: { minSize: 44 },
}));
vi.mock("../../layout", () => ({
  useContentWidth: () => 375,
  useBoardSizeLimit: (size: number) => size,
}));
vi.mock("../../lib/game-preferences", () => ({
  useGamePreferences: () => ({
    preferences: { boardTheme: "monotone", showCoordinates: false },
  }),
}));
vi.mock("../../lib/live-region", () => ({ useLiveRegion: () => ({}) }));
vi.mock("../../components", () => ({
  Button: ({
    title,
    onPress,
    disabled,
  }: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <button onClick={onPress} disabled={disabled}>
      {title}
    </button>
  ),
  SegmentedControl: ({
    options,
    onChange,
  }: {
    options: { value: string; label: string }[];
    onChange: (value: string) => void;
  }) =>
    options.map(({ value }) => (
      <button key={value} onClick={() => onChange(value)}>
        {value}
      </button>
    )),
}));
vi.mock("../fen/components", async () => ({
  ...(await import("../fen/components/FenBoard")),
  ...(await import("../fen/components/FenBoardEditor")),
}));

const EMPTY_FEN = "8/8/8/8/8/8/8/8 w - - 0 1";

/** The form's part: holds the position and the marks the editor reports. */
function setUp() {
  const seen = {
    fen: EMPTY_FEN,
    marks: { arrows: [], circles: [] } as BoardAnnotations,
  };
  function Form() {
    const [fen, setFen] = useState(seen.fen);
    const [marks, setMarks] = useState(seen.marks);
    seen.fen = fen;
    seen.marks = marks;
    return (
      <ChunkBoardEditor
        fen={fen}
        onFenChange={setFen}
        annotations={marks}
        onAnnotationsChange={setMarks}
      />
    );
  }
  render(<Form />);
  return seen;
}
/**
 * Presses a control by its label or its text. Not by role: that works out
 * the accessible name of all 64 squares each time, slow enough to time out
 * on a busy machine.
 */
const press = (name: string) =>
  fireEvent.click(screen.queryByLabelText(name) ?? screen.getByText(name));

afterEach(cleanup);

describe("ChunkBoardEditor", () => {
  it("places a piece first, and leaves the marks alone when it does", () => {
    const seen = setUp();
    press("circle");
    press("e4");
    press("pieces");
    press("e4");
    expect(seen.fen).toBe("8/8/8/8/4K3/8/8/8 w - - 0 1");
    expect(seen.marks.circles).toEqual([{ square: "e4", color: "green" }]);
  });

  it("circles a square in the picked colour, and removes it on the same tap again", () => {
    const seen = setUp();
    press("circle");
    press("chunks.form.marks.colors.red");
    press("e4");
    expect(seen.marks.circles).toEqual([{ square: "e4", color: "red" }]);
    press("e4");
    expect(seen.marks.circles).toEqual([]);
    expect(seen.fen).toBe(EMPTY_FEN);
  });

  it("draws an arrow from the first tapped square to the second", () => {
    const seen = setUp();
    press("arrow");
    press("a1");
    expect(seen.marks.arrows).toEqual([]);
    press("a8");
    expect(seen.marks.arrows).toEqual([
      { from: "a1", to: "a8", color: "green" },
    ]);
  });

  it("forgets an arrow's start tapped twice, or left for another tool", () => {
    const seen = setUp();
    press("arrow");
    press("a1");
    press("a1");
    press("b1");
    press("circle");
    press("arrow");
    press("c1");
    press("c8");
    expect(seen.marks.arrows).toEqual([
      { from: "c1", to: "c8", color: "green" },
    ]);
  });

  it("removes every mark and brings them back from the same button", () => {
    const seen = setUp();
    press("circle");
    press("e4");
    press("chunks.form.marks.removeAll");
    expect(seen.marks.circles).toEqual([]);
    press("chunks.form.marks.restore");
    expect(seen.marks.circles).toEqual([{ square: "e4", color: "green" }]);
  });
});
