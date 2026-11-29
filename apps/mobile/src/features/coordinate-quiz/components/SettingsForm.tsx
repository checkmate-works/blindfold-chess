import { OrientationSettingSection } from "../../../components";
import type { QuizSettings } from "../lib/types";

type SettingsFormProps = {
  settings: QuizSettings;
  onUpdateSetting: <K extends keyof QuizSettings>(
    key: K,
    value: QuizSettings[K],
  ) => void;
};

/** The setup screen's "Game Settings" panel: the board orientation. */
export function SettingsForm({ settings, onUpdateSetting }: SettingsFormProps) {
  return (
    <OrientationSettingSection
      namespace="coordinateQuiz"
      value={settings.orientation}
      onChange={(orientation) => onUpdateSetting("orientation", orientation)}
    />
  );
}
