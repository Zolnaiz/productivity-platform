/** Whether a CSS media query holds now, followed as the window changes. For what CSS alone cannot decide, such as
 * whether something is a dialog or a part of the page. */
import { useSyncExternalStore } from 'react';

export const useMediaQuery = (query: string): boolean =>
  useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', notify);
      return () => list.removeEventListener('change', notify);
    },
    () => window.matchMedia(query).matches,
  );
