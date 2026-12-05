'use client';

import { useState } from 'react';

import { AuthSubmitButton } from '@/app/_components/AuthFormFields';

import {
  EMAIL_LINK_ACTION,
  EMAIL_LINK_TYPE_PARAM,
  type EmailLinkType,
} from '@/lib/users/email-link';

type Props = {
  type: EmailLinkType;
  idleLabel: string;
  loadingLabel: string;
};

/**
 * The landing page's button: a plain form POST to `/auth/callback`, which
 * uses the parked link and redirects. The button stays disabled once
 * pressed, because a second press would reach the server with the link
 * already spent and replace the first press's result with the invalid
 * state.
 */
export function EmailLinkForm({ type, idleLabel, loadingLabel }: Props) {
  const [submitting, setSubmitting] = useState(false);

  return (
    <form
      method="post"
      action={EMAIL_LINK_ACTION}
      onSubmit={(event) => {
        if (submitting) {
          event.preventDefault();
          return;
        }
        setSubmitting(true);
      }}
      className="w-full max-w-sm mx-auto"
    >
      <input type="hidden" name={EMAIL_LINK_TYPE_PARAM} value={type} />
      <AuthSubmitButton isLoading={submitting} idleLabel={idleLabel} loadingLabel={loadingLabel} />
    </form>
  );
}
