import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MemberArticleForm } from './MemberArticleForm';

const mockCreate = vi.fn();
const mockUpdate = vi.fn();
const mockPublish = vi.fn();
const mockUnpublish = vi.fn();
const mockPush = vi.fn();
const mockRefresh = vi.fn();
const editorProps = vi.fn();

vi.mock('../_actions/createMemberArticle', () => ({
  createMemberArticle: (...args: unknown[]) => mockCreate(...args),
}));
vi.mock('../_actions/updateMemberArticle', () => ({
  updateMemberArticle: (...args: unknown[]) => mockUpdate(...args),
}));
vi.mock('../_actions/publishMemberArticle', () => ({
  publishMemberArticle: (...args: unknown[]) => mockPublish(...args),
}));
vi.mock('../_actions/unpublishMemberArticle', () => ({
  unpublishMemberArticle: (...args: unknown[]) => mockUnpublish(...args),
}));

vi.mock('@/i18n/routing', () => ({
  useRouter: () => ({ push: mockPush, refresh: mockRefresh }),
}));

const MESSAGES: Record<string, string> = {
  'memberArticles.titleLabel': 'Title',
  'memberArticles.titlePlaceholder': 'Title of your article',
  'memberArticles.bodyLabel': 'Body',
  'memberArticles.bodyPlaceholder': 'Write here',
  'memberArticles.saveDraft': 'Save draft',
  'memberArticles.save': 'Save',
  'memberArticles.saving': 'Saving…',
  'memberArticles.saved': 'Saved',
  'memberArticles.publish': 'Publish',
  'memberArticles.unpublish': 'Unpublish',
  'memberArticles.imageAfterFirstSave': 'Images can be added after the first save.',
  'memberArticles.imageUploadFailed': 'The image could not be uploaded.',
  'memberArticles.errors.invalidTitle': 'Enter a title.',
  'memberArticles.errors.generic': 'Something went wrong.',
  'moderation.termsAcceptanceRequired': 'Your agreement to the terms is not on record.',
};

vi.mock('@/i18n/use-safe-translations', () => ({
  useSafeTranslations: (namespace: string) => {
    const t = (key: string) => MESSAGES[`${namespace}.${key}`] ?? `${namespace}.${key}`;
    t.has = (key: string) => `${namespace}.${key}` in MESSAGES;
    return t;
  },
}));

// The real editor needs a browser layout engine; a textarea stands in for it
// and records the props the form hands over.
vi.mock('@/app/admin/articles/_components/TiptapEditor', () => ({
  TiptapEditor: (props: {
    ariaLabel?: string;
    articleId?: string;
    imageUploadEndpoint?: (id: string) => string;
    onImageUploadError?: (message: string) => void;
  }) => {
    editorProps(props);
    return (
      <div>
        <textarea aria-label={props.ariaLabel} />
        <button type="button" onClick={() => props.onImageUploadError?.('raw server message')}>
          fail upload
        </button>
      </div>
    );
  },
}));

function typeTitle(value: string) {
  fireEvent.change(screen.getByLabelText('Title'), { target: { value } });
}

