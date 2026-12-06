import type { SVGProps } from "react";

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
