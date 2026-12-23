import { useTranslation } from "react-i18next";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { Button, FieldHeader, SwitchRow } from "../../components";
import { EXTERNAL_LINK_ICON } from "../../components/external-link-icon";
import { openWebPage } from "../../lib/web-pages";

type Props = {
  /** Why this form asks: what agreeing lets the member do here. */
  description: string;
  agreed: boolean;
  onChange: (agreed: boolean) => void;
  /** The form's spacing between the heading, the link and the switch. */
  style: StyleProp<ViewStyle>;
  /**
   * Put before the two test ids, `read-terms` and `agree-to-terms`, so a
   * screen holding more than one form can tell them apart.
   */
  testIDPrefix?: string;
};

/**
 * Asks a member to agree to the terms of service: a required-field heading,
 * a link that opens the terms on the web, and the switch the form's button
 * waits for. Registration shows it always; the forms that publish something
 * show it only while the member's acceptance is behind the current version.
 * The wording of the heading, the link and the switch is the same everywhere,
 * so a member meets the same question each time.
 */
export function TermsAgreementField({
  description,
  agreed,
  onChange,
  style,
  testIDPrefix = "",
}: Props) {
  const { t, i18n } = useTranslation();
  return (
    <View style={style}>
      <FieldHeader
        label={t("account.setupUsername.termsLabel")}
        requirement={{
          kind: "required",
          text: t("account.setupUsername.required"),
        }}
        description={description}
      />
      <Button
        title={t("account.setupUsername.termsLink")}
        onPress={() => openWebPage("/terms", i18n.language)}
        variant="ghost"
        size="sm"
        icon={EXTERNAL_LINK_ICON}
        style={styles.termsLink}
        testID={`${testIDPrefix}read-terms`}
      />
      <SwitchRow
        label={t("account.setupUsername.termsAgree")}
        value={agreed}
        onChange={onChange}
        testID={`${testIDPrefix}agree-to-terms`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  termsLink: {
    alignSelf: "flex-start",
  },
});
