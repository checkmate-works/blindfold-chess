import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import type { TextInputInstance } from "react-native";
import { useRouter } from "expo-router";
import * as Crypto from "expo-crypto";
import { useTranslation } from "react-i18next";
import type { CountryCode } from "@blindfold-chess/types";
import {
  DISPLAY_NAME_MAX_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  generateUsername,
} from "@blindfold-chess/features/username";

import {
  Button,
  FieldHeader,
  FormError,
  Screen,
  SegmentedControl,
  SwitchRow,
  TextField,
} from "../../components";
import { EXTERNAL_LINK_ICON } from "../../components/external-link-icon";
import { submitUsername, type ProfileVisibility } from "../../auth/account";
import { refreshAccount } from "../../auth/use-auth";
import { CountryField } from "../../features/account/CountryField";
import { readTermsAcceptance } from "../../features/account/terms-acceptance";
import { openWebPage } from "../../lib/web-pages";
import { spacing } from "../../theme";

/** The server's error codes → `account.setupUsername.validation.*`. */
const ERROR_KEYS: Record<string, string> = {
  too_short: "tooShort",
  too_long: "tooLong",
  invalid_format: "invalidFormat",
  reserved: "reserved",
  username_taken: "taken",
  username_already_set: "alreadySet",
  username_inappropriate: "usernameInappropriate",
  display_name_inappropriate: "displayNameInappropriate",
  display_name_impersonation: "displayNameImpersonation",
  invalid_country: "invalidCountry",
};

type SetupError = {
  /** `null`: no one field owns it (a failed request), the form's. */
  field: "username" | "displayName" | "country" | null;
  message: string;
};

/** The field a server error code is about. */
function fieldOf(code: string): SetupError["field"] {
  if (!(code in ERROR_KEYS)) return null;
  if (code.startsWith("display_name_")) return "displayName";
  if (code === "invalid_country") return "country";
  return "username";
}

/**
 * Choosing the username and the display name (the web's
 * `/mypage/setup-username`), once. The username is the account's permanent
 * ID on the web, so the screen repeats the web's warning that it cannot be
 * changed; the display name is the name the web's leaderboards and profile
 * show, optional here (left empty, the server uses the username) and
 * editable later. The two are asked together, each with a line saying what
 * it is for, because either one alone leaves the player guessing which
 * name this is. Nothing is written above the fields: a caption there named
 * the choice in a third way.
 *
 * Each label carries "Required" or "Optional", since only the username
 * must be filled. Whether a name can be changed later is a note under each
 * field's description, behind an icon, in the same place for both: the
 * username's in red with a lock, the display name's in grey with a pencil.
 * The username's warning used to stand alone under the generate button at
 * nearly the label's size and the display name's sat in the hint under the
 * field, so the two read as unrelated and the warning as a stray heading.
 *
 * The country (国籍) is asked here too, optional, with the display name's
 * pencil note. The web asks for it on the onboarding step that follows its
 * username setup; the app has no such step, and this is the one form a
 * new member fills in.
 *
 * Last comes the profile visibility (`public` | `private`), which the web
 * does not ask. A member who signs up in the app may never have heard of
 * the web, yet the username and display name chosen above are shown there,
 * on the profile page and the leaderboards, to anyone. So the field says the
 * account is the website's too, what each choice shows, and that it can be
 * changed on mypage; it is sent with the names, so a private profile is
 * private from its first moment. It starts on public: having said what that
 * means, the form makes it a choice the player sees rather than one made
 * for them, and a website whose leaderboards are mostly "Anonymous" would
 * lose what makes them worth reading. It has no Required or Optional pill:
 * both answers are complete, and one is always chosen.
 *
 * Last of all, the terms of service: a link that opens them on the web and
 * a switch to agree, which the Register button waits for, as the web's
 * form waits for its checkbox. Google Play asks a member to accept the
 * terms before they can create content others see, and the terms say that
 * objectionable content is not tolerated, so the agreement is asked here,
 * once, where every account begins. The version agreed to is the one read
 * from the server when the screen opens (`readTermsAcceptance`) and goes
 * with the names, so the server records an explicit acceptance of exactly
 * that version. If it could not be read, the form still registers: the
 * server records the acceptance as deemed, as for app builds that predate
 * this switch.
 *
 * As on the web, a button under the username fills in a random `player_…`
 * name to start from (`expo-crypto` supplies the bytes: React Native has no
 * Web Crypto). A rejection is shown under the field it is about; a failure
 * no field owns (the request failed) is the form's `FormError` above the
 * button.
 */
