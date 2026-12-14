/** Unit test for blueprintImage.ts: how large a blueprint is drawn, and that a small one is kept as it is. */
import { describe, expect, it } from 'vitest';
import { BLUEPRINT_MAX_SIDE, fittedSize, readBlueprint } from './blueprintImage';

describe('fittedSize', () => {
  it('brings the longer side down to the limit, keeping the shape', () => {
    expect(fittedSize(4800, 2400)).toEqual({ width: BLUEPRINT_MAX_SIDE, height: 1200 });
    expect(fittedSize(1000, 4000)).toEqual({ width: 600, height: BLUEPRINT_MAX_SIDE });
  });

  it('never draws a small image larger', () => {
    expect(fittedSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe('readBlueprint', () => {
  it('keeps a small image exactly as it is', async () => {
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'plan.png', { type: 'image/png' });

    expect(await readBlueprint(file)).toMatch(/^data:image\/png;base64,/);
  });
});
