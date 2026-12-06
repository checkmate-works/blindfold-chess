import type { StyleProp, ViewStyle } from "react-native";
import Svg, { Circle, G, Path } from "react-native-svg";

import { createIconRenderer } from "../_shared/create-icon-renderer";
import type {
  ChessPieceIconProps,
  PracticeIconProps,
  RatingFaceIconProps,
  SpinnerIconProps,
  StreakIconProps,
  StrokeIconProps,
} from "../types";

const factory = createIconRenderer({
  Svg,
  Circle,
  Path,
  G,
});

type NativeSpinnerIconProps = SpinnerIconProps & {
  style?: StyleProp<ViewStyle>;
};

type NativeChessPieceIconProps = ChessPieceIconProps & {
  style?: StyleProp<ViewStyle>;
};

type NativeStrokeIconProps = StrokeIconProps & {
  style?: StyleProp<ViewStyle>;
};

type NativeStreakIconProps = StreakIconProps & {
  style?: StyleProp<ViewStyle>;
};

type NativeRatingFaceIconProps = RatingFaceIconProps & {
  style?: StyleProp<ViewStyle>;
};

export const SpinnerIcon = factory.SpinnerIcon as (
  props: NativeSpinnerIconProps,
) => ReturnType<typeof factory.SpinnerIcon>;
export const ChessPieceIcon = factory.ChessPieceIcon as (
  props: NativeChessPieceIconProps,
) => ReturnType<typeof factory.ChessPieceIcon>;
export const RatingFaceIcon = factory.RatingFaceIcon as (
  props: NativeRatingFaceIconProps,
) => ReturnType<typeof factory.RatingFaceIcon>;
export const UndoIcon = factory.UndoIcon as (
  props: NativeStrokeIconProps,
) => ReturnType<typeof factory.UndoIcon>;
export const FlagIcon = factory.FlagIcon as (
  props: NativeStrokeIconProps,
) => ReturnType<typeof factory.FlagIcon>;
export const StreakIcon = factory.StreakIcon as (
  props: NativeStreakIconProps,
) => ReturnType<typeof factory.StreakIcon>;
export const DiagonalArrowIcon = factory.DiagonalArrowIcon as (
  props: NativeStrokeIconProps,
) => ReturnType<typeof factory.DiagonalArrowIcon>;
export const AntiDiagonalArrowIcon = factory.AntiDiagonalArrowIcon as (
  props: NativeStrokeIconProps,
) => ReturnType<typeof factory.AntiDiagonalArrowIcon>;
export const BeltIcon = factory.BeltIcon as (
  props: NativeStrokeIconProps,
) => ReturnType<typeof factory.BeltIcon>;
export const PracticeIcon = factory.PracticeIcon as (
  props: PracticeIconProps &
    Omit<NativeStrokeIconProps, keyof PracticeIconProps>,
) => ReturnType<typeof factory.PracticeIcon>;
export { PRACTICE_ICON_NAMES, isPracticeIconName } from "../../data/practice";
export type { PracticeIconName } from "../../data/practice";

export type {
  BeltIconProps,
  ChessPieceIconProps,
  PracticeIconProps,
  RatingFaceIconProps,
  SpinnerIconProps,
  StreakIconProps,
  StrokeIconProps,
} from "../types";
export type { PieceType } from "../../data/chess-pieces";
export type { PieceColor, RatingFaceLevel } from "../../data/types";
