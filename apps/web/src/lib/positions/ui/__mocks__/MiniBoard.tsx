/**
 * `MiniBoard` as a placeholder that carries the position it was given.
 *
 * Opt in with a bare `vi.mock('@/lib/positions/ui/MiniBoard')`.
 */
export function MiniBoard({ fen }: { fen: string }) {
  return <div data-testid="mini-board" data-fen={fen} />;
}
