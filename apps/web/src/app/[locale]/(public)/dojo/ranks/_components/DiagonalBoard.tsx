import { HighlightedBoard, type Overlay } from './_shared/HighlightedBoard';
import { DIAGONAL_SQUARES } from './_shared/diagonal-squares';

const OVERLAYS: Overlay[] = [
  {
    kind: 'rect',
    squares: DIAGONAL_SQUARES,
    fill: 'currentColor',
    opacity: 0.4,
    currentColorClass: 'text-emerald-500',
  },
];

export function DiagonalBoard({ className }: { className?: string }) {
  return <HighlightedBoard overlays={OVERLAYS} className={className} />;
}
