import Ionicons from "@react-native-vector-icons/ionicons";
import type { IoniconsIconName } from "@react-native-vector-icons/ionicons";
import {
  Pressable,
  Text,
  StyleSheet,
  ActivityIndicator,
  View,
} from "react-native";
import type { ReactNode, Ref } from "react";
import type {
  LayoutChangeEvent,
  StyleProp,
  ViewInstance,
  ViewStyle,
  TextStyle,
} from "react-native";
import {
  useTheme,
  spacing,
  borderRadius,
  withAlpha,
  controlSize,
  controlLabel,
  touchTarget,
} from "../theme";
import type { AppColors } from "../theme";

/**
 * `destructive` is for an action that cannot be undone (deleting the
 * account): the outline's shape with the label in red, and a soft red fill
 * while pressed, rather than a solid red slab that would outshout the page.
 * An action that only ends or leaves something without destroying data
 * (signing out, ending a knight tour, which shows its result) is not
 * destructive, nor is its confirmation's button.
 */
type ButtonVariant =
  "primary" | "secondary" | "outline" | "ghost" | "destructive";
type ButtonSize = "sm" | "md" | "lg";

type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: TextStyle;
  /**
   * A glyph before the title, drawn in the title's colour: an Ionicons name,
   * or, for a mark Ionicons does not have (a site's logo), a function that
   * draws it in the colour and size it is given.
   */
  icon?: IoniconsIconName | ButtonIconRenderer;
  /**
   * A smaller glyph after the title, in the muted colour. Where `icon` says
   * what the button is about, this says what pressing it does
   * (`EXTERNAL_LINK_ICON`: leaves the app), so the two read as separate
   * marks rather than a pair of icons side by side.
   */
  trailingIcon?: IoniconsIconName;
  testID?: string;
  /**
   * What a screen reader says, when the visible title leans on a logo `icon`
   * to name what it is about ("Analyze" beside the Lichess knight). Defaults
   * to `title`.
   */
  accessibilityLabel?: string;
  /**
   * The button's own outer view, so the button itself can be measured (a
   * help spotlight target) without wrapping it in another view, which would
   * break a row that sizes its buttons with `flex`.
   */
  ref?: Ref<ViewInstance>;
  onLayout?: (event: LayoutChangeEvent) => void;
};

/** Draws a leading glyph that is not an Ionicons name. */
export type ButtonIconRenderer = (paint: {
  color: string;
  size: number;
}) => ReactNode;

const ICON_SIZE: Record<ButtonSize, number> = { sm: 14, md: 16, lg: 18 };
const TRAILING_ICON_SIZE: Record<ButtonSize, number> = {
  sm: 12,
  md: 14,
  lg: 16,
};

/** The fill, border, and label colours of one variant in one state. */
type VariantPaint = {
  fill: string;
  border: string;
  label: string;
};

/** The paint of each variant at rest and while pressed. */
function variantPaint(
  colors: AppColors,
  variant: ButtonVariant,
  pressed: boolean,
): VariantPaint {
  switch (variant) {
    case "primary":
      return {
        fill: pressed ? colors.primaryPressed : colors.primary,
        border: "transparent",
        label: colors.primaryForeground,
      };
    case "outline":
      return {
        fill: pressed ? withAlpha(colors.linkPrimary, 0.08) : colors.control,
        border: colors.controlBorder,
        label: colors.linkPrimary,
      };
    case "secondary":
      return {
        fill: pressed ? colors.controlPressed : colors.control,
        border: colors.controlBorder,
        label: colors.foreground,
      };
    case "destructive":
      return {
        fill: pressed ? colors.destructiveSoft : colors.control,
        border: colors.controlBorder,
        label: colors.destructive,
      };
    case "ghost":
      return {
        fill: pressed ? colors.muted : "transparent",
        border: "transparent",
        label: colors.linkPrimary,
      };
  }
}

/**
 * Shared action button: compact 44pt, regular 48pt, footer 52pt minimum.
 * Every size uses the same label metrics and grows for wrapped/scaled text.
 * Press feedback changes fill only; loading keeps the label and live paint.
 */
export function Button({
  title,
  onPress,
  variant = "primary",
  size = "md",
  disabled = false,
  loading = false,
  fullWidth = false,
  style,
  textStyle,
  icon,
  trailingIcon,
  testID,
  accessibilityLabel,
  ref,
  onLayout,
}: ButtonProps) {
  const { colors } = useTheme();
  const isDisabled = disabled || loading;
  // Greyed out only when the caller disabled it; a loading button keeps its
  // live paint so it does not flash grey while the work runs.
  const showDisabled = disabled && !loading;

  const paintFor = (pressed: boolean): VariantPaint => {
    const live = variantPaint(colors, variant, pressed);
    if (!showDisabled) return live;
    if (variant === "ghost") return { ...live, label: colors.mutedForeground };
    return {
      fill: colors.muted,
      border: colors.muted,
      label: colors.mutedForeground,
    };
  };

  return (
    <Pressable
      ref={ref}
      onLayout={onLayout}
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      testID={testID}
      style={({ pressed }) => {
        const paint = paintFor(pressed);
        return [
          styles.base,
          styles[`size_${size}`],
          { backgroundColor: paint.fill, borderColor: paint.border },
          fullWidth && styles.fullWidth,
          style,
        ];
      }}
    >
      {({ pressed }) => {
        const paint = paintFor(pressed);
        const labelStyle: TextStyle = {
          color: paint.label,
        };
        return (
          <View style={styles.content}>
            {loading ? (
              <ActivityIndicator color={paint.label} size="small" />
            ) : typeof icon === "function" ? (
              icon({ color: paint.label, size: ICON_SIZE[size] })
            ) : (
              icon && (
                <Ionicons
                  name={icon}
                  size={ICON_SIZE[size]}
                  style={labelStyle}
                />
              )
            )}
            <Text
              style={[
                variant === "ghost" ? styles.textGhost : styles.text,
                styles[`text_size_${size}`],
                labelStyle,
                textStyle,
              ]}
            >
              {title}
            </Text>
            {trailingIcon && (
              <Ionicons
                name={trailingIcon}
                size={TRAILING_ICON_SIZE[size]}
                color={colors.mutedForeground}
                accessible={false}
                importantForAccessibility="no"
              />
            )}
          </View>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minWidth: touchTarget.actionSize,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: borderRadius.button,
    borderWidth: 1,
  },
  fullWidth: {
    width: "100%",
  },
  content: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    maxWidth: "100%",
  },

  size_sm: controlSize.sm,
  size_md: controlSize.md,
  size_lg: controlSize.lg,

  // Text
  text: {
    ...controlLabel,
    flexShrink: 1,
    textAlign: "center",
  },
  textGhost: {
    ...controlLabel,
    flexShrink: 1,
    textAlign: "center",
  },

  // Text sizes
  text_size_sm: {
    fontSize: controlLabel.fontSize,
  },
  text_size_md: {
    fontSize: controlLabel.fontSize,
  },
  text_size_lg: {
    fontSize: controlLabel.fontSize,
  },
});
