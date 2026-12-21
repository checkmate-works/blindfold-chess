import { useState } from 'react';

import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AnnouncementBodyEditor } from './AnnouncementBodyEditor';
import { EDITOR_LABELS } from './__test-support__/editor-labels';

vi.mock('@/app/_components/MarkdownDemoImage', () => ({ MarkdownDemoImage: () => null }));

function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <AnnouncementBodyEditor
      id="announcement-content"
      value={value}
      onChange={setValue}
      label="Content"
      placeholder="Announcement content..."
      labels={EDITOR_LABELS}
    />
  );
}

function textarea() {
  return screen.getByLabelText('Content') as HTMLTextAreaElement;
}

describe('AnnouncementBodyEditor', () => {
  it('previews the body as the public page draws it, while typing', () => {
    render(<Harness />);
    const preview = screen.getByRole('region', { name: 'Live preview' });
    expect(within(preview).getByText('Nothing to preview yet.')).toBeInTheDocument();

    fireEvent.change(textarea(), { target: { value: '## What is new\n\nA **big** day' } });

    expect(within(preview).getByRole('heading', { name: 'What is new' })).toBeInTheDocument();
    expect(within(preview).getByText('big').tagName).toBe('STRONG');
  });

  it('wraps the selected words in bold from the toolbar', () => {
    render(<Harness initial="a big day" />);
    textarea().setSelectionRange(2, 5);

    fireEvent.click(screen.getByRole('button', { name: 'Bold' }));

    expect(textarea()).toHaveValue('a **big** day');
    expect(textarea().selectionStart).toBe(4);
    expect(textarea().selectionEnd).toBe(7);
  });

  it('inserts a phone-framed screenshot picked in the image dialog, and previews it framed', () => {
    render(<Harness initial="Hello" />);
    textarea().setSelectionRange(5, 5);

    fireEvent.click(screen.getByRole('button', { name: 'Image' }));
    const dialog = screen.getByRole('dialog', { name: 'Insert image' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'app-voice-en.webp' }));
    // A tall screenshot: the phone frame is suggested without being asked for.
    expect(within(dialog).getByRole('checkbox', { name: 'Show in a phone frame' })).toBeChecked();
    fireEvent.change(within(dialog).getByLabelText('Alt text: app-voice-en.webp'), {
      target: { value: 'Voice input' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Insert' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(textarea()).toHaveValue(
      'Hello\n\n![Voice input](/images/android-beta/app-voice-en.webp "phone")'
    );
    const preview = screen.getByRole('region', { name: 'Live preview' });
    expect(within(preview).getByRole('img', { name: 'Voice input' })).toHaveClass('border-4');
  });

  it('puts two framed screenshots on one line so they stand side by side', () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole('button', { name: 'Image' }));
    const dialog = screen.getByRole('dialog', { name: 'Insert image' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'app-dojo-en.webp' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'app-voice-en.webp' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Insert' }));

    expect(textarea()).toHaveValue(
      '![](/images/android-beta/app-dojo-en.webp "phone") ![](/images/android-beta/app-voice-en.webp "phone")'
    );
  });

  it('does not suggest the phone frame for a landscape image, and inserts it plain', () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole('button', { name: 'Image' }));
    const dialog = screen.getByRole('dialog', { name: 'Insert image' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'challenge.webp' }));
    expect(
      within(dialog).getByRole('checkbox', { name: 'Show in a phone frame' })
    ).not.toBeChecked();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Insert' }));

    expect(textarea()).toHaveValue('![](/images/challenge.webp)');
  });

  it('accepts a typed path, but not one that is neither a site path nor an https URL', () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole('button', { name: 'Image' }));
    const dialog = screen.getByRole('dialog', { name: 'Insert image' });
    const path = within(dialog).getByLabelText('Or a path or URL');
    fireEvent.change(path, { target: { value: 'images/x.png' } });
    expect(within(dialog).getByRole('button', { name: 'Add' })).toBeDisabled();

    fireEvent.change(path, { target: { value: '/images/x.png' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Insert' }));

    expect(textarea()).toHaveValue('![](/images/x.png)');
  });

  it('shows why a body cannot be drawn instead of crashing, and recovers when it is fixed', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    // next/image throws while rendering for a path without the leading slash.
    render(<Harness initial="![x](images/x.png)" />);

    const preview = screen.getByRole('region', { name: 'Live preview' });
    expect(within(preview).getByText('This cannot be displayed as written:')).toBeInTheDocument();
    expect(textarea()).toHaveValue('![x](images/x.png)');

    fireEvent.change(textarea(), { target: { value: '![x](/images/x.png)' } });

    expect(within(preview).getByRole('img', { name: 'x' })).toBeInTheDocument();
    consoleError.mockRestore();
  });
});
