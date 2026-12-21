import { describe, expect, it } from 'vitest';

import {
  applyEdit,
  buildImageMarkdown,
  insertBlock,
  prefixLines,
  wrapSelection,
} from './markdown-edits';

describe('wrapSelection', () => {
  it('wraps the selected words and keeps them selected', () => {
    const value = 'a big day';
    const edit = wrapSelection(value, 2, 5, { before: '**', after: '**', placeholder: 'bold' });

    const next = applyEdit(value, edit);
    expect(next).toBe('a **big** day');
    expect(next.slice(edit.selectionStart, edit.selectionEnd)).toBe('big');
  });

  it('inserts the placeholder, selected, when nothing is selected', () => {
    const edit = wrapSelection('', 0, 0, { before: '**', after: '**', placeholder: 'bold' });

    expect(edit.text).toBe('**bold**');
    expect(edit.text.slice(edit.selectionStart, edit.selectionEnd)).toBe('bold');
  });

  it('can leave part of the closing text selected, such as a link URL', () => {
    const value = 'read more';
    const edit = wrapSelection(value, 0, 9, {
      before: '[',
      after: '](https://)',
      placeholder: 'text',
      selectInAfter: [2, 10],
    });

    const next = applyEdit(value, edit);
    expect(next).toBe('[read more](https://)');
    expect(next.slice(edit.selectionStart, edit.selectionEnd)).toBe('https://');
  });
});

describe('prefixLines', () => {
  it('prefixes every line the selection touches, from the line start', () => {
    const value = 'intro\none\ntwo\nend';
    const edit = prefixLines(value, 8, 11, { prefix: '- ', placeholder: 'item' });

    expect(applyEdit(value, edit)).toBe('intro\n- one\n- two\nend');
  });

  it('adds a selected placeholder on an empty line', () => {
    const value = 'intro\n';
    const edit = prefixLines(value, 6, 6, { prefix: '## ', placeholder: 'Heading' });

    const next = applyEdit(value, edit);
    expect(next).toBe('intro\n## Heading');
    expect(next.slice(edit.selectionStart, edit.selectionEnd)).toBe('Heading');
  });
});

describe('insertBlock', () => {
  it('separates the block from text on both sides with blank lines', () => {
    const value = 'beforeafter';
    const edit = insertBlock(value, 6, 6, '![a](/x.webp)');

    const next = applyEdit(value, edit);
    expect(next).toBe('before\n\n![a](/x.webp)\n\nafter');
    expect(next.slice(0, edit.selectionStart)).toBe('before\n\n![a](/x.webp)');
  });

  it('adds no blank lines at the edges or where they already are', () => {
    expect(applyEdit('', insertBlock('', 0, 0, 'X'))).toBe('X');
    expect(applyEdit('a\n\n\n\nb', insertBlock('a\n\n\n\nb', 3, 3, 'X'))).toBe('a\n\nX\n\nb');
    expect(applyEdit('a\nb', insertBlock('a\nb', 2, 2, 'X'))).toBe('a\n\nX\n\nb');
  });
});

describe('buildImageMarkdown', () => {
  it('marks phone-framed images with the title and puts them on one line', () => {
    expect(
      buildImageMarkdown(
        [
          { src: '/images/a.webp', alt: 'One' },
          { src: '/images/b.webp', alt: 'Two' },
        ],
        true
      )
    ).toBe('![One](/images/a.webp "phone") ![Two](/images/b.webp "phone")');
  });

  it('writes plain images as separate paragraphs', () => {
    expect(
      buildImageMarkdown(
        [
          { src: '/images/a.webp', alt: 'One' },
          { src: '/images/b.webp', alt: '' },
        ],
        false
      )
    ).toBe('![One](/images/a.webp)\n\n![](/images/b.webp)');
  });

  it('escapes brackets in the alt text', () => {
    expect(buildImageMarkdown([{ src: '/a.png', alt: 'the [Play] button' }], false)).toBe(
      '![the \\[Play\\] button](/a.png)'
    );
  });
});
