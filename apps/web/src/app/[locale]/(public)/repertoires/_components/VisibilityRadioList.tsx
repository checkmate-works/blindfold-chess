'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { RepertoireVisibility } from '@/lib/repertoires/visibility';
import { REPERTOIRE_VISIBILITIES } from '@/lib/repertoires/visibility';

import { VISIBILITY_I18N_KEY } from '../_lib/visibility-i18n';

type Props = {
  /** Radio group name; distinct per list so two lists on a page do not share a group. */
  name: string;
  value: RepertoireVisibility;
  onChange: (next: RepertoireVisibility) => void;
};

/**
 * The three visibility tiers as a labelled radio list, shared by the create
 * form and the owner's change-visibility modal. Callers own the surrounding
 * fieldset / modal chrome and the selected value.
 */
export function VisibilityRadioList({ name, value, onChange }: Props) {
  const t = useTranslations('Repertoires');

  return (
    <div className="mt-2 space-y-2">
      {REPERTOIRE_VISIBILITIES.map((tier) => {
        const key = VISIBILITY_I18N_KEY[tier];
        return (
          <label key={tier} className="flex items-start gap-2 text-sm text-foreground">
            <input
              type="radio"
              name={name}
              value={tier}
              checked={value === tier}
              onChange={() => onChange(tier)}
              className="mt-1"
            />
            <span>
              {/* Repertoires.visibility.<key> / <key>Help (VISIBILITY_I18N_KEY): Repertoires.visibility.public, Repertoires.visibility.publicHelp, Repertoires.visibility.followersOnly, Repertoires.visibility.followersOnlyHelp, Repertoires.visibility.private, Repertoires.visibility.privateHelp */}
              <span className="font-medium">{t(`visibility.${key}`)}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {t(`visibility.${key}Help`)}
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
