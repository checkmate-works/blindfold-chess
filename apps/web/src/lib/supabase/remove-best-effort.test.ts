import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { removeStorageFolderBestEffort } from './remove-best-effort';

const list = vi.fn();
const remove = vi.fn();
const client = { storage: { from: () => ({ list, remove }) } };
const run = (storageClient: Parameters<typeof removeStorageFolderBestEffort>[0] = client) =>
  removeStorageFolderBestEffort(storageClient, 'bucket', 'folder', 'Clean up', { id: 'x' });

describe('removeStorageFolderBestEffort', () => {
  const warn = vi.spyOn(console, 'warn');

  beforeEach(() => {
    warn.mockReset();
    list
      .mockReset()
      .mockResolvedValue({ data: [{ name: 'a.png' }, { name: 'b.webp' }], error: null });
    remove.mockReset().mockResolvedValue({ error: null });
  });
  afterEach(() => warn.mockReset());

  it('removes every object listed in the folder', async () => {
    await run();
    expect(remove).toHaveBeenCalledWith(['folder/a.png', 'folder/b.webp']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('removes nothing from an empty folder', async () => {
    list.mockResolvedValue({ data: [], error: null });
    await run();
    expect(remove).not.toHaveBeenCalled();
  });

  it('logs an error the listing or the removal returns', async () => {
    list.mockResolvedValueOnce({ data: null, error: { message: 'no list' } });
    await run();
    expect(remove).not.toHaveBeenCalled();
    expect(warn).toHaveBeenLastCalledWith(expect.any(String), { id: 'x', message: 'no list' });

    remove.mockResolvedValue({ error: { message: 'no remove' } });
    await run();
    expect(warn).toHaveBeenLastCalledWith(expect.any(String), { id: 'x', message: 'no remove' });
  });

  it('absorbs a client that fails to be created', async () => {
    await expect(run(Promise.reject(new Error('no key')))).resolves.toBeUndefined();
    expect(warn).toHaveBeenLastCalledWith(expect.any(String), { id: 'x', error: 'no key' });
  });
});
