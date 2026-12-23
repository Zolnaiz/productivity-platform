/** Unit test for ifAllowed.ts: a refused list is empty; a failed one still fails. */
import { describe, expect, it } from 'vitest';
import { ifAllowed } from './ifAllowed';

const answer = (status: number, errorCode?: string) => Promise.reject({ response: { status, data: { errorCode } } });

describe('ifAllowed', () => {
  it('gives the list, and no rows where the reader may not have it', async () => {
    await expect(ifAllowed(Promise.resolve([1, 2]))).resolves.toEqual([1, 2]);
    await expect(ifAllowed(answer(403, 'ACCESS_DENIED'))).resolves.toEqual([]);
    await expect(ifAllowed(answer(403))).resolves.toEqual([]);
  });

  it('still fails when the server is down or cannot be reached: that is not an empty list', async () => {
    await expect(ifAllowed(answer(502))).rejects.toMatchObject({ response: { status: 502 } });
    await expect(ifAllowed(Promise.reject(new Error('Network Error')))).rejects.toThrow('Network Error');
  });
});
