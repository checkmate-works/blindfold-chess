/**
 * Move Input (指し手入力): how the player enters a move, on every screen
 * that asks for one: the dock (`MoveInputDock`) with its keypad, field and
 * voice panel, and the hook that wires it to the screen (`useMoveInput`).
 *
 * @description
 * The one place a change to entering moves is made, so that it reaches
 * every screen at once. A screen imports from here only: `useMoveInput`,
 * spread onto `MoveInputDock`.
 *
 * The keypad's keys (`MoveKeyRows`, `Key` in `ai-game/components/ButtonInput`)
 * and the keyboard help (`ai-game/keyboard-help/`) stay where they were:
 * the help's pictures and its practice draw them too, apart from the dock,
 * and moving them would only add to the move.
 *
 * @module
 */
export { MoveInputDock } from "./MoveInputDock";
export { useMoveInput, type MoveInputSource } from "./useMoveInput";
