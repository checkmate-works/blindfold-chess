import type { ReactNode } from "react";

/**
 * A DOM stand-in for the React Native parts the coordinate-quiz board and
 * its switch use, for tests that look at what is drawn where and what a
 * press does: a touchable is a `<button>` named by its accessibility label,
 * and a `pointerEvents="none"` view says so in `data-pointer-events`.
 */
type ViewProps = {
  children?: ReactNode;
  testID?: string;
  pointerEvents?: string;
};

type TouchableProps = {
  children?: ReactNode;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  accessibilityState?: { checked?: boolean };
  disabled?: boolean;
  onPress?: () => void;
};

function Touchable({
  children,
  testID,
  accessibilityLabel,
  accessibilityRole,
  accessibilityState,
  disabled,
  onPress,
}: TouchableProps) {
  return (
    <button
      data-testid={testID}
      aria-label={accessibilityLabel}
      role={accessibilityRole}
      aria-checked={accessibilityState?.checked}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  );
}

export const reactNativeMock = {
  View: ({ children, testID, pointerEvents }: ViewProps) => (
    <div data-testid={testID} data-pointer-events={pointerEvents}>
      {children}
    </div>
  ),
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  TouchableOpacity: Touchable,
  Pressable: Touchable,
  Switch: ({
    value,
    trackColor,
  }: {
    value: boolean;
    trackColor?: { true?: string; false?: string };
  }) => (
    <span
      data-testid="platform-switch"
      data-value={String(value)}
      data-track-on={trackColor?.true}
      data-track-off={trackColor?.false}
    />
  ),
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
};
