import { describe, expect, it } from 'vitest';

import { validateMemberArticleContent } from '@/lib/articles/content-validation';

import { articleDocFromBlocks, toEditableArticleBlocks } from './article-draft-blocks';

const text = (value: string) => ({ type: 'text', text: value });

/** Everything the app's editor can write, in the shape the reading conversion sends it back. */
const BLOCKS = [
  { type: 'heading', level: 2, inline: [text('Opening')] },
  {
    type: 'paragraph',
    inline: [
      text('Plain '),
      { type: 'bold', children: [text('bold')] },
      { type: 'bold', children: [{ type: 'italic', children: [text('both')] }] },
      { type: 'strike', children: [text('gone')] },
      { type: 'code', text: 'Nf3' },
      { type: 'link', href: 'https://example.com/a', children: [text('a link')] },
      text('\n'),
      text('second line'),
    ],
  },
  {
    type: 'list',
    ordered: false,
    start: 1,
    items: [
      { inline: [text('one')], children: [] },
      {
        inline: [text('two')],
        children: [
          { type: 'list', ordered: true, start: 3, items: [{ inline: [text('3')], children: [] }] },
        ],
      },
    ],
  },
  { type: 'quote', blocks: [{ type: 'paragraph', inline: [text('quoted')] }] },
  { type: 'rule' },
  { type: 'code', text: 'e4 e5\nNf3' },
  { type: 'heading', level: 3, inline: [] },
  { type: 'paragraph', inline: [] },
];

describe('articleDocFromBlocks', () => {
  it('builds a document the member validation accepts and the editor conversion reads back unchanged', () => {
    const doc = articleDocFromBlocks(BLOCKS);

    expect(validateMemberArticleContent(doc, { allowedImageUrls: new Set() }).ok).toBe(true);
    expect(toEditableArticleBlocks(doc)).toEqual(BLOCKS);
  });

  it('stores a line break inside a text as a hard break', () => {
    expect(articleDocFromBlocks([{ type: 'paragraph', inline: [text('a\nb')] }])).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'a' },
            { type: 'hardBreak' },
            { type: 'text', text: 'b' },
          ],
        },
      ],
    });
  });

  it('gives an empty quote the paragraph the editor needs', () => {
    expect(articleDocFromBlocks([{ type: 'quote', blocks: [] }])).toEqual({
      type: 'doc',
      content: [{ type: 'blockquote', content: [{ type: 'paragraph' }] }],
    });
  });

  it('builds an empty document from no blocks', () => {
    expect(articleDocFromBlocks([])).toEqual({ type: 'doc', content: [] });
  });

  it.each([
    ['an image', [{ type: 'image', alt: '', src: 'https://example.com/a.png' }]],
    [
      'an embed',
      [{ type: 'embed', provider: 'youtube', url: 'https://www.youtube.com/watch?v=x' }],
    ],
    ['a notice of something left out', [{ type: 'omitted', kind: 'image' }]],
    ['a block of an unknown kind', [{ type: 'table', rows: [] }]],
    ['a heading of level 1', [{ type: 'heading', level: 1, inline: [] }]],
    ['a list without items', [{ type: 'list', ordered: false, start: 1, items: [] }]],
    [
      'an ordered list without a start',
      [{ type: 'list', ordered: true, items: [{ inline: [], children: [] }] }],
    ],
    [
      'an inline node of an unknown kind',
      [{ type: 'paragraph', inline: [{ type: 'math', text: 'x' }] }],
    ],
    ['a text that is not a string', [{ type: 'paragraph', inline: [{ type: 'text', text: 1 }] }]],
    [
      'a link without an address',
      [{ type: 'paragraph', inline: [{ type: 'link', children: [] }] }],
    ],
    ['a block that is not an object', ['paragraph']],
    ['something that is not a list of blocks', { type: 'paragraph' }],
  ])('refuses %s', (_label, blocks) => {
    expect(articleDocFromBlocks(blocks)).toBeNull();
  });

  it('refuses blocks nested deeper than a member article may be', () => {
    let blocks: unknown[] = [{ type: 'paragraph', inline: [] }];
    for (let i = 0; i < 12; i += 1) blocks = [{ type: 'quote', blocks }];

    expect(articleDocFromBlocks(blocks)).toBeNull();
  });

  it('leaves an unsafe link to the member validation, which refuses it', () => {
    const doc = articleDocFromBlocks([
      {
        type: 'paragraph',
        inline: [{ type: 'link', href: 'javascript:alert(1)', children: [text('x')] }],
      },
    ]);

    expect(validateMemberArticleContent(doc, { allowedImageUrls: new Set() }).ok).toBe(false);
  });
});

describe('toEditableArticleBlocks', () => {
  const doc = (...content: unknown[]) => ({ type: 'doc', content });
  const paragraph = { type: 'paragraph', content: [{ type: 'text', text: 'a' }] };

  it('reads an article that was never given a body as an empty one', () => {
    expect(toEditableArticleBlocks(null)).toEqual([]);
  });

  it.each([
    ['an image', { type: 'image', attrs: { src: 'https://example.com/a.png' } }],
    ['a video', { type: 'youtube', attrs: { src: 'https://youtu.be/dQw4w9WgXcQ' } }],
    ['an embedded post', { type: 'twitterEmbed', attrs: { tweetId: '1' } }],
    ['a node of an unknown kind', { type: 'table', content: [paragraph] }],
    ['a heading of another level', { type: 'heading', attrs: { level: 4 } }],
    ['a code block with a language', { type: 'codeBlock', attrs: { language: 'ts' } }],
    [
      'a mark of an unknown kind',
      { type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'underline' }] }] },
    ],
    [
      'a list item that does not start with its line',
      { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'bulletList' }] }] },
    ],
    ['an image inside a quote', { type: 'blockquote', content: [{ type: 'image', attrs: {} }] }],
  ])('offers no editor for a body with %s, which a save from the app would lose', (_l, node) => {
    expect(toEditableArticleBlocks(doc(paragraph, node))).toBeNull();
  });

  it('offers no editor for something that is not a document', () => {
    expect(toEditableArticleBlocks('text')).toBeNull();
    expect(toEditableArticleBlocks({ type: 'paragraph' })).toBeNull();
  });

  it("keeps the author's own link targets", () => {
    const linked = {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'site',
          marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
        },
      ],
    };

    expect(toEditableArticleBlocks(doc(linked))).toEqual([
      {
        type: 'paragraph',
        inline: [{ type: 'link', href: 'https://example.com', children: [text('site')] }],
      },
    ]);
  });
});
