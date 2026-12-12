import type { ElementType, ReactNode } from "react";

import { getPieceData } from "../../data/chess-pieces";
import { getMedalData, trophyData } from "../../data/awards";
import type { MedalRank } from "../../data/awards";
import { beltData } from "../../data/belt";
import {
  antiDiagonalArrowData,
  diagonalArrowData,
} from "../../data/diagonal-direction";
import { flagData } from "../../data/flag";
import { lichessLogoData } from "../../data/lichess";
import { newMemberData } from "../../data/new-member";
import { PRACTICE_ICON_NAMES, practiceIconData } from "../../data/practice";
import type { PracticeIconName } from "../../data/practice";
import {
  celebrationData,
  correctData,
  getSideMarkerData,
  incorrectData,
  warningData,
} from "../../data/marks";
import type { SideMarkerSide } from "../../data/marks";
import { getRatingFaceData } from "../../data/rating-faces";
import { spinnerData } from "../../data/spinner";
import { streakData } from "../../data/streak";
import { supporterBadgeData } from "../../data/supporter-badge";
import type {
  StrokeIconSvgData,
  SvgElement,
  TonedIconSvgData,
} from "../../data/types";
import { undoData } from "../../data/undo";
import type {
  BeltIconProps,
  ChessPieceIconProps,
  MedalIconProps,
  PracticeIconProps,
  SupporterBadgeIconProps,
  RatingFaceIconProps,
  SpinnerIconProps,
  SideMarkerIconProps,
  StreakIconProps,
  StrokeIconProps,
  TonedIconProps,
} from "../types";

/**
 * Generic platform-extra props that the consumer may pass alongside the
 * shared icon shape. The web renderer uses `className` and arbitrary
 * SVG attributes; the native renderer uses `style`. The factory does not
 * inspect this object — it simply forwards it to the container element.
 */
export type ContainerExtras = Record<string, unknown>;

export type IconPrimitives = {
  Svg: ElementType;
  Circle: ElementType;
  Path: ElementType;
  G: ElementType;
  /**
   * Whether to emit the `xmlns="http://www.w3.org/2000/svg"` attribute on the
   * root `<Svg>` element. Required for inline SVG in HTML (web), but should
   * be omitted on `react-native-svg` where the attribute is meaningless and
   * silently ignored by v15. Defaults to `false`.
   */
  passXmlns?: boolean;
};

