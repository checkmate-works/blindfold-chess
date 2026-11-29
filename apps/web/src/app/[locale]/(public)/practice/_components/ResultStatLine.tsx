type Props = {
  children: React.ReactNode;
  className?: string;
};

/**
 * A "label: value" readout under a practice result's progress bar — the
 * average time on the challenge screens, the accuracy on the piece-recreation
 * screens (position memory, FEN).
 *
 * Every result screen with a bar uses the same hierarchy: a section title, a
 * small label over the bar, the bar with its legend, then these lines. The
 * accuracy used to be a large heading above the bar on the recreation screens
 * only, which made those screens look unlike the challenge ones for what is
 * the same kind of figure; it is a line here so all of them read alike.
 */
export function ResultStatLine({ children, className = '' }: Props) {
  return <p className={`text-sm text-center text-muted-foreground ${className}`}>{children}</p>;
}
