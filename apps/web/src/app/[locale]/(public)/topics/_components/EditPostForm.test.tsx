import { act, fireEvent, render, screen } from '@testing-library/react';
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

// React resets a form when its action ends, whatever the action answered.
it.each([
  ['set', false],
  ['cleared', true],
])('keeps the text and a spoiler flag just %s when the save is refused', async (_name, initial) => {
  const editPostAction = vi.fn().mockResolvedValue({ error: 'error' });
  render(
    <EditPostForm
      postId="post-1"
      locale="en"
      initialContent="hello"
      initialIsSpoiler={initial}
      enableSpoilerToggle
      editPostAction={editPostAction}
      onSaved={vi.fn()}
      onCancel={vi.fn()}
    />
  );
  const spoilerToggle = screen.getByRole<HTMLInputElement>('checkbox');
  const save = async () => {
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'topics.edit:save' }));
    });
  };
  expect(spoilerToggle.checked).toBe(initial);

  fireEvent.click(spoilerToggle);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'hello again' } });
  await save();
  expect(spoilerToggle.checked).toBe(!initial);

  await save();
  const sent = editPostAction.mock.calls[1][2] as FormData;
  expect(sent.get('content')).toBe('hello again');
  expect(sent.has('isSpoiler')).toBe(!initial);
});
