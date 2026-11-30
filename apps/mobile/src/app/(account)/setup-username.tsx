import { useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import * as Crypto from "expo-crypto";
import { useTranslation } from "react-i18next";
import {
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
};

/**
 * Choosing the username (the web's `/mypage/setup-username`), once. It is
 * the account's public ID on the web — the leaderboard shows it — so the
 * screen repeats the web's warning that it cannot be changed. As on the
 * web, a button under the field fills in a random `player_…` name to start
 * from (`expo-crypto` supplies the bytes: React Native has no Web Crypto).
 */
export default function SetupUsernameScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = () => {
    setUsername(generateUsername(Crypto.getRandomBytes));
    setError(null);
  };

  const handleSubmit = async () => {
    if (busy || username.trim().length < USERNAME_MIN_LENGTH) return;
    setBusy(true);
    setError(null);
    const code = await submitUsername(username.trim());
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
    // account.setupUsername.validation.{tooShort,tooLong,invalidFormat,reserved,taken,alreadySet,usernameInappropriate,error}
    setError(
      t(`account.setupUsername.validation.${ERROR_KEYS[code] ?? "error"}`),
    );
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
    >
      <Text style={[styles.body, { color: colors.foreground }]}>
        {t("account.setupUsername.description")}
      </Text>
      <TextField
        label={t("account.setupUsername.usernameLabel")}
        value={username}
        onChangeText={(text) => setUsername(text.toLowerCase())}
        placeholder={t("account.setupUsername.usernamePlaceholder")}
        autoCapitalize="none"
        autoCorrect={false}
        hint={error ?? t("account.setupUsername.usernameHint")}
        error={error !== null}
        returnKeyType="done"
        onSubmitEditing={handleSubmit}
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
      <Text style={[styles.note, { color: colors.mutedForeground }]}>
        {t("account.setupUsername.cannotChange")}
      </Text>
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
    gap: spacing.md,
  },
  body: {
    fontSize: fontSize.md,
    lineHeight: 24,
  },
  generate: {
    alignSelf: "flex-end",
  },
  note: {
    fontSize: fontSize.sm,
  },
});
