/**
 * API client for the pay structure (PLAN_V2 M9): /pay/bands (HR), /pay/mine (backend operations/pay.controller.ts).
 * The demo workspace has no pay data at all, on purpose: pay figures are not something to show as a demo.
 */
import { get, isDemoMode, put } from './api';

export interface PayBand {
  kind: 'q' | 'grade';
  key: string;
  min: number;
  mid: number;
  max: number;
  components: Partial<Record<'base' | 'performance' | 'skill' | 'responsibility' | 'project' | 'other', number>>;
}

export const payService = {
  all: (): Promise<{ currency: string; bands: PayBand[] }> =>
    isDemoMode() ? Promise.resolve({ currency: 'MNT', bands: [] }) : get('/pay/bands'),
  setBand: (band: PayBand): Promise<{ currency: string; bands: PayBand[] }> => put('/pay/bands', band),
  mine: (): Promise<{ currency: string; qLevel: number | null; gradeBand: string | null; bands: PayBand[] }> =>
    isDemoMode() ? Promise.resolve({ currency: 'MNT', qLevel: null, gradeBand: null, bands: [] }) : get('/pay/mine'),
};
