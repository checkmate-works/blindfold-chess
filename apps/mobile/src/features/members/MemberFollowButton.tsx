import { useTranslation } from "react-i18next";

import { Button } from "../../components";

export type MemberFollowButtonProps = {
  /** The name the member is shown by, for the screen reader's label. */
  name: string;
  following: boolean;
  onPress: () => void;
};

/**
 * Follow / Following on another member's profile.
 *
 * @description
 * It takes the full width under the name in the profile's name card, not a
 * place beside the name: the "⋯" is already there, and with the longer
 * Spanish and Portuguese labels, or a larger system text size, a second
 * control on that line would squeeze the name.
 *
 * Not followed, it is the page's one main action and drawn as such
 * (`primary`). Followed, nothing is left to urge, so it steps back to an
 * outline, with a checkmark that tells the state without relying on the
 * colour. The visible label names the state; the screen reader's says what a
 * press does, with the member's name.
 *
 * Unfollowing asks nothing first, and neither way posts a snackbar: another
 * press takes it back, and the button itself shows what happened.
 *
 * It is never disabled nor loading: a press shows its outcome at once (see
 * `useMemberFollow`, which ignores a press while a request is on its way).
 */
export function MemberFollowButton({
  name,
  following,
  onPress,
}: MemberFollowButtonProps) {
  const { t } = useTranslation();
  return following ? (
    <Button
      fullWidth
      size="md"
      variant="outline"
      icon="checkmark"
      title={t("memberProfile.following")}
      accessibilityLabel={t("memberProfile.unfollowLabel", { name })}
      onPress={onPress}
      testID="member-profile-follow"
    />
  ) : (
    <Button
      fullWidth
      size="md"
      variant="primary"
      title={t("memberProfile.follow")}
      accessibilityLabel={t("memberProfile.followLabel", { name })}
      onPress={onPress}
      testID="member-profile-follow"
    />
  );
}
