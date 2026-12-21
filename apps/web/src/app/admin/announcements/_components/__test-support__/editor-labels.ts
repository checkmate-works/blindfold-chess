import type { AnnouncementBodyEditorLabels } from '../AnnouncementBodyEditor';

/**
 * The body editor's labels for tests that render the announcement form. The
 * live preview is named 'Live preview' here because those tests name the top
 * bar's button 'Preview' and find it by that name.
 */
export const EDITOR_LABELS: AnnouncementBodyEditorLabels = {
  toolbar: 'Formatting',
  heading: 'Heading',
  headingPlaceholder: 'Heading',
  bold: 'Bold',
  boldPlaceholder: 'bold text',
  link: 'Link',
  linkPlaceholder: 'link text',
  list: 'Bulleted list',
  listPlaceholder: 'List item',
  image: 'Image',
  write: 'Write',
  livePreview: 'Live preview',
  previewEmpty: 'Nothing to preview yet.',
  previewError: 'This cannot be displayed as written:',
  imageDialogTitle: 'Insert image',
  imageLibrary: 'Site images',
  imagePath: 'Or a path or URL',
  imagePathPlaceholder: '/images/… or https://…',
  imageAdd: 'Add',
  imageSelected: 'Selected',
  imageNoneSelected: 'Select an image above or add a path.',
  imageAlt: 'Alt text',
  imageAltPlaceholder: 'What the image shows',
  imageRemove: 'Remove',
  imagePhoneFrame: 'Show in a phone frame',
  imagePhoneFrameHint:
    'For tall app screenshots: the image keeps its height instead of being fitted into a 16:9 box. Two or three framed images are placed side by side.',
  imageMarkdown: 'Markdown to insert',
  imageInsert: 'Insert',
  imageCancel: 'Cancel',
};
