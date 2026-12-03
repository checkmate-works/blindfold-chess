/** Shared educational diagrams: content, geometry and interaction rules. No platform UI. */
import { boardIndexToSquare } from "../chess-core/fen-pure";

export const diagramKinds = [
  "coordinates",
  "anchors",
  "colors",
  "symmetry",
  "orientation",
  "diagonals",
  "king",
  "knight",
  "rook",
  "bishop",
  "tour",
  "fen",
  "memory",
] as const;
export type DiagramKind = (typeof diagramKinds)[number];
export function diagramKind(value: string): DiagramKind | undefined {
  return diagramKinds.find((kind) => kind === value);
}
export const squares = Array.from({ length: 64 }, (_, i) =>
  boardIndexToSquare(i),
);
const xy = (square: string) => [
  square.charCodeAt(0) - 97,
  Number(square[1]) - 1,
];
export function movementTargets(kind: string, from: string): string[] {
  const [x, y] = xy(from);
  return squares.filter((square) => {
    const [a, b] = xy(square);
    const dx = Math.abs(a - x),
      dy = Math.abs(b - y);
    if (!dx && !dy) return false;
    switch (kind) {
      case "king":
        return Math.max(dx, dy) === 1;
      case "knight":
      case "tour":
        return dx * dy === 2;
      case "rook":
        return dx === 0 || dy === 0;
      case "bishop":
      case "diagonals":
        return dx === dy;
      default:
        return false;
    }
  });
}
export type DiagramState = {
  selected: string;
  path: string[];
  flipped: boolean;
  hidden: boolean;
};
export const initialDiagramState: DiagramState = {
  selected: "d4",
  path: ["d4"],
  flipped: false,
  hidden: false,
};
export function selectSquare(
  kind: DiagramKind,
  state: DiagramState,
  square: string,
): DiagramState {
  if (!squares.includes(square) || state.hidden) return state;
  if (kind === "tour") {
    if (
      state.path.includes(square) ||
      !movementTargets(kind, state.selected).includes(square)
    )
      return state;
    return { ...state, selected: square, path: [...state.path, square] };
  }
  return { ...state, selected: square };
}
export const memoryPieces: Record<string, string> = {
  g1: "K",
  f1: "R",
  f2: "P",
  g2: "P",
  h2: "P",
  g8: "k",
  f8: "r",
  f7: "p",
  g7: "p",
  h7: "p",
};
export const startingPieces: Record<string, string> = Object.fromEntries(
  squares.flatMap((s) => {
    const rank = s[1],
      file = s.charCodeAt(0) - 97;
    const piece =
      rank === "8"
        ? "rnbqkbnr"[file]
        : rank === "7"
          ? "p"
          : rank === "2"
            ? "P"
            : rank === "1"
              ? "RNBQKBNR"[file]
              : undefined;
    return piece ? [[s, piece]] : [];
  }),
);
export const pieceSymbols: Record<string, string> = {
  K: "♔",
  Q: "♕",
  R: "♖",
  B: "♗",
  N: "♘",
  P: "♙",
  k: "♚",
  q: "♛",
  r: "♜",
  b: "♝",
  n: "♞",
  p: "♟",
};
export function diagramView(kind: DiagramKind, state: DiagramState) {
  const [x, y] = xy(state.selected);
  let targets = movementTargets(kind, state.selected);
  if (kind === "coordinates" || kind === "orientation")
    targets = squares.filter(
      (s) => s[0] === state.selected[0] || s[1] === state.selected[1],
    );
  if (kind === "anchors")
    targets = ["a1", "h1", "a8", "h8", "d4", "e4", "d5", "e5"];
  if (kind === "colors")
    targets = squares.filter((s) => {
      const [a, b] = xy(s);
      return (a + b) % 2 === (x + y) % 2;
    });
  if (kind === "symmetry")
    targets = [
      `${"abcdefgh"[7 - x]}${y + 1}`,
      `${"abcdefgh"[x]}${8 - y}`,
      `${"abcdefgh"[7 - x]}${8 - y}`,
    ];
  if (kind === "fen")
    targets = squares.filter((s) => s[1] === state.selected[1]);
  if (kind === "tour") targets = targets.filter((s) => !state.path.includes(s));
  const piece = (
    { king: "K", knight: "N", tour: "N", rook: "R", bishop: "B" } as Record<
      string,
      string
    >
  )[kind];
  const pieces = state.hidden
    ? {}
    : kind === "memory"
      ? memoryPieces
      : kind === "fen"
        ? startingPieces
        : piece
          ? { [state.selected]: piece }
          : {};
  const rankFen =
    state.selected[1] === "8"
      ? "rnbqkbnr"
      : state.selected[1] === "7"
        ? "pppppppp"
        : state.selected[1] === "2"
          ? "PPPPPPPP"
          : state.selected[1] === "1"
            ? "RNBQKBNR"
            : "8";
  return {
    targets: state.hidden ? [] : targets,
    pieces,
    rankFen,
    sum: x + y + 2,
    dark: (x + y) % 2 === 0,
  };
}
const en = {
  title: "Try it on the board",
  reset: "Reset",
  flip: "Flip board",
  hide: "Hide pieces",
  reveal: "Show pieces",
  selected: "Selected",
  targets: "Highlighted squares",
  dark: "dark",
  light: "light",
  rank: "Rank",
  visited: "Visited",
  hidden: "Recall the position, then show the pieces to check.",
  coordinates: "Tap a square to see its file and rank.",
  anchors:
    "The corners and central squares are anchors. Tap a square and locate it relative to them.",
  colors:
    "Tap a square. Squares of the same color are marked. File number + rank: even is dark, odd is light.",
  symmetry:
    "Tap a square. The marks show its file reflection, rank reflection and 180° rotation.",
  orientation:
    "Tap a square, then flip the board. Its coordinate stays the same from either side.",
  diagonals: "Tap a square to trace both diagonals through it.",
  king: "Place the king by tapping a square. Dots show its movement on an empty board; checks and other pieces are not included.",
  knight:
    "Place the knight by tapping a square. Dots show its L-shaped moves on an empty board.",
  rook: "Place the rook by tapping a square. Dots show its movement on an empty board, without blocking pieces.",
  bishop:
    "Place the bishop by tapping a square. Dots show its movement on an empty board, without blocking pieces.",
  tour: "Start at d4. Tap a dotted square to make a knight move. Visit each square only once; reset to try again.",
  fen: "Tap a rank to match it with the piece-placement field of the starting-position FEN. Read from rank 8 to 1; 8 means eight empty squares.",
  memory:
    "A simplified castled formation, not experimental data. Notice the king, rook and pawn shield, hide them, then recall their squares.",
};
const ja: typeof en = {
  title: "盤面で確かめる",
  reset: "リセット",
  flip: "盤面を反転",
  hide: "駒を隠す",
  reveal: "駒を表示",
  selected: "選択",
  targets: "強調したマス",
  dark: "黒マス",
  light: "白マス",
  rank: "ランク",
  visited: "訪問済み",
  hidden: "配置を思い出してから、駒を表示して確かめましょう。",
  coordinates: "マスをタップすると、ファイルとランクを確認できます。",
  anchors:
    "四隅と中央のマスが基準点です。マスをタップして、基準点との位置関係を確かめましょう。",
  colors:
    "マスをタップすると同じ色のマスに印が付きます。ファイルの番号＋ランクが偶数なら黒、奇数なら白です。",
  symmetry:
    "マスをタップすると、左右反転・上下反転・180度回転した位置に印が付きます。",
  orientation:
    "マスを選んでから盤面を反転してみましょう。見る向きが変わっても座標は変わりません。",
  diagonals:
    "マスをタップして、そのマスを通る2方向のダイアゴナルを確かめましょう。",
  king: "タップしたマスにキングを置きます。点は空の盤面での移動範囲です。他の駒や王手は考慮していません。",
  knight: "タップしたマスにナイトを置きます。点は空の盤面でのL字の移動先です。",
  rook: "タップしたマスにルークを置きます。点は他の駒に遮られていない盤面での移動先です。",
  bishop:
    "タップしたマスにビショップを置きます。点は他の駒に遮られていない盤面での移動先です。",
  tour: "d4から開始します。点のあるマスをタップしてナイトを動かしましょう。同じマスは2度訪問できません。リセットでやり直せます。",
  fen: "行をタップして、初期配置のFENの駒配置部分と見比べましょう。8ランクから1ランクへ読み、数字の8は空の8マスを表します。",
  memory:
    "実験データではなく、キャスリング後の配置を単純化した例です。キング・ルーク・ポーンのまとまりを見てから隠し、位置を思い出しましょう。",
};
const es: typeof en = {
  title: "Pruébalo en el tablero",
  reset: "Reiniciar",
  flip: "Girar tablero",
  hide: "Ocultar piezas",
  reveal: "Mostrar piezas",
  selected: "Selección",
  targets: "Casillas resaltadas",
  dark: "oscura",
  light: "clara",
  rank: "Fila",
  visited: "Visitadas",
  hidden: "Recuerda la posición y muestra las piezas para comprobarla.",
  coordinates: "Toca una casilla para ver su columna y fila.",
  anchors:
    "Las esquinas y el centro son referencias. Toca una casilla y compara su posición.",
  colors:
    "Toca una casilla para marcar las del mismo color. Columna + fila: par es oscura, impar es clara.",
  symmetry:
    "Toca una casilla para ver sus reflejos horizontal y vertical y su rotación de 180°.",
  orientation:
    "Selecciona una casilla y gira el tablero. Su coordenada no cambia.",
  diagonals: "Toca una casilla para ver ambas diagonales.",
  king: "Toca para colocar el rey. Los puntos indican movimientos en un tablero vacío, sin considerar jaques.",
  knight:
    "Toca para colocar el caballo y ver sus movimientos en L en un tablero vacío.",
  rook: "Toca para colocar la torre y ver sus movimientos sin piezas que bloqueen.",
  bishop:
    "Toca para colocar el alfil y ver sus movimientos sin piezas que bloqueen.",
  tour: "Empieza en d4. Toca una casilla con punto para mover el caballo. No repitas casillas; reinicia para volver a intentar.",
  fen: "Toca una fila para compararla con el FEN inicial. Se lee de la fila 8 a la 1; 8 significa ocho casillas vacías.",
  memory:
    "Ejemplo simplificado de enroque, no datos experimentales. Observa el rey, la torre y los peones, ocúltalos y recuerda sus casillas.",
};
export function diagramText(locale: string) {
  return locale.startsWith("ja") ? ja : locale.startsWith("es") ? es : en;
}
export function diagramStatus(
  kind: DiagramKind,
  state: DiagramState,
  locale: string,
): string {
  const t = diagramText(locale),
    view = diagramView(kind, state);
  if (state.hidden) return t.hidden;
  if (kind === "colors")
    return `${state.selected}: ${state.selected.charCodeAt(0) - 96} + ${state.selected[1]} = ${view.sum} → ${view.dark ? t.dark : t.light}`;
  if (kind === "fen") return `${t.rank} ${state.selected[1]} → ${view.rankFen}`;
  if (kind === "tour")
    return `${state.selected} · ${t.visited}: ${state.path.length} / 64 · ${t.targets}: ${view.targets.join(", ") || "—"}`;
  if (kind === "memory")
    return Object.entries(memoryPieces)
      .map(([s, p]) => `${pieceSymbols[p]} ${s}`)
      .join(" · ");
  return `${t.selected}: ${state.selected} · ${t.targets}: ${view.targets.join(", ")}`;
}
