import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { markDraftsChanged, takeDraftsChanged } from '../_lib/changed-drafts';
import { RefreshOnDraftChange } from './RefreshOnDraftChange';

const refresh = vi.fn();
const router = { refresh };
vi.mock('@/i18n/routing', () => ({ useRouter: () => router }));

describe('RefreshOnDraftChange', () => {
  beforeEach(() => {
    refresh.mockClear();
    takeDraftsChanged('puzzle');
    takeDraftsChanged('memory');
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
});
