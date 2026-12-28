'use client';

import { isPublishedRow } from '../../_lib/is-published-row';
import { updateArticle } from '../_actions/updateArticle';
import type { ArticleEditData, ArticlePublishFields } from '../_lib/types';
import { ArticleForm } from './ArticleForm';

type EditArticleFormProps = {
  id: string;
  defaultValues: ArticleEditData & ArticlePublishFields;
  categories: { id: string; name: string }[];
  labels: React.ComponentProps<typeof ArticleForm>['labels'];
};

export function EditArticleForm({ id, defaultValues, categories, labels }: EditArticleFormProps) {
  const isPublished = isPublishedRow(defaultValues);

  return (
    <ArticleForm
      articleId={id}
      contentFormat={defaultValues.contentFormat}
      isPublished={isPublished}
      defaultValues={{
        slug: defaultValues.slug,
        title: defaultValues.title,
        content: defaultValues.content,
        contentJson: defaultValues.contentJson,
        contentFormat: defaultValues.contentFormat,
        locale: defaultValues.locale,
        excerpt: defaultValues.excerpt,
        description: defaultValues.description,
        categoryId: defaultValues.categoryId,
        icon: defaultValues.icon,
      }}
      categories={categories}
      onSaveDraft={(data) =>
        updateArticle(id, {
          ...data,
          status: isPublished ? 'published' : 'draft',
          pinnedAt: defaultValues.pinnedAt,
          publishedAt: defaultValues.publishedAt,
          excerpt: data.excerpt || null,
          description: data.description || null,
          categoryId: data.categoryId || null,
          icon: data.icon || null,
        })
      }
      labels={labels}
    />
  );
}
