import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { markDraftsChanged, takeDraftsChanged } from '../_lib/changed-drafts';
import { trackLeavingSave } from '../_lib/leaving-saves';
import { RefreshOnDraftChange } from './RefreshOnDraftChange';

const refresh = vi.fn();
const router = { refresh };
vi.mock('@/i18n/routing', () => ({ useRouter: () => router }));

describe('RefreshOnDraftChange', () => {
  beforeEach(() => {
    refresh.mockClear();
    takeDraftsChanged('puzzle');
    takeDraftsChanged('memory');
    takeDraftsChanged('any');
  });
  afterEach(cleanup);

  it('leaves the page alone while no draft of its kind changed', () => {
    markDraftsChanged('memory');
    render(<RefreshOnDraftChange kind="puzzle" />);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('refreshes once for a change, not on every later visit', () => {
    markDraftsChanged('puzzle');
    render(<RefreshOnDraftChange kind="puzzle" />).unmount();
    render(<RefreshOnDraftChange kind="puzzle" />);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each(['puzzle', 'memory'] as const)(
    'refreshes the list of all drafts for a change to a %s draft',
    (kind) => {
      markDraftsChanged(kind);
      render(<RefreshOnDraftChange kind="any" />);
      expect(refresh).toHaveBeenCalledTimes(1);
    }
  );

  describe('while an editor that was just left is still saving', () => {
    function leaveEditor() {
      let finish = () => {};
      trackLeavingSave(
        'puzzle',
        null,
        new Promise<void>((resolve) => {
          finish = () => {
            markDraftsChanged('puzzle');
            resolve();
          };
        })
      );
      return () => act(async () => finish());
    }

    it('refreshes once the save is through', async () => {
      const finishSave = leaveEditor();
      render(<RefreshOnDraftChange kind="any" />);
      expect(refresh).not.toHaveBeenCalled();
      await finishSave();
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('refreshes when the save was through before the page came up', async () => {
      await leaveEditor()();
      render(<RefreshOnDraftChange kind="any" />);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('does nothing once the page is gone too', async () => {
      const finishSave = leaveEditor();
      render(<RefreshOnDraftChange kind="any" />).unmount();
      await finishSave();
      expect(refresh).not.toHaveBeenCalled();
    });
  });
});
