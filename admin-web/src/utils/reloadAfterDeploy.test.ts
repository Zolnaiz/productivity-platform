/** Unit test for reloadAfterDeploy.ts. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reloadAfterDeploy } from './reloadAfterDeploy';

const missingFile = async () => {
  window.dispatchEvent(new Event('vite:preloadError'));
  await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('reloadAfterDeploy', () => {
  const reload = vi.fn();
  let stop: () => void;

  beforeEach(() => {
    sessionStorage.clear();
    reload.mockClear();
    stop = reloadAfterDeploy(reload);
  });

  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
  });

  it('loads the new build when a page file is gone, and does not go round in circles', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true })));
    await missingFile();
    await missingFile();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('stays where it is while the server does not answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    await missingFile();
    expect(reload).not.toHaveBeenCalled();
  });
});
