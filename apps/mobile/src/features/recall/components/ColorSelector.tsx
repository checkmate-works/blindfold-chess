import { useTranslation } from "react-i18next";
import { SIDES, type Side } from "@blindfold-chess/types";

import { SegmentedControl, SideMark } from "../../../components";

/**
 * The web's `ColorSelector` (from its new-game form): one segmented control,
 * "Play as White" | "Play as Black", each led by its side's disc
 * (`SideMark`), on the secondary surface with the chosen side raised on the
 * card colour.
 */
export function ColorSelector({
  value,
  onChange,
}: {
  value: Side;
  onChange: (side: Side) => void;
}) {
  const { t } = useTranslation();

  return (
    <SegmentedControl
      testIDPrefix="recall-color-"
      options={SIDES.map((side) => ({
        value: side,
        // recall.setup.color.white, recall.setup.color.black
        label: t(`recall.setup.color.${side}`),
        icon: <SideMark side={side === "white" ? "w" : "b"} />,
      }))}
      value={value}
      onChange={onChange}
    />
  );
}
