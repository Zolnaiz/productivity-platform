import { useCallback, useRef, useState } from 'react';

/**
 * Lets a form be sent once at a time: a second press while the first is still on its way does nothing.
 *
 * On a slow connection a double press recorded an expense twice and spent development credits twice. The ref stops the
 * second press before React has drawn the button disabled; `sending` is for drawing it.
 */
export const useOneSend = () => {
  const running = useRef(false);
  const [sending, setSending] = useState(false);

  const sendOnce = useCallback(async (send: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    setSending(true);
    try {
      await send();
    } finally {
      running.current = false;
      setSending(false);
    }
  }, []);

  return { sending, sendOnce };
};
