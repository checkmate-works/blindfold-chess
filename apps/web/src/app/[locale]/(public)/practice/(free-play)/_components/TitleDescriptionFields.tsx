'use client';

import { FieldError, fieldBorderClass, fieldErrorProps } from '@/app/_components';
import type { ClientTranslator } from '@/i18n/translator';
import {
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_TITLE_MAX_LENGTH,
} from '@blindfold-chess/features/position-draft';

type Props = {
  /** The feature's own `…create` translator: `titleLabel` and `descriptionLabel`. */
  t: ClientTranslator;
  title: string;
  onTitleChange: (value: string) => void;
  /** Why the title was refused, already resolved. */
  titleError: string | null;
  description: string;
  onDescriptionChange: (value: string) => void;
  disabled?: boolean;
};

/**
 * The title and description of a puzzle or a position-memory problem, the
 * same on the create flows' details step and in the edit forms.
 *
 * Both are cut to their stored limits on each change: a draft save refuses
 * the whole payload over one over-long field, so a single long paste would
 * otherwise stop autosave for everything else.
 */
export function TitleDescriptionFields({
  t,
  title,
  onTitleChange,
  titleError,
  description,
  onDescriptionChange,
  disabled = false,
}: Props) {
  return (
    <>
      <div>
        <label htmlFor="title" className="block text-sm font-medium mb-1">
          {t('titleLabel')} <span className="text-destructive">*</span>
        </label>
        <input
          id="title"
          type="text"
          value={title}
          onChange={(e) => onTitleChange(e.target.value.slice(0, POSITION_TITLE_MAX_LENGTH))}
          className={`w-full px-3 py-2 rounded border bg-card text-foreground ${fieldBorderClass(titleError)}`}
          required
          disabled={disabled}
          {...fieldErrorProps('title-error', titleError)}
        />
        <FieldError id="title-error" message={titleError} />
      </div>

      <div>
        <label htmlFor="description" className="block text-sm font-medium mb-1">
          {t('descriptionLabel')}
        </label>
        <textarea
          id="description"
          value={description}
          onChange={(e) =>
            onDescriptionChange(e.target.value.slice(0, POSITION_DESCRIPTION_MAX_LENGTH))
          }
          rows={4}
          disabled={disabled}
          className="w-full px-3 py-2 rounded border border-border bg-card text-foreground"
        />
      </div>
    </>
  );
}
