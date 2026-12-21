import { revalidatePath, revalidateTag } from 'next/cache';

import { SUPPORTED_LOCALES } from '@/config';
import { describe, expect, it } from 'vitest';

import { revalidateMemberArticlePages } from './revalidate';

describe('revalidateMemberArticlePages', () => {
  it('purges the detail page of the slug in every locale', () => {
    revalidateMemberArticlePages('0123456789abcdef');

    for (const locale of SUPPORTED_LOCALES) {
      expect(revalidatePath).toHaveBeenCalledWith(`/${locale}/articles/0123456789abcdef`);
    }
    expect(revalidatePath).toHaveBeenCalledTimes(SUPPORTED_LOCALES.length);
  });

  it('leaves the editorial list cache tag alone, since member articles are never listed there', () => {
    revalidateMemberArticlePages('0123456789abcdef');

    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