describe('MemberArticleForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('a new article', () => {
    it('says images come after the first save and gives the editor no article to upload to', () => {
      render(<MemberArticleForm locale="en" />);
      expect(screen.getByText('Images can be added after the first save.')).toBeInTheDocument();
      expect(editorProps).toHaveBeenLastCalledWith(
        expect.objectContaining({ articleId: undefined })
      );
    });

    it('creates the draft in the page locale and moves to its edit page', async () => {
      mockCreate.mockResolvedValue({ success: true, id: 'a1' });
      render(<MemberArticleForm locale="ja" />);
      typeTitle('My opening notes');

      fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

      await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/mypage/articles/a1/edit'));
      expect(mockCreate).toHaveBeenCalledWith({
        title: 'My opening notes',
        contentJson: { type: 'doc', content: [] },
        locale: 'ja',
      });
    });

    it('publishes after creating, and saves into the same draft when publishing failed', async () => {
      mockCreate.mockResolvedValue({ success: true, id: 'a1' });
      mockPublish.mockResolvedValueOnce({ error: 'invalidContent' });
      mockUpdate.mockResolvedValue({ success: true });
      mockPublish.mockResolvedValueOnce({ success: true, slug: 's' });
      render(<MemberArticleForm locale="en" />);

      fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
      await waitFor(() => expect(mockPublish).toHaveBeenCalledWith('a1'));
      expect(mockPush).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
      await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/mypage/articles/a1/edit'));
      expect(mockCreate).toHaveBeenCalledTimes(1);
      expect(mockUpdate).toHaveBeenCalledWith('a1', expect.anything());
    });
  });

  describe('an existing article', () => {
    it('uploads images to the member route of the article', () => {
      render(<MemberArticleForm articleId="a1" initialTitle="T" locale="en" />);
      const props = editorProps.mock.lastCall?.[0];
      expect(props.articleId).toBe('a1');
      expect(props.imageUploadEndpoint('a1')).toBe('/api/articles/a1/images');
      expect(
        screen.queryByText('Images can be added after the first save.')
      ).not.toBeInTheDocument();
    });

    it('saves the title and body and says so', async () => {
      mockUpdate.mockResolvedValue({ success: true });
      render(<MemberArticleForm articleId="a1" initialTitle="Old" locale="en" />);
      typeTitle('New');

      fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

      expect(await screen.findByRole('status')).toHaveTextContent('Saved');
      expect(mockUpdate).toHaveBeenCalledWith('a1', {
        title: 'New',
        contentJson: { type: 'doc', content: [] },
      });
      expect(mockRefresh).toHaveBeenCalled();
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('publishes only after the save succeeded, then offers to unpublish', async () => {
      mockUpdate.mockResolvedValue({ success: true });
      mockPublish.mockResolvedValue({ success: true, slug: 'my-article' });
      render(<MemberArticleForm articleId="a1" initialTitle="T" locale="en" />);

      fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

      expect(await screen.findByRole('button', { name: 'Unpublish' })).toBeInTheDocument();
      expect(mockUpdate.mock.invocationCallOrder[0]).toBeLessThan(
        mockPublish.mock.invocationCallOrder[0]
      );
    });

    it('does not publish when the save was refused', async () => {
      mockUpdate.mockResolvedValue({ error: 'invalidTitle' });
      render(<MemberArticleForm articleId="a1" initialTitle="" locale="en" />);

      fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

      expect(await screen.findByText('Enter a title.')).toBeInTheDocument();
      expect(mockPublish).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Publish' })).toBeInTheDocument();
    });

    it('offers unpublish for a published article and turns back to publish after it', async () => {
      mockUnpublish.mockResolvedValue({ success: true });
      render(
        <MemberArticleForm articleId="a1" initialTitle="T" initialStatus="published" locale="en" />
      );
      expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
      // A published article is not a draft, so its save button does not say so.
      expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Unpublish' }));

      expect(await screen.findByRole('button', { name: 'Publish' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save draft' })).toBeInTheDocument();
      expect(mockUnpublish).toHaveBeenCalledWith('a1');
      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });

  describe('errors', () => {
    it('reads a moderation code from the moderation messages', async () => {
      mockUpdate.mockResolvedValue({ success: true });
      mockPublish.mockResolvedValue({ error: 'moderation.termsAcceptanceRequired' });
      render(<MemberArticleForm articleId="a1" initialTitle="T" locale="en" />);

      fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

      expect(
        await screen.findByText('Your agreement to the terms is not on record.')
      ).toBeInTheDocument();
    });

    it('falls back to the generic message for a code it has no message for', async () => {
      mockUpdate.mockResolvedValue({ error: 'somethingNew' });
      render(<MemberArticleForm articleId="a1" initialTitle="T" locale="en" />);

      fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

      expect(await screen.findByText('Something went wrong.')).toBeInTheDocument();
    });

    it('shows the generic message when the action throws', async () => {
      mockUpdate.mockRejectedValue(new Error('network'));
      render(<MemberArticleForm articleId="a1" initialTitle="T" locale="en" />);

      fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

      expect(await screen.findByText('Something went wrong.')).toBeInTheDocument();
    });

    it('shows its own message when an image upload fails', async () => {
      render(<MemberArticleForm articleId="a1" initialTitle="T" locale="en" />);

      fireEvent.click(screen.getByRole('button', { name: 'fail upload' }));

      expect(await screen.findByText('The image could not be uploaded.')).toBeInTheDocument();
      expect(screen.queryByText('raw server message')).not.toBeInTheDocument();
    });
  });
});
