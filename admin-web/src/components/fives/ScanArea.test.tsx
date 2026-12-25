/** Unit test for ScanArea.tsx: an area's page opened by its label, or by its code where no camera can read one. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FiveSZone } from '../../types/fiveS.types';
import type { Area } from './areas';
import ScanArea from './ScanArea';
import { zoneUrl } from './zoneLink';

const area = (code: string, name: string): Area => ({ planId: 'p1', zone: { id: `z-${code}`, code, name } as FiveSZone });
const AREAS = [area('A05', 'Tool room'), area('A06', 'Tea room'), area('B01', 'Goods in')];

const Address = () => <span data-testid="address">{useLocation().pathname}</span>;
const open = () =>
  render(
    <MemoryRouter initialEntries={['/fives']}>
      <ScanArea areas={AREAS} onClose={() => undefined} />
      <Address />
    </MemoryRouter>,
  );
const address = () => screen.getByTestId('address').textContent;
const type = (text: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });

describe('without a camera that reads codes', () => {
  it('says how else, and opens the area whose code is typed', () => {
    open();
    expect(screen.getByRole('status').textContent).toMatch(/cannot read a QR/);
    type('a05');
    fireEvent.submit(screen.getByRole('textbox').closest('form')!);
    expect(address()).toBe('/zone/p1/z-A05');
  });

  it('offers every area a part of a name could mean', () => {
    open();
    type('room');
    fireEvent.click(screen.getByRole('button', { name: 'A06 · Tea room' }));
    expect(address()).toBe('/zone/p1/z-A06');
  });

  it('says so when nothing is called that', () => {
    open();
    type('roof');
    expect(screen.getByText('No area is called "roof".')).toBeTruthy();
    fireEvent.submit(screen.getByRole('textbox').closest('form')!);
    expect(address()).toBe('/fives');
  });
});

describe('with a camera', () => {
  const stop = vi.fn();
  const detect = vi.fn();
  const getUserMedia = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    stop.mockReset();
    detect.mockReset().mockResolvedValue([]);
    getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [{ stop }] });
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        detect = detect;
      },
    );
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });
  const looks = (times: number) => act(async () => void (await vi.advanceTimersByTimeAsync(times * 250)));

  it("looks until an area's label is seen, opens it, and lets the camera go", async () => {
    const { unmount } = open();
    await looks(2);
    expect(address()).toBe('/fives');

    detect.mockResolvedValue([{ rawValue: zoneUrl('https://app.example', 'p1', 'z-B01') }]);
    await looks(2);
    expect(address()).toBe('/zone/p1/z-B01');

    unmount();
    expect(stop).toHaveBeenCalled();
  });

  it('never follows a code that is no label of ours, and goes on looking', async () => {
    detect.mockResolvedValue([{ rawValue: 'https://elsewhere.example/pay' }]);
    open();
    await looks(1);
    expect(screen.getByRole('status').textContent).toBe('That QR is not on one of your 5S areas.');
    expect(address()).toBe('/fives');

    detect.mockResolvedValue([{ rawValue: zoneUrl('https://app.example', 'p1', 'z-A06') }]);
    await looks(2);
    expect(address()).toBe('/zone/p1/z-A06');
  });

  it('falls back to the code when the camera is refused', async () => {
    getUserMedia.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    open();
    await looks(1);
    expect(screen.getByRole('status').textContent).toMatch(/could not be opened/);
    type('B01');
    fireEvent.click(screen.getByRole('button', { name: 'B01 · Goods in' }));
    expect(address()).toBe('/zone/p1/z-B01');
  });
});
