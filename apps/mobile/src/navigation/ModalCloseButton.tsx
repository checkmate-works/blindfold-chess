import { useNavigation } from "expo-router";

import { CloseIconButton } from "./CloseIconButton";

/**
 * The × at the left of the first screen of a card-style modal (the account
 * modal), which closes the whole modal. Screens pushed inside the modal show
 * the OS back chevron instead.
 *
 * An ink glyph like the session's × (`SessionCloseButton`) and the header's
 * other icons, rather than a blue "Close" text, so every way out of a modal
 * looks the same. The hit area is the platform's minimum.
 */
export function ModalCloseButton() {
  const navigation = useNavigation();
  return (
    <CloseIconButton
      onPress={() => navigation.getParent()?.goBack()}
      testID="header-close"
    />
  );
}
