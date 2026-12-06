import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { EditPostForm } from './EditPostForm';

// Namespace-aware stand-in: the form's own namespace knows only its generic
// `error`, the global translator knows the shared `moderation` messages. The
// rendered text names which translator answered, so the test can tell a
// resolved moderation message from the generic fallback.
vi.mock('@/i18n/use-safe-translations', () => ({
  useSafeTranslations: (namespace?: string) => {
    const known =
      namespace === 'topics.edit'
        ? new Set(['error', 'save', 'saving', 'cancel', 'label'])
        : new Set(['moderation.inappropriateContent', 'moderation.termsAcceptanceRequired']);
    const t = (key: string) => `${namespace ?? 'global'}:${key}`;
    return Object.assign(t, { has: (key: string) => known.has(key) });
  },
}));

function renderForm(error: string) {
  const editPostAction = vi.fn().mockResolvedValue({ error });
  const { container } = render(
    <EditPostForm
      postId="post-1"
      locale="en"
      initialContent="hello"
      initialIsSpoiler={false}
      enableSpoilerToggle={false}
      editPostAction={editPostAction}
      onSaved={vi.fn()}
      onCancel={vi.fn()}
    />
  );
  fireEvent.submit(container.querySelector('form')!);
  return editPostAction;
}

describe('EditPostForm error display', () => {
  it.each(['moderation.inappropriateContent', 'moderation.termsAcceptanceRequired'])(
    'shows the shared moderation message for %s instead of the generic failure',
    async (code) => {
      renderForm(code);
      expect(await screen.findByText(`global:${code}`)).toBeInTheDocument();
      expect(screen.queryByText('topics.edit:error')).not.toBeInTheDocument();
    }
  );

  it('falls back to the generic failure for an unknown code', async () => {
    renderForm('somethingUnexpected');
    expect(await screen.findByText('topics.edit:error')).toBeInTheDocument();
  });
});
