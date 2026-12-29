import type { GlossaryCategory } from '@blindfold-chess/features/glossary';
import { ChessPieceIcon, type PieceType } from '@blindfold-chess/icons';
import type { IconType } from 'react-icons';
import { LuBookOpen, LuClipboardList, LuLightbulb, LuSwords, LuTarget } from 'react-icons/lu';

/**
 * The endgame and pawn-structure categories take a piece, the rest a Lucide
 * icon drawn at the practice icons' 1.5 stroke so the row reads as one set.
 */
const CATEGORY_ICONS: Record<GlossaryCategory, { piece: PieceType } | { lucide: IconType }> = {
  tactics: { lucide: LuSwords },
  strategy: { lucide: LuTarget },
  endgame: { piece: 'k' },
  opening: { lucide: LuBookOpen },
  structure: { piece: 'p' },
  general: { lucide: LuClipboardList },
  principle: { lucide: LuLightbulb },
};

type Props = {
  category: GlossaryCategory;
  /** Width and height in px. */
  size: number;
  /** Colour for the line icons; the piece artwork keeps its own colours. */
  className?: string;
};

/** A glossary category's icon, for a place that names the category beside it. */
export function GlossaryCategoryIcon({ category, size, className }: Props) {
  const spec = CATEGORY_ICONS[category];
  if ('piece' in spec) {
    return <ChessPieceIcon type={spec.piece} color="w" size={size} aria-hidden="true" />;
  }
  const Icon = spec.lucide;
  return <Icon size={size} strokeWidth={1.5} className={className} aria-hidden="true" />;
}
