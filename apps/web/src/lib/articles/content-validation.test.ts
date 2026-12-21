import { describe, expect, it } from 'vitest';

import { MEMBER_ARTICLE_JSON_MAX_BYTES, MEMBER_ARTICLE_TEXT_MAX } from './constants';
import {
  MEMBER_ARTICLE_MAX_DEPTH,
  countCharacters,
  validateMemberArticleContent,
} from './content-validation';

const OWN_IMAGE = 'https://project.supabase.co/storage/v1/object/public/article-images/a/1.webp';
const NO_IMAGES: ReadonlySet<string> = new Set();
const OWN_IMAGES: ReadonlySet<string> = new Set([OWN_IMAGE]);

function doc(...content: unknown[]) {
  return { type: 'doc', content };
}

function paragraph(...content: unknown[]) {
  return { type: 'paragraph', content };
}

function text(value: string, marks?: unknown[]) {
  return marks ? { type: 'text', text: value, marks } : { type: 'text', text: value };
}

function validate(json: unknown, allowedImageUrls: ReadonlySet<string> = NO_IMAGES) {
  return validateMemberArticleContent(json, { allowedImageUrls });
}

describe('validateMemberArticleContent', () => {
  describe('the document', () => {
    it('accepts a document the member editor produces and returns its plain text', () => {
      const json = doc(
        { type: 'heading', attrs: { level: 2 }, content: [text('Opening')] },
        paragraph(text('Play '), text('e4', [{ type: 'bold' }])),
        {
          type: 'bulletList',
          content: [{ type: 'listItem', content: [paragraph(text('Develop'))] }],
        },
        { type: 'horizontalRule' }
      );

      const result = validate(json);

      expect(result).toEqual({ ok: true, doc: json, plainText: 'Opening\nPlay e4\nDevelop' });
    });

    it('accepts an empty document with an empty plain text', () => {
      expect(validate({ type: 'doc' })).toEqual({ ok: true, doc: { type: 'doc' }, plainText: '' });
    });

    it.each([
      ['null', null],
      ['a string', 'doc'],
      ['an array', [doc()]],
      ['a root that is not a doc', { type: 'paragraph', content: [] }],
      ['content that is not an array', { type: 'doc', content: {} }],
    ])('refuses %s as the root', (_label, json) => {
      expect(validate(json)).toEqual({ ok: false });
    });

    it('refuses a doc nested inside the document', () => {
      expect(validate(doc(doc()))).toEqual({ ok: false });
    });

    it('refuses a body over the JSON byte limit, counting UTF-8 bytes', () => {
      // Each "あ" is 3 bytes in UTF-8 but 1 character, so this stays under the
      // text limit while going over the byte limit.
      const big = 'あ'.repeat(Math.ceil(MEMBER_ARTICLE_JSON_MAX_BYTES / 3));
      expect(validate(doc(paragraph(text(big))))).toEqual({ ok: false });
    });

    it('refuses a plain text over the character limit', () => {
      const tooLong = 'a'.repeat(MEMBER_ARTICLE_TEXT_MAX + 1);
      expect(validate(doc(paragraph(text(tooLong))))).toEqual({ ok: false });
    });

    it('accepts a plain text exactly at the character limit', () => {
      const atLimit = 'a'.repeat(MEMBER_ARTICLE_TEXT_MAX);
      expect(validate(doc(paragraph(text(atLimit)))).ok).toBe(true);
    });

    it('refuses nesting deeper than the depth limit', () => {
      // doc (1) > blockquote × n > paragraph > text
      const nest = (levels: number): unknown =>
        levels === 0 ? paragraph(text('x')) : { type: 'blockquote', content: [nest(levels - 1)] };

      // doc + (max - 3) blockquotes + paragraph + text = max levels
      expect(validate(doc(nest(MEMBER_ARTICLE_MAX_DEPTH - 3))).ok).toBe(true);
      expect(validate(doc(nest(MEMBER_ARTICLE_MAX_DEPTH - 2)))).toEqual({ ok: false });
    });
  });

  describe('nodes and marks', () => {
    it.each(['table', 'script', 'iframe', 'mention'])('refuses the node type %s', (type) => {
      expect(validate(doc({ type, content: [text('x')] }))).toEqual({ ok: false });
    });

    it('refuses a node without a string type', () => {
      expect(validate(doc({ content: [text('x')] }))).toEqual({ ok: false });
    });

    it('refuses a text node whose text is not a string', () => {
      expect(validate(doc(paragraph({ type: 'text', text: 42 })))).toEqual({ ok: false });
    });

    it.each(['underline', 'highlight', 'textStyle'])('refuses the mark %s', (type) => {
      expect(validate(doc(paragraph(text('x', [{ type }]))))).toEqual({ ok: false });
    });

    it('refuses attrs that are not an object', () => {
      expect(validate(doc({ type: 'paragraph', attrs: 'x', content: [] }))).toEqual({ ok: false });
    });

    it('keeps attribute keys it does not know instead of refusing them', () => {
      const json = doc({ type: 'paragraph', attrs: { textAlign: 'left' }, content: [text('x')] });
      expect(validate(json)).toMatchObject({ ok: true, doc: json });
    });

    it.each([[1], [4], ['2'], [undefined]])('refuses a heading of level %s', (level) => {
      expect(validate(doc({ type: 'heading', attrs: { level }, content: [text('x')] }))).toEqual({
        ok: false,
      });
    });

    it('accepts a level 3 heading, codeBlock, orderedList and hardBreak', () => {
      const json = doc(
        { type: 'heading', attrs: { level: 3 }, content: [text('x')] },
        { type: 'codeBlock', content: [text('1. e4')] },
        {
          type: 'orderedList',
          content: [{ type: 'listItem', content: [paragraph(text('a'), { type: 'hardBreak' })] }],
        }
      );
      expect(validate(json).ok).toBe(true);
    });
  });

  describe('links', () => {
    it.each(['https://example.com/a', 'http://example.com', '/en/articles/x'])(
      'accepts a link to %s',
      (href) => {
        expect(validate(doc(paragraph(text('x', [{ type: 'link', attrs: { href } }])))).ok).toBe(
          true
        );
      }
    );

    it.each([['javascript:alert(1)'], ['data:text/html,x'], ['//evil.example'], ['']])(
      'refuses a link to %s',
      (href) => {
        expect(validate(doc(paragraph(text('x', [{ type: 'link', attrs: { href } }]))))).toEqual({
          ok: false,
        });
      }
    );

    it('refuses a link without an href', () => {
      expect(validate(doc(paragraph(text('x', [{ type: 'link' }]))))).toEqual({ ok: false });
    });
  });

  describe('images', () => {
    it("accepts an image whose src is one of the article's own uploads", () => {
      const json = doc({ type: 'image', attrs: { src: OWN_IMAGE, size: 'small', align: 'left' } });
      expect(validate(json, OWN_IMAGES).ok).toBe(true);
    });

    it('accepts an image without size or align, as Tiptap leaves them unset', () => {
      const json = doc({ type: 'image', attrs: { src: OWN_IMAGE, size: null, align: undefined } });
      expect(validate(json, OWN_IMAGES).ok).toBe(true);
    });

    it('refuses an image hosted anywhere else, because next/image loads src as is', () => {
      const json = doc({ type: 'image', attrs: { src: 'https://evil.example/x.png' } });
      expect(validate(json, OWN_IMAGES)).toEqual({ ok: false });
    });

    it('refuses any image when the article has no uploads', () => {
      expect(validate(doc({ type: 'image', attrs: { src: OWN_IMAGE } }))).toEqual({ ok: false });
    });

    it.each([[{ src: OWN_IMAGE, size: 'huge' }], [{ src: OWN_IMAGE, align: 'justify' }], [{}]])(
      'refuses image attrs %j',
      (attrs) => {
        expect(validate(doc({ type: 'image', attrs }), OWN_IMAGES)).toEqual({ ok: false });
      }
    );
  });

  describe('embeds', () => {
    it('accepts a YouTube embed the URL parser accepts', () => {
      const json = doc({
        type: 'youtube',
        attrs: { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
      });
      expect(validate(json).ok).toBe(true);
    });

    it.each(['https://evil.example/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', ''])(
      'refuses a YouTube embed of %s',
      (src) => {
        expect(validate(doc({ type: 'youtube', attrs: { src } }))).toEqual({ ok: false });
      }
    );

    it('accepts an X embed with a numeric tweet id', () => {
      const json = doc({ type: 'twitterEmbed', attrs: { tweetId: '1234567890', url: null } });
      expect(validate(json).ok).toBe(true);
    });

    it('accepts an X embed with no id and an absolute https url', () => {
      const json = doc({
        type: 'twitterEmbed',
        attrs: { tweetId: null, url: 'https://x.com/user/status/1' },
      });
      expect(validate(json).ok).toBe(true);
    });

    it.each([
      [{ tweetId: 'abc' }],
      [{ tweetId: '1'.repeat(26) }],
      [{ tweetId: null, url: 'javascript:alert(1)' }],
      [{ tweetId: null, url: '/relative' }],
      [{}],
    ])('refuses X embed attrs %j', (attrs) => {
      expect(validate(doc({ type: 'twitterEmbed', attrs }))).toEqual({ ok: false });
    });
  });
});

describe('countCharacters', () => {
  it('counts an emoji outside the BMP once, not as two UTF-16 units', () => {
    expect(countCharacters('a😀b')).toBe(3);
  });
});
