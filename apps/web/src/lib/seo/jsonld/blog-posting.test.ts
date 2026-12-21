import { describe, expect, it } from 'vitest';

import { AUTHOR_NAME, SITE_URL } from './base';
import { type BlogPostData, generateBlogPostingSchema } from './blog-posting';

describe('generateBlogPostingSchema — author', () => {
  const basePost: BlogPostData = {
    title: 'Opening principles',
    description: 'How to start a blindfold game',
    slug: 'opening-principles',
    publishedAt: new Date('2026-12-01T00:00:00Z'),
    locale: 'en',
  };

  const siteOrganization = { '@type': 'Organization', name: AUTHOR_NAME, url: SITE_URL };

  it('credits the site organization for an editorial article (no author given)', () => {
    expect(generateBlogPostingSchema(basePost).author).toEqual(siteOrganization);
  });

  it('credits the site organization when the author is null', () => {
    expect(generateBlogPostingSchema({ ...basePost, author: null }).author).toEqual(
      siteOrganization
    );
  });

  it('credits the member as a Person with their profile URL for a member article', () => {
    const url = `${SITE_URL}/en/u/alice`;
    const schema = generateBlogPostingSchema({ ...basePost, author: { name: 'Alice', url } });

    expect(schema.author).toEqual({ '@type': 'Person', name: 'Alice', url });
  });

  it('omits the url of an anonymous member author rather than emitting null', () => {
    const schema = generateBlogPostingSchema({
      ...basePost,
      author: { name: 'Anonymous', url: null },
    });

    expect(schema.author).toEqual({ '@type': 'Person', name: 'Anonymous' });
    expect(schema.author).not.toHaveProperty('url');
  });

  it('keeps the site organization as publisher even when a member wrote the post', () => {
    const editorial = generateBlogPostingSchema(basePost);
    const member = generateBlogPostingSchema({
      ...basePost,
      author: { name: 'Alice', url: `${SITE_URL}/en/u/alice` },
    });

    expect(member.publisher).toEqual(editorial.publisher);
  });
});
