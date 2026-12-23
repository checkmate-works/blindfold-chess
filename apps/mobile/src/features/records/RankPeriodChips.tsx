import { useTranslation } from "react-i18next";

import { FilterChips } from "../../components";
import { RANK_PERIODS, type RankPeriod } from "./records-api";

type Props = {
  selected: RankPeriod;
  onSelect: (period: RankPeriod) => void;
  accessibilityLabel: string;
  testID: string;
};

/**
 * The chips that pick which period a ranking covers (all time, this week,
 * this month). The member's own ranks and both leaderboards offer the same
 * periods under the same names, so a period means the same span on each.
 */
export function RankPeriodChips({
  selected,
  onSelect,
  accessibilityLabel,
  testID,
}: Props) {
  const { t } = useTranslation();
  return (
    <FilterChips
      options={RANK_PERIODS.map((p) => ({
        value: p,
        // ownRanks.periods.{all-time,weekly,monthly}
        label: t(`ownRanks.periods.${p}`),
      }))}
      selected={selected}
      onSelect={(value) => {
        const next = RANK_PERIODS.find((p) => p === value);
        if (next) onSelect(next);
      }}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    />
  );
}