export function createIconRenderer(primitives: IconPrimitives) {
  const { Svg, Circle, Path, G, passXmlns = false } = primitives;
  const xmlnsProps = passXmlns ? { xmlns: "http://www.w3.org/2000/svg" } : {};

  function renderElement(element: SvgElement, index: number): ReactNode {
    if (element.type === "circle") {
      const { type: _type, ...attrs } = element;
      return <Circle key={index} {...attrs} />;
    }
    if (element.type === "path") {
      const { type: _type, ...attrs } = element;
      return <Path key={index} {...attrs} />;
    }
    const { type: _type, children, ...attrs } = element;
    return (
      <G key={index} {...attrs}>
        {children.map((child, i) => renderElement(child, i))}
      </G>
    );
  }

  function SpinnerIcon({
    size = 24,
    color = "currentColor",
    ...extras
  }: SpinnerIconProps & ContainerExtras) {
    return (
      <Svg
        {...xmlnsProps}
        viewBox={spinnerData.viewBox}
        width={size}
        height={size}
        fill="none"
        {...extras}
      >
        <Circle
          cx={spinnerData.circle.cx}
          cy={spinnerData.circle.cy}
          r={spinnerData.circle.r}
          stroke={color}
          strokeWidth={spinnerData.circle.strokeWidth}
          opacity={spinnerData.circle.opacity}
        />
        <Path
          d={spinnerData.path.d}
          fill={color}
          opacity={spinnerData.path.opacity}
        />
      </Svg>
    );
  }

  function ChessPieceIcon({
    type,
    color,
    size = 45,
    ...extras
  }: ChessPieceIconProps & ContainerExtras) {
    const data = getPieceData(type, color);

    return (
      <Svg
        {...xmlnsProps}
        viewBox={data.viewBox}
        width={size}
        height={size}
        {...extras}
      >
        {data.elements.map((el, i) => renderElement(el, i))}
      </Svg>
    );
  }

  function createStrokeIcon(data: StrokeIconSvgData, displayName: string) {
    function Icon({
      size = 24,
      color = "currentColor",
      ...extras
    }: StrokeIconProps & ContainerExtras) {
      return (
        <Svg
          {...xmlnsProps}
          viewBox={data.viewBox}
          width={size}
          height={size}
          fill="none"
          stroke={color}
          strokeWidth={data.strokeWidth}
          strokeLinecap={data.strokeLinecap}
          strokeLinejoin={data.strokeLinejoin}
          {...extras}
        >
          {data.paths.map((d, i) => (
            <Path key={i} d={d} />
          ))}
        </Svg>
      );
    }
    Icon.displayName = displayName;
    return Icon;
  }

  function RatingFaceIcon({
    level,
    size = 24,
    faceColor,
    ...extras
  }: RatingFaceIconProps & ContainerExtras) {
    const data = getRatingFaceData(level, faceColor);

    return (
      <Svg
        {...xmlnsProps}
        viewBox={data.viewBox}
        width={size}
        height={size}
        {...extras}
      >
        {data.elements.map((el, i) => renderElement(el, i))}
      </Svg>
    );
  }

  function BeltIcon({
    size = 24,
    color = "currentColor",
    ...extras
  }: BeltIconProps & ContainerExtras) {
    return (
      <Svg
        {...xmlnsProps}
        viewBox={beltData.viewBox}
        width={size}
        height={size}
        fill={color}
        {...extras}
      >
        <Path d={beltData.path} />
      </Svg>
    );
  }

  /** The Lichess knight in one colour; see `lichessLogoData` for where it may go. */
  function LichessLogoIcon({
    size = 24,
    color = "currentColor",
    ...extras
  }: StrokeIconProps & ContainerExtras) {
    return (
      <Svg
        {...xmlnsProps}
        viewBox={lichessLogoData.viewBox}
        width={size}
        height={size}
        {...extras}
      >
        <Path
          d={lichessLogoData.path}
          fill={color}
          stroke={color}
          strokeWidth={lichessLogoData.strokeWidth}
          strokeLinejoin={lichessLogoData.strokeLinejoin}
        />
      </Svg>
    );
  }

  function StreakIcon({
    size = 24,
    color = "currentColor",
    coreColor,
    ...extras
  }: StreakIconProps & ContainerExtras) {
    // Without `coreColor` the core has no fill attribute and inherits the
    // <svg>'s, so a web `fill-*` class on the icon can colour it from the
    // theme. With it, the core is filled directly rather than relying on
    // react-native-svg passing the root's fill down.
    return (
      <Svg
        {...xmlnsProps}
        viewBox={streakData.viewBox}
        width={size}
        height={size}
        fill={coreColor ?? color}
        {...extras}
      >
        <Path
          d={streakData.flame}
          fill={color}
          stroke={color}
          strokeWidth={streakData.strokeWidth}
          strokeLinejoin={streakData.strokeLinejoin}
        />
        <Path d={streakData.core} fill={coreColor} />
      </Svg>
    );
  }

  /**
   * An icon in up to three colours (`TonedIconSvgData`): `color` paints the
   * `main` layers directly; `secondaryColor` and `tertiaryColor` are the
   * `<svg>`'s fill and stroke, which the `second` (fill-only) and `third`
   * (stroke-only) layers inherit, so a web `fill-*` / `stroke-*` class can
   * set them from the theme instead. Given, they are also set on the layers
   * themselves rather than relying on react-native-svg passing the root's
   * paint down, as `StreakIcon` does.
   */
  function renderToned(
    data: TonedIconSvgData,
    {
      size = 24,
      color = "currentColor",
      secondaryColor,
      tertiaryColor,
      ...extras
    }: TonedIconProps & ContainerExtras,
  ) {
    return (
      <Svg
        {...xmlnsProps}
        viewBox={data.viewBox}
        width={size}
        height={size}
        fill={secondaryColor ?? data.defaults?.second ?? color}
        stroke={tertiaryColor ?? data.defaults?.third ?? color}
        strokeWidth={data.strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        {...extras}
      >
        {data.layers.map((layer, i) => {
          if (layer.tone === "main") {
            return (
              <Path
                key={i}
                d={layer.d}
                fill={layer.paint === "stroke" ? "none" : color}
                stroke={layer.paint === "fill" ? "none" : color}
                strokeWidth={layer.strokeWidth}
                fillRule={layer.fillRule}
              />
            );
          }
          if (layer.tone === "second") {
            return (
              <Path key={i} d={layer.d} fill={secondaryColor} stroke="none" />
            );
          }
          return (
            <Path
              key={i}
              d={layer.d}
              fill="none"
              stroke={tertiaryColor}
              strokeWidth={layer.strokeWidth}
            />
          );
        })}
      </Svg>
    );
  }

  function createTonedIcon(data: TonedIconSvgData, displayName: string) {
    function Icon(props: TonedIconProps & ContainerExtras) {
      return renderToned(data, props);
    }
    Icon.displayName = displayName;
    return Icon;
  }

  const TrophyIcon = createTonedIcon(trophyData, "TrophyIcon");
  const CelebrationIcon = createTonedIcon(celebrationData, "CelebrationIcon");
  const CorrectIcon = createTonedIcon(correctData, "CorrectIcon");
  const IncorrectIcon = createTonedIcon(incorrectData, "IncorrectIcon");
  const WarningIcon = createTonedIcon(warningData, "WarningIcon");

  const medalData: Record<MedalRank, TonedIconSvgData> = {
    1: getMedalData(1),
    2: getMedalData(2),
    3: getMedalData(3),
  };

  function MedalIcon({ rank, ...rest }: MedalIconProps & ContainerExtras) {
    return renderToned(medalData[rank], rest);
  }

  const sideMarkerData: Record<SideMarkerSide, TonedIconSvgData> = {
    w: getSideMarkerData("w"),
    b: getSideMarkerData("b"),
  };

  function SideMarkerIcon({
    side,
    ...rest
  }: SideMarkerIconProps & ContainerExtras) {
    return renderToned(sideMarkerData[side], rest);
  }

  /**
   * The badge a supporter wears beside their name, in the `shape` they
   * picked; `color` is the badge colour they picked.
   */
  function SupporterBadgeIcon({
    shape,
    ...rest
  }: SupporterBadgeIconProps & ContainerExtras) {
    return renderToned(supporterBadgeData[shape], rest);
  }

  const UndoIcon = createStrokeIcon(undoData, "UndoIcon");
  const FlagIcon = createStrokeIcon(flagData, "FlagIcon");
  const NewMemberIcon = createStrokeIcon(newMemberData, "NewMemberIcon");
  const DiagonalArrowIcon = createStrokeIcon(
    diagonalArrowData,
    "DiagonalArrowIcon",
  );
  const AntiDiagonalArrowIcon = createStrokeIcon(
    antiDiagonalArrowData,
    "AntiDiagonalArrowIcon",
  );

  // One component per module, built once: `PracticeIcon` only picks among
  // them, so a row of icons does not rebuild a component on every render.
  const practiceIcons = Object.fromEntries(
    PRACTICE_ICON_NAMES.map((name) => [
      name,
      createStrokeIcon(practiceIconData[name], `PracticeIcon(${name})`),
    ]),
  ) as Record<PracticeIconName, ReturnType<typeof createStrokeIcon>>;

  function PracticeIcon({
    name,
    ...rest
  }: PracticeIconProps & ContainerExtras) {
    const Icon = practiceIcons[name];
    return <Icon {...rest} />;
  }

  return {
    SpinnerIcon,
    PracticeIcon,
    ChessPieceIcon,
    RatingFaceIcon,
    UndoIcon,
    FlagIcon,
    NewMemberIcon,
    LichessLogoIcon,
    StreakIcon,
    DiagonalArrowIcon,
    AntiDiagonalArrowIcon,
    BeltIcon,
    MedalIcon,
    TrophyIcon,
    CelebrationIcon,
    SideMarkerIcon,
    SupporterBadgeIcon,
    CorrectIcon,
    IncorrectIcon,
    WarningIcon,
    createStrokeIcon,
  };
}
