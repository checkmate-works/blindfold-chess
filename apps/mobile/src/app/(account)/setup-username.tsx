import { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { TextInputInstance } from "react-native";
import { useRouter } from "expo-router";
import * as Crypto from "expo-crypto";
import { useTranslation } from "react-i18next";
import {
  DISPLAY_NAME_MAX_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  generateUsername,
} from "@blindfold-chess/features/username";

import { Button, TextField } from "../../components";
import { submitUsername } from "../../auth/account";
import { refreshAccount } from "../../auth/use-auth";
import { useTheme, fontSize, spacing } from "../../theme";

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
};

type FormError = { field: "username" | "displayName"; message: string };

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
 * As on the web, a button under the username fills in a random `player_…`
 * name to start from (`expo-crypto` supplies the bytes: React Native has no
 * Web Crypto). A rejection is shown under the field it is about.
 */
export default function SetupUsernameScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const displayNameRef = useRef<TextInputInstance>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const usernameError = error?.field === "username" ? error.message : null;
  const displayNameError =
    error?.field === "displayName" ? error.message : null;

  const handleGenerate = () => {
    setUsername(generateUsername(Crypto.getRandomBytes));
    setError(null);
  };

  const handleSubmit = async () => {
    if (busy || username.trim().length < USERNAME_MIN_LENGTH) return;
    setBusy(true);
    setError(null);
    const code = await submitUsername(username.trim(), displayName.trim());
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
    // account.setupUsername.validation.{tooShort,tooLong,invalidFormat,reserved,taken,alreadySet,usernameInappropriate,displayNameInappropriate,displayNameImpersonation,error}
    setError({
      field: code.startsWith("display_name_") ? "displayName" : "username",
      message: t(
        `account.setupUsername.validation.${ERROR_KEYS[code] ?? "error"}`,
      ),
    });
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
    >
      <View style={styles.group}>
        <TextField
          label={t("account.setupUsername.usernameLabel")}
          description={t("account.setupUsername.usernameDescription")}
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
        <Text style={[styles.note, { color: colors.destructive }]}>
          {t("account.setupUsername.cannotChange")}
        </Text>
      </View>
      <TextField
        ref={displayNameRef}
        label={t("account.setupUsername.displayNameLabel")}
        description={t("account.setupUsername.displayNameDescription")}
        value={displayName}
        onChangeText={(text) => {
          setDisplayName(text);
          if (displayNameError !== null) setError(null);
        }}
        placeholder={t("account.setupUsername.displayNamePlaceholder")}
        maxLength={DISPLAY_NAME_MAX_LENGTH}
        autoCorrect={false}
        hint={
          displayNameError ?? t("account.setupUsername.displayNameCanChange")
        }
        error={displayNameError !== null}
        returnKeyType="done"
        onSubmitEditing={handleSubmit}
        testID="display-name-input"
      />
      <Button
        title={t("account.setupUsername.submit")}
        onPress={handleSubmit}
        loading={busy}
        disabled={username.trim().length < USERNAME_MIN_LENGTH}
        size="lg"
        fullWidth
      />
    </ScrollView>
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
  generate: {
    alignSelf: "flex-end",
  },
  note: {
    fontSize: fontSize.sm,
  },
});
