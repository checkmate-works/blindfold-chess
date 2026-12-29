'use client';

import { useCallback, useEffect, useState } from 'react';

import { useRouter } from 'next/navigation';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { useToast } from '@/app/[locale]/_contexts/ToastContext';

import type { ImageAttachResult } from '../_lib/image-attach-types';
import { resolvePostFormError } from '../_lib/resolve-post-form-error';
import { uploadPostImages } from '../_lib/upload-post-images';

/** Long enough to read three sentences, part of it spent on the navigation. */
const NOT_ATTACHED_TOAST_MS = 10_000;

type ImageCreateAction = (formData: FormData) => Promise<ImageAttachResult>;

/**
 * The 2-step image attach flow for post forms: create the post via the
 * Server Action (which returns the post id instead of redirecting), upload
 * each file to `/api/posts/[id]/images`, then navigate client-side.
 *
 * An upload that fails does not fail the submit: by then the post is
 * published, so the flow ends the way a success does (the form is cleared
 * and the reader taken to the post) and a toast says that an image is missing,
 * why, and that editing the post is where to attach it again. Leaving the
 * form open for a retry instead published the same post twice. Remembering
 * the post id for a retry that only uploads was not taken either: React has
 * already emptied the text field when the action ends, and whatever the
 * author typed or attached the second time would have to be dropped or
 * turned into an edit. The message is a toast because it has to outlive the
 * form, which an inline reply form's refresh can unmount.
 *
 * This is a fundamentally different lifecycle from the PGN / FEN paths
 * (which redirect server-side): navigation must be DEFERRED. The flow first
 * clears the form, dirty flag included, so the unsaved-changes guard
 * (next-navigation-guard) is disabled, and that only takes effect on the
 * next render — so the intended navigation is stashed in state and a
 * post-render effect performs it once the guard is off. Navigating inline
 * would race the guard, which still reads `enabled: true` until the next
 * render, and pop the "Unsaved Changes" dialog on a successful submit.
 */
export function usePostImageAttachFlow({
  isDirty,
  resetForm,
  imageRedirectPath,
}: {
  isDirty: boolean;
  /**
   * Return the form to blank once the post exists. This must clear the dirty
   * flag, which disarms the unsaved-changes guard before the deferred
   * navigation, and the attachment, which the next post would carry again.
   */
  resetForm: () => void;
  /**
   * Path of the created post's page, where new-post pages navigate; the flow
   * adds the `toast` parameter itself. When omitted (inline reply forms), the
   * current page is revalidated and refreshed in place.
   */
  imageRedirectPath?: (postId: string) => string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const tAdd = useTranslations('topics.addAttachment');
  const tGlobal = useTranslations();

  const [pendingNav, setPendingNav] = useState<
    { kind: 'push'; path: string } | { kind: 'refresh' } | null
  >(null);

  // Run the deferred navigation once the dirty flag has cleared (which
  // disables the unsaved-changes guard). Guard on `!isDirty` so the
  // navigation never fires while the guard is still armed.
  useEffect(() => {
    if (!pendingNav || isDirty) return;
    if (pendingNav.kind === 'push') router.push(pendingNav.path);
    else router.refresh();
    // oxlint-disable-next-line react/set-state-in-effect -- written before this rule was enabled; not yet rewritten
    setPendingNav(null);
  }, [pendingNav, isDirty, router]);

  const runImageAttach = useCallback(
    async (
      createAction: ImageCreateAction,
      formData: FormData,
      files: readonly File[]
    ): Promise<{ error?: string }> => {
      const created = await createAction(formData);
      if ('error' in created) return { error: created.error };
      const upload = await uploadPostImages(created.postId, files);
      if (!upload.ok) {
        const reason = resolvePostFormError(upload.error, tAdd, tGlobal) ?? '';
        showToast(tAdd('postedWithoutImage', { reason }), 'error', {
          durationMs: NOT_ATTACHED_TOAST_MS,
        });
      }
      // Reset FIRST, then hand the navigation to the deferred-nav
      // effect above (see the hook TSDoc for why).
      resetForm();
      if (imageRedirectPath) {
        const path = imageRedirectPath(created.postId);
        setPendingNav({ kind: 'push', path: upload.ok ? `${path}?toast=post_created` : path });
      } else {
        // Inline forms stay put; the refresh re-fetches the (dynamic) page
        // so the new post appears with whatever images it got.
        setPendingNav({ kind: 'refresh' });
      }
      return {};
    },
    [resetForm, imageRedirectPath, showToast, tAdd, tGlobal]
  );

  return { runImageAttach };
}
