import type { QuadrantsSettings } from "@blindfold-chess/features/quadrants";

import { OrientationSettingSection } from "../../../components";

type SettingsFormProps = {
  settings: QuadrantsSettings;
  onUpdateSettings: (patch: Partial<QuadrantsSettings>) => void;
};

/**
 * The setup screen's "Game Settings" panel: the board orientation, the one
 * setting of the web's challenge setup. Training reads the same choice, as
 * the web's training link carries it.
 */
export function SettingsForm({
  settings,
  onUpdateSettings,
}: SettingsFormProps) {
  return (
    <OrientationSettingSection
      namespace="quadrants"
      value={settings.orientation}
      onChange={(orientation) => onUpdateSettings({ orientation })}
    />
  );
}
