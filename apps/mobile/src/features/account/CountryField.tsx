import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { isSupportedLocale } from "@blindfold-chess/features/locale";
import { countryCodeToFlag, type CountryCode } from "@blindfold-chess/types";

import {
  BottomSheet,
  FieldHeader,
  ListRow,
  ListSection,
  fieldControlStyle,
} from "../../components";
import type {
  TextFieldNote,
  TextFieldRequirement,
} from "../../components/TextField";
import { useTheme, borderRadius, fontSize, spacing } from "../../theme";
import { COUNTRY_NAMES } from "./generated/country-names";
import { filterCountries } from "./country-search";

type Props = {
  label: string;
  requirement?: TextFieldRequirement;
  description?: string;
  note?: TextFieldNote;
  /** The chosen code, or null for none. */
  value: CountryCode | null;
  onChange: (value: CountryCode | null) => void;
  /** Shown in red under the field, which takes a red border. */
  error?: string;
  disabled?: boolean;
  testID?: string;
};

/**
 * A form field for a country, the app's counterpart of the web's
 * `CountrySelect`: the field shows the chosen flag and name, and a tap opens
 * a tall sheet with a search box over the list, as a list of some 250
 * countries is too long to scroll through. The first row, "None", clears
 * the choice, since the field is optional wherever it is asked.
 *
 * Names come from `generated/country-names.ts` in the app's language (see
 * `scripts/bundle-country-names.ts` for why they are bundled). The rows are
 * built only while the sheet is open.
 */
export function CountryField({
  label,
  requirement,
  description,
  note,
  value,
  onChange,
  error,
  disabled = false,
  testID,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const locale = isSupportedLocale(i18n.language) ? i18n.language : "en";
  const countries = COUNTRY_NAMES[locale];
  const selectedName = value
    ? countries.find(([code]) => code === value)?.[1]
    : undefined;
  const shown = useMemo(
    () => (open ? filterCountries(countries, query) : []),
    [open, countries, query],
  );

  const close = () => {
    setOpen(false);
    setQuery("");
  };
  const choose = (code: CountryCode | null) => {
    onChange(code);
    close();
  };

  return (
    <View style={styles.field}>
      <FieldHeader
        label={label}
        requirement={requirement}
        description={description}
        note={note}
      />
      <Pressable
        onPress={() => setOpen(true)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={
          requirement ? `${label}, ${requirement.text}` : label
        }
        accessibilityValue={{
          text: selectedName ?? t("account.country.placeholder"),
        }}
        accessibilityHint={
          [description, note?.text].filter(Boolean).join(" ") || undefined
        }
        testID={testID}
        style={({ pressed }) => [
          fieldControlStyle,
          styles.control,
          {
            backgroundColor: pressed ? colors.muted : colors.card,
            borderColor: error ? colors.destructive : colors.border,
          },
        ]}
      >
        <Text
          style={[
            styles.value,
            {
              color: selectedName ? colors.foreground : colors.mutedForeground,
            },
          ]}
        >
          {value && selectedName
            ? `${countryCodeToFlag(value)}  ${selectedName}`
            : t("account.country.placeholder")}
        </Text>
        <Ionicons
          name="chevron-down"
          size={18}
          color={colors.mutedForeground}
        />
      </Pressable>
      {error ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.error, { color: colors.destructive }]}
        >
          {error}
        </Text>
      ) : null}
      <BottomSheet visible={open} onClose={close} title={label} size="tall">
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t("account.country.search")}
          placeholderTextColor={colors.mutedForeground}
          accessibilityLabel={t("account.country.search")}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          returnKeyType="search"
          underlineColorAndroid="transparent"
          testID={testID ? `${testID}-search` : undefined}
          style={[
            fieldControlStyle,
            styles.search,
            {
              color: colors.foreground,
              backgroundColor: colors.background,
              borderColor: colors.border,
            },
          ]}
        />
        {query.trim() === "" ? (
          <ListSection style={styles.section}>
            <ListRow
              title={t("account.country.none")}
              accessory={value === null ? "check" : "none"}
              onPress={() => choose(null)}
              testID={testID ? `${testID}-none` : undefined}
            />
          </ListSection>
        ) : null}
        {shown.length > 0 ? (
          <ListSection style={styles.section}>
            {shown.map(([code, name]) => (
              <ListRow
                key={code}
                title={name}
                leading={
                  <Text style={styles.flag} accessible={false}>
                    {countryCodeToFlag(code)}
                  </Text>
                }
                accessory={code === value ? "check" : "none"}
                onPress={() => choose(code)}
                testID={testID ? `${testID}-${code}` : undefined}
              />
            ))}
          </ListSection>
        ) : (
          <Text style={[styles.empty, { color: colors.mutedForeground }]}>
            {t("account.country.noResults")}
          </Text>
        )}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: spacing.xs + 2,
  },
  control: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  value: {
    flex: 1,
    fontSize: 16,
  },
  search: {
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
  },
  section: {
    marginBottom: spacing.md,
  },
  flag: {
    fontSize: 20,
  },
  error: {
    fontSize: 13,
    lineHeight: 18,
  },
  empty: {
    fontSize: fontSize.sm,
    textAlign: "center",
    paddingVertical: spacing.lg,
  },
});
