/**
 * The text edits behind the announcement editor's toolbar, as pure
 * functions of the textarea's value and selection.
 *
 * Each returns one replacement (`from`..`to` becomes `text`) and the
 * selection to leave afterwards, rather than a whole new value: the editor
 * applies it as a single typed-in insertion, which keeps the browser's own
 * undo history working (Ctrl+Z takes a toolbar edit back).
 */
export type MarkdownEdit = {
  from: number;
  to: number;
  text: string;
  /** Selection after the edit, as offsets into the new value. */
  selectionStart: number;
  selectionEnd: number;
};

/**
 * Wraps the selection in `before` / `after` (bold, a link). With nothing
 * selected, `placeholder` is inserted and left selected, so typing replaces
 * it. `select` picks what is left selected: the wrapped words (default) or
 * the part of `after` between two offsets, e.g. a link's URL.
 */
export function wrapSelection(
  value: string,
  start: number,
  end: number,
  options: { before: string; after: string; placeholder: string; selectInAfter?: [number, number] }
): MarkdownEdit {
  const { before, after, placeholder, selectInAfter } = options;
  const inner = value.slice(start, end) || placeholder;
  const innerStart = start + before.length;
  const afterStart = innerStart + inner.length;
  return {
    from: start,
    to: end,
    text: `${before}${inner}${after}`,
    selectionStart: selectInAfter ? afterStart + selectInAfter[0] : innerStart,
    selectionEnd: selectInAfter ? afterStart + selectInAfter[1] : afterStart,
  };
}

/**
 * Puts `prefix` (`## `, `- `) at the start of every line the selection
 * touches. On an empty line the placeholder is added and left selected.
 */
export function prefixLines(
  value: string,
  start: number,
  end: number,
  options: { prefix: string; placeholder: string }
): MarkdownEdit {
  const { prefix, placeholder } = options;
  const from = value.lastIndexOf('\n', start - 1) + 1;
  const nextBreak = value.indexOf('\n', end);
  const to = nextBreak === -1 ? value.length : nextBreak;
  const lines = value.slice(from, to);
  if (lines.trim() === '') {
    return {
      from,
      to,
      text: `${prefix}${placeholder}`,
      selectionStart: from + prefix.length,
      selectionEnd: from + prefix.length + placeholder.length,
    };
  }
  const text = lines
    .split('\n')
    .map((line) => `${prefix}${line}`)
    .join('\n');
  return { from, to, text, selectionStart: from + text.length, selectionEnd: from + text.length };
}

/**
 * Replaces the selection with `block` as a paragraph of its own: blank
 * lines are added before and after it unless they are already there (or it
 * sits at the very start or end). The caret ends up after the block.
 */
export function insertBlock(
  value: string,
  start: number,
  end: number,
  block: string
): MarkdownEdit {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const lead =
    before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const trail =
    after === '' || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const caret = start + lead.length + block.length;
  return {
    from: start,
    to: end,
    text: `${lead}${block}${trail}`,
    selectionStart: caret,
    selectionEnd: caret,
  };
}

/** The value after an edit; what the editor falls back to when it cannot type the edit in. */
export function applyEdit(value: string, edit: MarkdownEdit): string {
  return value.slice(0, edit.from) + edit.text + value.slice(edit.to);
}

export type ImageToInsert = { src: string; alt: string };

/**
 * The Markdown for the chosen images. With the phone frame they share one
 * line, which is what places two or three of them side by side; without it
 * each is a paragraph of its own. `]` in the alt text is escaped so it
 * cannot end the alt early.
 */
export function buildImageMarkdown(images: ImageToInsert[], phoneFrame: boolean): string {
  return images
    .map(({ src, alt }) => {
      const safeAlt = alt.trim().replace(/[[\]]/g, '\\$&');
      return phoneFrame ? `![${safeAlt}](${src} "phone")` : `![${safeAlt}](${src})`;
    })
    .join(phoneFrame ? ' ' : '\n\n');
}
