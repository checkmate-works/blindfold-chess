import { ChallengeCountdownNumber } from '@/app/[locale]/(public)/practice/(challenge)/_components/session/ChallengeCountdownNumber';

type Props = {
  currentSquare: string;
  lastAnswer: { correct: boolean; square: string } | null;
  className?: string;
  /**
   * The challenge's pre-run countdown. While set, the count stands where the
   * square will appear, at the square's size, and the square is not rendered.
   */
  countdown?: number | null;
};

export function SquareColorQuestionDisplay({
  currentSquare,
  lastAnswer,
  className = 'mb-8',
  countdown = null,
}: Props) {
  return (
    <div className={className}>
      {countdown !== null ? (
        <div className="mb-4">
          <ChallengeCountdownNumber countdown={countdown} />
        </div>
      ) : (
        <div
          className={`text-6xl font-bold mb-4 transition-colors duration-200 select-none ${
            lastAnswer
              ? lastAnswer.correct
                ? 'text-success'
                : 'text-destructive'
              : 'text-foreground'
          }`}
        >
          {currentSquare}
        </div>
      )}
    </div>
  );
}
