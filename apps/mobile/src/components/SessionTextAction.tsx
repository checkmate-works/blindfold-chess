import { Button } from "./Button";

type SessionTextActionProps = {
  title: string;
  onPress: () => void;
  testID?: string;
};

/**
 * A compact text action under a practice session's score: training's Skip
 * and End training, and the challenge's Quit.
 *
 * All three share one look so that the two modes read the same, as they do
 * on the web (`TrainingFooter` and `ChallengeQuitControl` both use the muted
 * link treatment). They are secondary on purpose: the question is the
 * screen's subject, and the header's × is already the standard way out of
 * the full-screen session modal. A bordered full-width button there pulled
 * the eye off the board toward the exit. Where leaving loses something, the
 * confirmation alert carries the destructive styling, not this control.
 *
 * The ghost `sm` button still meets the platform's minimum touch target
 * (44pt on iOS, 48dp on Android), so going compact costs no tap area.
 */
export function SessionTextAction({
  title,
  onPress,
  testID,
}: SessionTextActionProps) {
  return (
    <Button
      title={title}
      onPress={onPress}
      variant="ghost"
      size="sm"
      testID={testID}
      style={{ alignSelf: "center" }}
    />
  );
}
