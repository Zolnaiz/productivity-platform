/**
 * The look of the screen on the wall: always dark, and every size in em, so the page (pages/WallPage.tsx) sets one
 * size from the screen's width and everything on a television or a laptop keeps the same proportions.
 */
export const wallPanel = 'rounded-2xl bg-gray-800 px-[1.3em] py-[1em]';
export const wallField = 'min-h-[2.5em] max-w-full rounded-xl border-2 border-gray-500 bg-gray-900 px-[0.7em] text-white [color-scheme:dark]';
export const wallButton = (kind: 'line' | 'solid' = 'line') =>
  `inline-flex min-h-[2.5em] items-center justify-center gap-[0.5em] rounded-xl border-2 border-blue-400 px-[1em] font-semibold focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-300 disabled:opacity-50 ${
    kind === 'solid' ? 'bg-blue-600 text-white hover:bg-blue-700' : 'text-blue-200 hover:bg-gray-700'
  }`;
