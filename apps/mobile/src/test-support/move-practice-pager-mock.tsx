import type { ReactNode } from "react";

/**
 * A stand-in for `MovePracticePager`, for the tests of the practices it
 * pages: the card shown and two buttons that move by one. The cards' turning,
 * the done marks and the buttons' look are the pager's own, tested beside it.
 * `solved` is written out so a test can read it.
 *
 *     vi.mock("../help/MovePracticePager", () =>
 *       import("../../test-support/move-practice-pager-mock"),
 *     );
 */
export function MovePracticePager({
  current,
  onChange,
  renderCard,
  solved,
}: {
  current: number;
  onChange: (index: number) => void;
  renderCard: (
    index: number,
    card: { shown: boolean; titleRef: () => void },
  ) => ReactNode;
  solved: ReadonlySet<number>;
}) {
  return (
    <>
      <div data-testid="card">
        {renderCard(current, { shown: true, titleRef: () => {} })}
      </div>
      <span data-testid="solved">{[...solved].join(",")}</span>
      <button onClick={() => onChange(current - 1)}>previous</button>
      <button onClick={() => onChange(current + 1)}>next</button>
    </>
  );
}
