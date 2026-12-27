/**
 * Which reads the server did not answer, kept by the shared request code (api.ts) and shown by NotReadNotice in the
 * page frame. A page that turns a failed read into an empty list would otherwise show "0" or "nothing" as if true.
 */
const unread = new Set<string>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

type Read = { method?: string; url?: string; params?: unknown };
const keyOf = (read: Read) => `${read.url}?${JSON.stringify(read.params ?? {})}`;
const isRead = (read?: Read): read is Read => read?.method?.toLowerCase() === 'get';

/** No answer, or the server's own failure. A refusal (4xx) is an answer: the page decides what it means. */
export const noteFailedRead = (read?: Read, status?: number) => {
  if (!isRead(read) || (status !== undefined && status < 500) || unread.has(keyOf(read))) return;
  unread.add(keyOf(read));
  changed();
};

/** The same read worked later (a page that asks again by itself): the notice goes away without a reload. */
export const noteAnsweredRead = (read?: Read) => {
  if (isRead(read) && unread.delete(keyOf(read))) changed();
};

/** Another page is opened: what the last one could not read is no longer on screen. */
export const forgetUnread = () => {
  if (!unread.size) return;
  unread.clear();
  changed();
};

export const hasUnread = () => unread.size > 0;
export const onUnreadChange = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
