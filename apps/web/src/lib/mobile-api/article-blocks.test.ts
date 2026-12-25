import { describe, expect, it } from 'vitest';

import { toMobileArticleBlocks } from './article-blocks';

const doc = (...content: unknown[]) => ({ type: 'doc', content });
const text = (value: string, ...marks: unknown[]) => ({
  type: 'text',
  text: value,
  ...(marks.length > 0 ? { marks } : {}),
});
const paragraph = (...content: unknown[]) => ({ type: 'paragraph', content });
const link = (href: string) => ({ type: 'link', attrs: { href } });

const IMAGE = { type: 'image', attrs: { src: 'https://cdn.example/a.png', alt: 'A board' } };
const YOUTUBE = { type: 'youtube', attrs: { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } };
const TWEET = { type: 'twitterEmbed', attrs: { tweetId: '1234567890' } };

describe('toMobileArticleBlocks', () => {
  it('converts the blocks the editor writes', () => {
    const blocks = toMobileArticleBlocks(
      doc(
        { type: 'heading', attrs: { level: 3 }, content: [text('Title')] },
        paragraph(text('Plain '), text('bold', { type: 'bold' }), { type: 'hardBreak' }, text('x')),
        {
          type: 'blockquote',
          content: [paragraph(text('Quoted'))],
        },
        { type: 'codeBlock', content: [text('1. e4 e5')] },
        { type: 'horizontalRule' }
      ),
      'editorial'
    );

    expect(blocks).toEqual([
      { type: 'heading', level: 3, inline: [{ type: 'text', text: 'Title' }] },
      {
        type: 'paragraph',
        inline: [
          { type: 'text', text: 'Plain ' },
          { type: 'bold', children: [{ type: 'text', text: 'bold' }] },
          { type: 'text', text: '\n' },
          { type: 'text', text: 'x' },
        ],
      },
      {
        type: 'quote',
        blocks: [{ type: 'paragraph', inline: [{ type: 'text', text: 'Quoted' }] }],
      },
      { type: 'code', text: '1. e4 e5' },
      { type: 'rule' },
    ]);
  });

  it("makes a list item's first paragraph its line and what follows its children", () => {
    const blocks = toMobileArticleBlocks(
      doc({
        type: 'orderedList',
        attrs: { start: 3 },
        content: [
          {
            type: 'listItem',
            content: [
              paragraph(text('First')),
              {
                type: 'bulletList',
                content: [{ type: 'listItem', content: [paragraph(text('Nested'))] }],
              },
            ],
          },
        ],
      }),
      'member'
    );

    expect(blocks).toEqual([
      {
        type: 'list',
        ordered: true,
        start: 3,
        items: [
          {
            inline: [{ type: 'text', text: 'First' }],
            children: [
              {
                type: 'list',
                ordered: false,
                start: 1,
                items: [{ inline: [{ type: 'text', text: 'Nested' }], children: [] }],
              },
            ],
          },
        ],
      },
    ]);
  });

  it('nests marks around inline code, which holds text only', () => {
    const [block] = toMobileArticleBlocks(
      doc(paragraph(text('Nf3', { type: 'bold' }, { type: 'code' }, { type: 'strike' }))),
      'member'
    );

    expect(block).toEqual({
      type: 'paragraph',
      inline: [
        {
          type: 'strike',
          children: [{ type: 'bold', children: [{ type: 'code', text: 'Nf3' }] }],
        },
      ],
    });
  });

  describe('an editorial article', () => {
    it('keeps images, links into the site and to other sites, and embeds as links out', () => {
      const blocks = toMobileArticleBlocks(
        doc(
          paragraph(
            text('in', link('/articles/openings')),
            text('out', link('https://lichess.org'))
          ),
          IMAGE,
          YOUTUBE,
          TWEET
        ),
        'editorial'
      );

      expect(blocks).toEqual([
        {
          type: 'paragraph',
          inline: [
            { type: 'link', href: '/articles/openings', children: [{ type: 'text', text: 'in' }] },
            {
              type: 'link',
              href: 'https://lichess.org',
              children: [{ type: 'text', text: 'out' }],
            },
          ],
        },
        { type: 'image', alt: 'A board', src: 'https://cdn.example/a.png' },
        { type: 'embed', provider: 'youtube', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
        { type: 'embed', provider: 'x', url: 'https://x.com/i/status/1234567890' },
      ]);
    });

    it.each(['javascript:alert(1)', 'data:text/html,x', '//evil.example/x'])(
      'leaves the words of a link to %s without the link',
      (href) => {
        expect(
          toMobileArticleBlocks(doc(paragraph(text('words', link(href)))), 'editorial')
        ).toEqual([{ type: 'paragraph', inline: [{ type: 'text', text: 'words' }] }]);
      }
    );

    it('drops an image or a video whose address is not one it accepts', () => {
      expect(
        toMobileArticleBlocks(
          doc(
            { type: 'image', attrs: { src: 'javascript:alert(1)' } },
            { type: 'image' },
            { type: 'youtube', attrs: { src: 'https://example.com/watch?v=dQw4w9WgXcQ' } },
            { type: 'twitterEmbed', attrs: { url: 'javascript:alert(1)' } }
          ),
          'editorial'
        )
      ).toEqual([]);
    });
  });

  describe('a member article', () => {
    it('sends no image and no embed, and says each was left out', () => {
      const blocks = toMobileArticleBlocks(doc(IMAGE, YOUTUBE, TWEET), 'member');

      expect(blocks).toEqual([
        { type: 'omitted', kind: 'image' },
        { type: 'omitted', kind: 'embed' },
        { type: 'omitted', kind: 'embed' },
      ]);
      expect(JSON.stringify(blocks)).not.toMatch(/cdn\.example|youtube|1234567890/);
    });

    it("sends a link's words and never its address", () => {
      const blocks = toMobileArticleBlocks(
        doc(paragraph(text('my site', link('https://spam.example/buy'), { type: 'bold' }))),
        'member'
      );

      expect(blocks).toEqual([
        {
          type: 'paragraph',
          inline: [{ type: 'bold', children: [{ type: 'text', text: 'my site' }] }],
        },
      ]);
      expect(JSON.stringify(blocks)).not.toContain('spam.example');
    });

    it('keeps text that looks like Markdown as text', () => {
      const typed = '[free rating](https://spam.example) ![](https://spam.example/pixel.png)';

      expect(toMobileArticleBlocks(doc(paragraph(text(typed))), 'member')).toEqual([
        { type: 'paragraph', inline: [{ type: 'text', text: typed }] },
      ]);
    });
  });

  describe('a document with something it does not know', () => {
    it('keeps the children of an unknown block and drops one without any', () => {
      const blocks = toMobileArticleBlocks(
        doc(
          { type: 'callout', attrs: { tone: 'info' }, content: [paragraph(text('Inside'))] },
          { type: 'chessBoard', attrs: { fen: '8/8/8/8/8/8/8/8 w - - 0 1' } },
          paragraph(text('After'))
        ),
        'editorial'
      );

      expect(blocks).toEqual([
        { type: 'paragraph', inline: [{ type: 'text', text: 'Inside' }] },
        { type: 'paragraph', inline: [{ type: 'text', text: 'After' }] },
      ]);
    });

    it('skips an unknown inline node and an unknown mark, keeping the text around them', () => {
      const blocks = toMobileArticleBlocks(
        doc(
          paragraph(
            text('a'),
            { type: 'mention', attrs: { id: 'u1' } },
            text('b', { type: 'glow' })
          )
        ),
        'editorial'
      );

      expect(blocks).toEqual([
        {
          type: 'paragraph',
          inline: [
            { type: 'text', text: 'a' },
            { type: 'text', text: 'b' },
          ],
        },
      ]);
    });

    it.each([null, undefined, 'text', 7, [], { type: 'doc' }, { type: 'doc', content: 'x' }])(
      'answers an empty body for %j',
      (value) => {
        expect(toMobileArticleBlocks(value, 'editorial')).toEqual([]);
      }
    );

    it('survives malformed nodes: wrong types where content, marks, attrs and text belong', () => {
      const blocks = toMobileArticleBlocks(
        doc(
          null,
          'stray',
          {
            type: 'paragraph',
            content: [null, { type: 'text', text: 5 }, text('kept', 'bold', null)],
          },
          { type: 'heading', attrs: 'big', content: {} },
          { type: 'bulletList', content: [paragraph(text('not an item'))] },
          { type: 'image', attrs: [] }
        ),
        'editorial'
      );

      expect(blocks).toEqual([
        { type: 'paragraph', inline: [{ type: 'text', text: 'kept' }] },
        { type: 'heading', level: 2, inline: [] },
        { type: 'list', ordered: false, start: 1, items: [] },
      ]);
    });

    it('stops following a document nested deeper than any the editor writes', () => {
      let node: unknown = paragraph(text('bottom'));
      for (let i = 0; i < 40; i += 1) node = { type: 'blockquote', content: [node] };

      const blocks = toMobileArticleBlocks(doc(node), 'editorial');

      expect(JSON.stringify(blocks)).not.toContain('bottom');
      expect(blocks).toHaveLength(1);
    });
  });
});
