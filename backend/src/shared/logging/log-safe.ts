/**
 * What the server may write to its log.
 *
 * A log is read by whoever runs the server, copied into chats when something breaks, and kept in places the database's
 * permissions do not reach. So it says which request, by whom (an id) and how it ended - never what people wrote: a
 * day's work, a salary, a reason for leave. Who changed what is the audit trail's job (audit/), which each
 * organization reads for itself. Used by LoggingInterceptor, HttpExceptionFilter, the alerts and the mailer.
 */
import { randomUUID } from 'crypto';

/** Path segments whose next one is a secret: /auth/invitations/token/<token>, /reset-password/<token>, /confirm-email/<token>. */
const BEFORE_A_SECRET = new Set(['token', 'reset-password', 'confirm-email']);

/** A path with its one-time tokens masked: whoever reads the log could otherwise accept the invitation. */
export const safePath = (path: string) =>
  path
    .split('/')
    .map((part, index, parts) => (part && BEFORE_A_SECRET.has(parts[index - 1]) ? '***' : part))
    .join('/');

/** The address of a request: tokens masked, and of the query only the names, since a search is somebody's words. */
export const safeUrl = (url: string) => {
  const [path, query] = String(url ?? '').split('?', 2);
  if (!query) return safePath(path);
  const names = [...new Set(query.split('&').map((pair) => pair.split('=')[0]).filter(Boolean))];
  return `${safePath(path)}?${names.join('&')}`;
};

/** Which fields a body had. Enough to see what a client sent; nothing of what it said. */
export const bodyFields = (body: unknown): string[] =>
  body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body).slice(0, 40) : [];

/** "bat@example.mn" as "b***@example.mn": enough to recognise a delivery problem, not a list of addresses. */
export const maskEmail = (email: string) => {
  const at = String(email ?? '').lastIndexOf('@');
  return at > 0 ? `${email[0]}***${email.slice(at)}` : '***';
};

/** The caller's request id if it is a plain one, otherwise a new one: a header must not write lines into the log. */
export const requestIdFrom = (header: unknown) => {
  const given = Array.isArray(header) ? header[0] : header;
  const id = typeof given === 'string' ? given.trim() : '';
  return /^[\w.:-]{1,100}$/.test(id) ? id : randomUUID();
};
