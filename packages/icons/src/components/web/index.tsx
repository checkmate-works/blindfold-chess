import type { SVGProps } from "react";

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
  Svg: "svg",
  Circle: "circle",
  Path: "path",
  G: "g",
  passXmlns: true,
});

type WebSpinnerIconProps = SpinnerIconProps & {
  className?: string;
} & Omit<SVGProps<SVGSVGElement>, "viewBox" | "children">;

type WebChessPieceIconProps = ChessPieceIconProps & {
  className?: string;
} & Omit<SVGProps<SVGSVGElement>, "viewBox" | "children" | "type" | "color">;

type WebStrokeIconProps = StrokeIconProps & {
  className?: string;
} & Omit<SVGProps<SVGSVGElement>, "viewBox" | "children">;

type WebStreakIconProps = StreakIconProps & {
  className?: string;
} & Omit<SVGProps<SVGSVGElement>, "viewBox" | "children" | "color">;

type WebTonedIconProps = TonedIconProps & {
  className?: string;
} & Omit<SVGProps<SVGSVGElement>, "viewBox" | "children" | "color">;

type WebRatingFaceIconProps = RatingFaceIconProps & {
  className?: string;
} & Omit<SVGProps<SVGSVGElement>, "viewBox" | "children">;

export const SpinnerIcon = factory.SpinnerIcon as (
  props: WebSpinnerIconProps,
) => ReturnType<typeof factory.SpinnerIcon>;
export const ChessPieceIcon = factory.ChessPieceIcon as (
  props: WebChessPieceIconProps,
) => ReturnType<typeof factory.ChessPieceIcon>;
export const RatingFaceIcon = factory.RatingFaceIcon as (
  props: WebRatingFaceIconProps,
) => ReturnType<typeof factory.RatingFaceIcon>;
export const UndoIcon = factory.UndoIcon as (
  props: WebStrokeIconProps,
) => ReturnType<typeof factory.UndoIcon>;
export const FlagIcon = factory.FlagIcon as (
  props: WebStrokeIconProps,
) => ReturnType<typeof factory.FlagIcon>;
export const NewMemberIcon = factory.NewMemberIcon as (
  props: WebStrokeIconProps,
) => ReturnType<typeof factory.NewMemberIcon>;
export const LichessLogoIcon = factory.LichessLogoIcon as (
  props: WebStrokeIconProps,
) => ReturnType<typeof factory.LichessLogoIcon>;
export const StreakIcon = factory.StreakIcon as (
  props: WebStreakIconProps,
) => ReturnType<typeof factory.StreakIcon>;
export const DiagonalArrowIcon = factory.DiagonalArrowIcon as (
  props: WebStrokeIconProps,
) => ReturnType<typeof factory.DiagonalArrowIcon>;
export const AntiDiagonalArrowIcon = factory.AntiDiagonalArrowIcon as (
  props: WebStrokeIconProps,
) => ReturnType<typeof factory.AntiDiagonalArrowIcon>;
export const BeltIcon = factory.BeltIcon as (
  props: WebStrokeIconProps,
) => ReturnType<typeof factory.BeltIcon>;
export const PracticeIcon = factory.PracticeIcon as (
  props: PracticeIconProps & Omit<WebStrokeIconProps, keyof PracticeIconProps>,
) => ReturnType<typeof factory.PracticeIcon>;
export const MedalIcon = factory.MedalIcon as (
  props: MedalIconProps & Omit<WebTonedIconProps, keyof MedalIconProps>,
) => ReturnType<typeof factory.MedalIcon>;
export const SideMarkerIcon = factory.SideMarkerIcon as (
  props: SideMarkerIconProps &
    Omit<WebTonedIconProps, keyof SideMarkerIconProps>,
) => ReturnType<typeof factory.SideMarkerIcon>;
export const TrophyIcon = factory.TrophyIcon as (
  props: WebTonedIconProps,
) => ReturnType<typeof factory.TrophyIcon>;
export const CelebrationIcon = factory.CelebrationIcon as (
  props: WebTonedIconProps,
) => ReturnType<typeof factory.CelebrationIcon>;
export const CorrectIcon = factory.CorrectIcon as (
  props: WebTonedIconProps,
) => ReturnType<typeof factory.CorrectIcon>;
export const IncorrectIcon = factory.IncorrectIcon as (
  props: WebTonedIconProps,
) => ReturnType<typeof factory.IncorrectIcon>;
export const WarningIcon = factory.WarningIcon as (
  props: WebTonedIconProps,
) => ReturnType<typeof factory.WarningIcon>;
export const SupporterBadgeIcon = factory.SupporterBadgeIcon as (
  props: SupporterBadgeIconProps &
    Omit<
      WebTonedIconProps,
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
