'use client';

import type { SubmitEvent } from 'react';
import { useReducer, useRef, useState } from 'react';

import { useRouter } from 'next/navigation';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { Profile } from '@/lib/db';

import { useToast } from '@/app/[locale]/_contexts/ToastContext';

import { updateProfile } from '../_actions/updateProfile';
import type { ProfileFormError } from '../_lib/profile-form-types';
import {
  type ProfileFields,
  describeProfileError,
  validateProfileFields,
} from '../_lib/profile-validation';

type FieldAction =
  | { type: 'SET_FIELD'; field: keyof ProfileFields; value: string }
  | { type: 'RESET'; payload: ProfileFields };

function fieldsReducer(state: ProfileFields, action: FieldAction): ProfileFields {
  switch (action.type) {
    case 'SET_FIELD':
      return { ...state, [action.field]: action.value };
    case 'RESET':
      return action.payload;
  }
}

function initFields(profile: Profile): ProfileFields {
  return {
    displayName: profile.displayName ?? '',
    bio: profile.bio ?? '',
    country: profile.country ?? '',
    flair: profile.flair ?? '',
    fideId: profile.fideId ?? '',
    chesscomUsername: profile.chesscomUsername ?? '',
    lichessUsername: profile.lichessUsername ?? '',
    xUsername: profile.xUsername ?? '',
    instagramUsername: profile.instagramUsername ?? '',
    youtubeHandle: profile.youtubeHandle ?? '',
  };
}

/** The fields as `updateProfile` stores them, for telling whether a save changed anything. */
function normalizeFields(fields: ProfileFields): ProfileFields {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, value.trim()])
  ) as ProfileFields;
}

function sameFields(a: ProfileFields, b: ProfileFields): boolean {
  return (Object.keys(a) as (keyof ProfileFields)[]).every((key) => a[key] === b[key]);
}

/**
 * Owns the profile form state (reducer) and submission flow (validation,
 * the `updateProfile` Server Action, toast notification, server error
 * mapping).
 *
 * `onChangesSaved` is called after a save that changed at least one field
 * from what was stored before it, with the fields as saved. A save that
 * changed nothing does not call it.
 */
export function useProfileForm(profile: Profile, onChangesSaved?: (saved: ProfileFields) => void) {
  const t = useTranslations('profile');
  const router = useRouter();
  const { showToast } = useToast();
  const [fields, dispatch] = useReducer(fieldsReducer, profile, initFields);
  const [error, setError] = useState<ProfileFormError>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // What the server holds, as of the last successful save (or the page load).
  const storedFields = useRef(normalizeFields(initFields(profile)));

  const setField = (field: keyof ProfileFields) => (value: string) => {
    dispatch({ type: 'SET_FIELD', field, value });
  };

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();

    const validationError = validateProfileFields(fields);
    if (validationError) {
      setError({ message: t(validationError.messageKey), field: validationError.field });
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const result = await updateProfile({
        displayName: fields.displayName.trim(),
        bio: fields.bio.trim() || undefined,
        country: fields.country || undefined,
        flair: fields.flair || undefined,
        fideId: fields.fideId.trim() || undefined,
        chesscomUsername: fields.chesscomUsername.trim() || undefined,
        lichessUsername: fields.lichessUsername.trim() || undefined,
        xUsername: fields.xUsername.trim() || undefined,
        instagramUsername: fields.instagramUsername.trim() || undefined,
        youtubeHandle: fields.youtubeHandle.trim() || undefined,
      });

      if ('error' in result) {
        const mapped = describeProfileError(result.error);
        if (mapped) {
          setError({ message: t(mapped.messageKey), field: mapped.field });
        } else {
          setError({ message: t('error') });
        }
        setIsSubmitting(false);
        return;
      }

      showToast(t('profileUpdated'), 'success');
      router.refresh();
      setIsSubmitting(false);
      const saved = normalizeFields(fields);
      const changed = !sameFields(saved, storedFields.current);
      storedFields.current = saved;
      if (changed) {
        onChangesSaved?.(saved);
      }
    } catch {
      setError({ message: t('error') });
      setIsSubmitting(false);
    }
  };

  return {
    t,
    fields,
    setField,
    error,
    isSubmitting,
    handleSubmit,
    /** Whether the form holds edits that have not been saved. */
    hasUnsavedChanges: !sameFields(normalizeFields(fields), storedFields.current),
  };
}
