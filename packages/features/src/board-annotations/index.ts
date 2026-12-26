// Pure barrel — the arrows and circles drawn over a board, and how drawing one
// again removes or recolours it, and their shapes, shared by web and mobile. No React, no DOM.
export type { AnnotationColor, Arrow, BoardAnnotations, Circle } from "./types";
export { ANNOTATION_COLORS } from "./types";
export { toggleArrow, toggleCircle } from "./toggle";
export { ANNOTATION_STYLE, arrowOutline } from "./geometry";
