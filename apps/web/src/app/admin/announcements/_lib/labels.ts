import type { InterpolatingTranslator } from '@/i18n/translator';

import { getPublishableFormLabels } from '../../_lib/publishable-form-labels';

/**
 * Build a labels object for `AnnouncementForm` from the i18n translation
 * function.
 *
 * Centralizes label resolution so that `NewAnnouncementPage` and
 * `EditAnnouncementPage` only need to pass the appropriate `formTitle`
 * (create vs. edit). On top of the shared draft-then-publish set, an
 * announcement has the labels of its body editor (toolbar, live preview,
 * image dialog).
 */
export function getAnnouncementFormLabels(t: InterpolatingTranslator, formTitle: string) {
  return {
    ...getPublishableFormLabels(t, formTitle),
    editor: {
      toolbar: t('form.editor.toolbar'),
      heading: t('form.editor.heading'),
      headingPlaceholder: t('form.editor.headingPlaceholder'),
      bold: t('form.editor.bold'),
      boldPlaceholder: t('form.editor.boldPlaceholder'),
      link: t('form.editor.link'),
      linkPlaceholder: t('form.editor.linkPlaceholder'),
      list: t('form.editor.list'),
      listPlaceholder: t('form.editor.listPlaceholder'),
      image: t('form.editor.image'),
      write: t('form.editor.write'),
      livePreview: t('form.editor.livePreview'),
      previewEmpty: t('form.editor.previewEmpty'),
      previewError: t('form.editor.previewError'),
      imageDialogTitle: t('form.editor.imageDialogTitle'),
      imageLibrary: t('form.editor.imageLibrary'),
      imagePath: t('form.editor.imagePath'),
      imagePathPlaceholder: t('form.editor.imagePathPlaceholder'),
      imageAdd: t('form.editor.imageAdd'),
      imageSelected: t('form.editor.imageSelected'),
      imageNoneSelected: t('form.editor.imageNoneSelected'),
      imageAlt: t('form.editor.imageAlt'),
      imageAltPlaceholder: t('form.editor.imageAltPlaceholder'),
      imageRemove: t('form.editor.imageRemove'),
      imagePhoneFrame: t('form.editor.imagePhoneFrame'),
      imagePhoneFrameHint: t('form.editor.imagePhoneFrameHint'),
      imageMarkdown: t('form.editor.imageMarkdown'),
      imageInsert: t('form.editor.imageInsert'),
      imageCancel: t('form.editor.imageCancel'),
    },
  };
}