export default function SetupUsernameScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const displayNameRef = useRef<TextInputInstance>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [country, setCountry] = useState<CountryCode | null>(null);
  const [visibility, setVisibility] = useState<ProfileVisibility>("public");
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [termsVersion, setTermsVersion] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SetupError | null>(null);
  const usernameError = error?.field === "username" ? error.message : null;
  const displayNameError =
    error?.field === "displayName" ? error.message : null;
  const countryError = error?.field === "country" ? error.message : null;
  const formError = error?.field === null ? error.message : null;

  useEffect(() => {
    let cancelled = false;
    void readTermsAcceptance().then((terms) => {
      if (!cancelled && !("error" in terms))
        setTermsVersion(terms.currentVersion);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const canSubmit =
    agreedToTerms && username.trim().length >= USERNAME_MIN_LENGTH;

  const handleGenerate = () => {
    setUsername(generateUsername(Crypto.getRandomBytes));
    setError(null);
  };

  const handleSubmit = async () => {
    if (busy || !canSubmit) return;
    setBusy(true);
    setError(null);
    const code = await submitUsername(
      username.trim(),
      displayName.trim(),
      country,
      visibility,
      termsVersion,
    );
    if (code === null) {
      await refreshAccount();
      setBusy(false);
      // On to the screen that says so, in this screen's place: the modal
      // then holds that screen alone, with no way back into a form whose
      // name is already taken by its own account.
      router.replace("/registered");
      return;
    }
    setBusy(false);
    // account.setupUsername.validation.{tooShort,tooLong,invalidFormat,reserved,taken,alreadySet,usernameInappropriate,displayNameInappropriate,displayNameImpersonation,invalidCountry,error}
    setError({
      field: fieldOf(code),
      message: t(
        `account.setupUsername.validation.${ERROR_KEYS[code] ?? "error"}`,
      ),
    });
  };

  return (
    <Screen edges={[]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
      >
        <View style={styles.group}>
          <TextField
            label={t("account.setupUsername.usernameLabel")}
            requirement={{
              kind: "required",
              text: t("account.setupUsername.required"),
            }}
            description={t("account.setupUsername.usernameDescription")}
            note={{
              text: t("account.setupUsername.cannotChange"),
              icon: "lock-closed",
              tone: "warning",
            }}
            value={username}
            onChangeText={(text) => {
              setUsername(text.toLowerCase());
              if (usernameError !== null) setError(null);
            }}
            placeholder={t("account.setupUsername.usernamePlaceholder")}
            maxLength={USERNAME_MAX_LENGTH}
            autoCapitalize="none"
            autoCorrect={false}
            hint={usernameError ?? t("account.setupUsername.usernameHint")}
            error={usernameError !== null}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => displayNameRef.current?.focus()}
            testID="username-input"
          />
          <Button
            title={t("account.setupUsername.generateUsername")}
            onPress={handleGenerate}
            variant="ghost"
            size="sm"
            icon="shuffle"
            disabled={busy}
            style={styles.generate}
            testID="generate-username"
          />
        </View>
        <TextField
          ref={displayNameRef}
          label={t("account.setupUsername.displayNameLabel")}
          requirement={{
            kind: "optional",
            text: t("account.setupUsername.optional"),
          }}
          description={t("account.setupUsername.displayNameDescription")}
          note={{
            text: t("account.setupUsername.displayNameCanChange"),
            icon: "create-outline",
          }}
          value={displayName}
          onChangeText={(text) => {
            setDisplayName(text);
            if (displayNameError !== null) setError(null);
          }}
          placeholder={t("account.setupUsername.displayNamePlaceholder")}
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          autoCorrect={false}
          hint={displayNameError ?? undefined}
          error={displayNameError !== null}
          returnKeyType="done"
          onSubmitEditing={handleSubmit}
          testID="display-name-input"
        />
        <CountryField
          label={t("account.setupUsername.countryLabel")}
          requirement={{
            kind: "optional",
            text: t("account.setupUsername.optional"),
          }}
          description={t("account.setupUsername.countryDescription")}
          note={{
            text: t("account.setupUsername.countryCanChange"),
            icon: "create-outline",
          }}
          value={country}
          onChange={(code) => {
            setCountry(code);
            if (countryError !== null) setError(null);
          }}
          error={countryError ?? undefined}
          disabled={busy}
          testID="country-field"
        />
        <View style={styles.field}>
          <FieldHeader
            label={t("account.setupUsername.visibilityLabel")}
            description={t("account.setupUsername.visibilityDescription")}
            note={{
              text: t("account.setupUsername.visibilityCanChange"),
              icon: "create-outline",
            }}
          />
          <SegmentedControl
            options={[
              { value: "public", label: t("mypage.profileVisibility.public") },
              {
                value: "private",
                label: t("mypage.profileVisibility.private"),
              },
            ]}
            value={visibility}
            onChange={setVisibility}
            testIDPrefix="profile-visibility-"
          />
        </View>
        <View style={styles.field}>
          <FieldHeader
            label={t("account.setupUsername.termsLabel")}
            requirement={{
              kind: "required",
              text: t("account.setupUsername.required"),
            }}
            description={t("account.setupUsername.termsDescription")}
          />
          <Button
            title={t("account.setupUsername.termsLink")}
            onPress={() => openWebPage("/terms", i18n.language)}
            variant="ghost"
            size="sm"
            icon={EXTERNAL_LINK_ICON}
            style={styles.termsLink}
            testID="read-terms"
          />
          <SwitchRow
            label={t("account.setupUsername.termsAgree")}
            value={agreedToTerms}
            onChange={setAgreedToTerms}
            testID="agree-to-terms"
          />
        </View>
        {formError !== null && <FormError message={formError} />}
        <Button
          title={t("account.setupUsername.submit")}
          onPress={handleSubmit}
          loading={busy}
          disabled={!canSubmit}
          size="lg"
          fullWidth
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  group: {
    gap: spacing.sm,
  },
  /** `CountryField`'s gap between its header and its control. */
  field: {
    gap: spacing.xs + 2,
  },
  generate: {
    alignSelf: "flex-end",
  },
  termsLink: {
    alignSelf: "flex-start",
  },
});
