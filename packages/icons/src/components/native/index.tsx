import type { StyleProp, ViewStyle } from "react-native";
import Svg, { Circle, G, Path } from "react-native-svg";

import { createIconRenderer } from "../_shared/create-icon-renderer";
import type {
  ChessPieceIconProps,
  MedalIconProps,
  PracticeIconProps,
  RatingFaceIconProps,
  SideMarkerIconProps,
  SupporterBadgeIconProps,
  SpinnerIconProps,
  StreakIconProps,
  StrokeIconProps,
  TonedIconProps,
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

type NativeTonedIconProps = TonedIconProps & {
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
export const NewMemberIcon = factory.NewMemberIcon as (
  props: NativeStrokeIconProps,
) => ReturnType<typeof factory.NewMemberIcon>;
export const LichessLogoIcon = factory.LichessLogoIcon as (
  props: NativeStrokeIconProps,
) => ReturnType<typeof factory.LichessLogoIcon>;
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
export const MedalIcon = factory.MedalIcon as (
  props: MedalIconProps & Omit<NativeTonedIconProps, keyof MedalIconProps>,
) => ReturnType<typeof factory.MedalIcon>;
export const SideMarkerIcon = factory.SideMarkerIcon as (
  props: SideMarkerIconProps &
    Omit<NativeTonedIconProps, keyof SideMarkerIconProps>,
) => ReturnType<typeof factory.SideMarkerIcon>;
export const TrophyIcon = factory.TrophyIcon as (
  props: NativeTonedIconProps,
) => ReturnType<typeof factory.TrophyIcon>;
export const CelebrationIcon = factory.CelebrationIcon as (
  props: NativeTonedIconProps,
) => ReturnType<typeof factory.CelebrationIcon>;
export const CorrectIcon = factory.CorrectIcon as (
  props: NativeTonedIconProps,
) => ReturnType<typeof factory.CorrectIcon>;
export const IncorrectIcon = factory.IncorrectIcon as (
  props: NativeTonedIconProps,
) => ReturnType<typeof factory.IncorrectIcon>;
export const WarningIcon = factory.WarningIcon as (
  props: NativeTonedIconProps,
) => ReturnType<typeof factory.WarningIcon>;
export const SupporterBadgeIcon = factory.SupporterBadgeIcon as (
  props: SupporterBadgeIconProps &
    Omit<
      NativeTonedIconProps,
      keyof SupporterBadgeIconProps | "secondaryColor" | "tertiaryColor"
    >,
) => ReturnType<typeof factory.SupporterBadgeIcon>;
export { PRACTICE_ICON_NAMES, isPracticeIconName } from "../../data/practice";
export {
  SUPPORTER_BADGE_SHAPES,
  isSupporterBadgeShape,
} from "../../data/supporter-badge";
export type { SupporterBadgeShape } from "../../data/supporter-badge";
export type { PracticeIconName } from "../../data/practice";

export type {
  BeltIconProps,
  ChessPieceIconProps,
  MedalIconProps,
  PracticeIconProps,
  RatingFaceIconProps,
  SideMarkerIconProps,
  SupporterBadgeIconProps,
  SpinnerIconProps,
  StreakIconProps,
  StrokeIconProps,
  TonedIconProps,
} from "../types";
export type { MedalRank } from "../../data/awards";
export { isMedalRank } from "../../data/awards";
export type { SideMarkerSide } from "../../data/marks";
export type { PieceType } from "../../data/chess-pieces";
export type { PieceColor, RatingFaceLevel } from "../../data/types";
