import { useTranslation } from "react-i18next";
import { ListRow, ListSection, SwitchRow } from "../../components";
import type { VoiceInputSettings } from "./settings";

export function VoiceSettingsSections({
  settings,
  onChange,
  onPractice,
}: {
  settings: VoiceInputSettings;
  onChange: (changes: Partial<VoiceInputSettings>) => void;
  onPractice?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <ListSection title={t("voiceInput.inputGroup")}>
        <SwitchRow
          label={t("voiceInput.autoSubmit")}
          description={t("voiceInput.autoSubmitDescription")}
          value={settings.autoSubmit}
          onChange={(autoSubmit) => onChange({ autoSubmit })}
        />
        <SwitchRow
          label={t("voiceInput.spokenGuidance")}
          description={t("voiceInput.spokenGuidanceDescription")}
          value={settings.spokenGuidance}
          onChange={(spokenGuidance) => onChange({ spokenGuidance })}
        />
        {onPractice && (
          <ListRow title={t("voiceInput.practice")} onPress={onPractice} />
        )}
      </ListSection>
      <ListSection title={t("voiceInput.readingGroup")}>
        <SwitchRow
          label={t("voiceInput.speakAiMoves")}
          description={t("voiceInput.speakAiMovesDescription")}
          value={settings.speakAiMoves}
          onChange={(speakAiMoves) => onChange({ speakAiMoves })}
        />
        <SwitchRow
          label={t("voiceInput.speakOwnMoves")}
          description={t("voiceInput.speakOwnMovesDescription")}
          value={settings.speakOwnMoves}
          onChange={(speakOwnMoves) => onChange({ speakOwnMoves })}
        />
      </ListSection>
    </>
  );
}
