import { StrictMode, useState } from 'react';

import { NavigationGuardProvider } from 'next-navigation-guard';
import {
  AppRouterContext,
  type AppRouterInstance,
} from 'next/dist/shared/lib/app-router-context.shared-runtime';

import { UnsavedChangesDialog } from '@/app/_components/UnsavedChangesDialog';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useUnsavedChanges } from './useUnsavedChanges';

/**
 * Runs the real `next-navigation-guard` (with our patch); every other test of
 * a guarded form mocks the library away. The App Router's `Link` navigates
 * from its click handler without going through `AppRouterContext`, so the
 * library's capture-phase click listener on `document` is the only thing that
 * can stop it.
 */

const router = {
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
} as unknown as AppRouterInstance;

/** Reached only when nothing stopped the click before React saw it. */
const onLinkNavigate = vi.fn();

/**
 * Stands in for the App Router's `Link`, which cannot be loaded outside a
 * Next.js build (it needs the bundled `react-server-dom-webpack`). Like the
 * original, it cancels the browser's navigation and does its own.
 */
function Link({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onLinkNavigate(href);
      }}
    >
      {children}
    </a>
  );
}

function Form() {
  const [title, setTitle] = useState('');
  const { isBlocking, confirm, cancel } = useUnsavedChanges({ isDirty: title !== '' });

  return (
    <>
      <input aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
      <UnsavedChangesDialog open={isBlocking} onConfirm={confirm} onCancel={cancel} />
    </>
  );
}

function renderForm() {
  return render(
    <AppRouterContext.Provider value={router}>
      <NavigationGuardProvider>
        <Link href="/en/chunks">Chunks</Link>
        <Form />
      </NavigationGuardProvider>
    </AppRouterContext.Provider>,
    // What `reactStrictMode` does to the app under `next dev`: every effect is
    // set up, cleaned up and set up again on mount.
    { wrapper: StrictMode }
  );
}

const typeTitle = () =>
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Draft' } });
const clickLink = () => fireEvent.click(screen.getByRole('link', { name: 'Chunks' }));

describe('leaving a form through a link', () => {
  beforeEach(() => {
    // The library navigates through this global once the user confirms.
    vi.stubGlobal('next', { router });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks first when there are unsaved changes, and stays on "Stay"', async () => {
    renderForm();
    typeTitle();
    clickLink();

    fireEvent.click(await screen.findByRole('button', { name: 'Stay' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByLabelText('Title')).toHaveValue('Draft');
    expect(onLinkNavigate).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('follows the link on "Leave"', async () => {
    renderForm();
    typeTitle();
    clickLink();

    fireEvent.click(await screen.findByRole('button', { name: 'Leave' }));

    await waitFor(() => expect(router.push).toHaveBeenCalledExactlyOnceWith('/en/chunks'));
  });

  it('asks again after "Stay"', async () => {
    renderForm();
    typeTitle();
    clickLink();
    fireEvent.click(await screen.findByRole('button', { name: 'Stay' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    clickLink();

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('does not ask when nothing was changed', () => {
    renderForm();
    clickLink();

    expect(onLinkNavigate).toHaveBeenCalledExactlyOnceWith('/en/chunks');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
