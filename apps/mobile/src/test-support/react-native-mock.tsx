import type { ReactNode } from "react";

/**
 * A DOM stand-in for the React Native parts a component test draws, for
 * tests that look at what is drawn where and what a press does: a touchable
 * is a `<button>` named by its accessibility label, a view or touchable
 * hidden from the screen reader is `aria-hidden`, an image is an `<img>` of
 * its `uri`, and a `pointerEvents="none"` view says so in
 * `data-pointer-events`.
 *
 * Use it as the whole module, or spread it and add what one test needs:
 *
 *     vi.mock("react-native", async () => ({
 *       ...(await import("../../test-support/react-native-mock")).reactNativeMock,
 *       Platform: { OS: "ios" },
 *     }));
 *
 * A stand-in that has to behave (a `Modal` that mounts on `visible`, an
 * `Animated` value) stays in the test that needs it.
 */
type ViewProps = {
  children?: ReactNode;
  testID?: string;
  pointerEvents?: string;
  accessibilityLabel?: string;
  accessibilityElementsHidden?: boolean;
};

type TouchableProps = {
  children?: ReactNode;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  accessibilityState?: { checked?: boolean };
  accessibilityElementsHidden?: boolean;
  disabled?: boolean;
  onPress?: () => void;
};

function Touchable({
  children,
  testID,
  accessibilityLabel,
  accessibilityRole,
  accessibilityState,
  accessibilityElementsHidden,
  disabled,
  onPress,
}: TouchableProps) {
  return (
    <button
      data-testid={testID}
      aria-label={accessibilityLabel}
      role={accessibilityRole}
      aria-checked={accessibilityState?.checked}
      aria-hidden={accessibilityElementsHidden || undefined}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  );
}

export const reactNativeMock = {
  View: ({
    children,
    testID,
    pointerEvents,
    accessibilityLabel,
    accessibilityElementsHidden,
  }: ViewProps) => (
    <div
      data-testid={testID}
      data-pointer-events={pointerEvents}
      aria-label={accessibilityLabel}
      aria-hidden={accessibilityElementsHidden || undefined}
    >
      {children}
    </div>
  ),
  Text: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <span data-testid={testID}>{children}</span>
  ),
  Image: ({
    source,
    testID,
    onError,
  }: {
    source: { uri: string };
    testID?: string;
    onError?: () => void;
  }) => <img data-testid={testID} src={source.uri} alt="" onError={onError} />,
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
  StyleSheet: {
    create: (styles: unknown) => styles,
    absoluteFill: {},
    hairlineWidth: 1,
  },
};
