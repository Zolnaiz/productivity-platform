/**
 * What may leave this server for Sentry (errors) and PostHog (which screens are used), as pure rules;
 * TelemetryService sends.
 *
 * The web and phone apps report to this server, never to those services themselves, so an employee's address and
 * device stay here and the keys live in one place. What goes on is built field by field from the lists below:
 *   - errors: the class, where in our code, the route or screen (ids as ":id"), the version. Never the message,
 *     which quotes whatever a database or a parser was given.
 *   - usage: the screen, the version, and a random id the app makes anew each time it is opened. Never who.
 */
import { randomUUID } from 'crypto';
import { safePath } from '../logging/log-safe';

export type ClientPlatform = 'web' | 'phone';

export interface ErrorReport {
  platform: 'server' | ClientPlatform;
  /** The class of what was thrown (errorName). */
  type: string;
  /** Where it happened, in words that hold no data: "500 PATCH /api/tasks/:id", "/projects/:id/plan". */
  where: string;
  stack?: string;
  version?: string;
  /** Finds the full story in this server's own log. */
  requestId?: string;
}

export interface ScreenView {
  platform: ClientPlatform;
  screen: string;
  /** Random, one per opening of the app. */
  visit: string;
  version?: string;
}

/** Sentry keeps at most this many frames of a stack. */
const MAX_FRAMES = 50;

/** A word of a path that names a page; anything else in one (an id, a token) is a value. */
const PAGE_WORD = /^[a-z][a-z-]{0,30}$/;

/** A screen's address with everything but page names replaced: "/projects/3f…/plan?q=x" is "/projects/:id/plan". */
export const screenOf = (path: string) =>
  safePath(path.split(/[?#]/)[0])
    .split('/')
    .slice(0, 6)
    .map((part) => (part === '' || PAGE_WORD.test(part) ? part : ':id'))
    .join('/') || '/';

/** The part of a file's address that is ours: no host, no query, no folder of the computer it was built on. */
const fileOf = (address: string) => {
  const path = address.replace(/^file:\/\//, '').replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0].replace(/\\/g, '/');
  if (/^(node|package|dart):/.test(path)) return path;
  const known = /(?:^|\/)((?:node_modules|dist|src|assets)\/.*)$/.exec(path);
  return known ? known[1] : path.slice(path.lastIndexOf('/') + 1);
};

/** One line of a stack: Node and Chrome "at f (file:1:2)", Firefox and Safari "f@file:1:2", Dart "#0  f (file:1:2)". */
const FRAME_LINES = [
  /^\s*at (?:async )?(?:(.+?) \()?((?:[a-z]+:|\/|[A-Z]:\\)[^\s()]*?):(\d+):(\d+)\)?$/,
  /^([^@\s]*)@(\S+?):(\d+):(\d+)$/,
  /^#\d+\s+(.+?) \((\S+?):(\d+)(?::(\d+))?\)$/,
];

/**
 * The frames of a stack, oldest first as Sentry wants them. Lines that are not frames are dropped: the first ones
 * hold the message.
 */
export const framesOf = (stack = '') =>
  stack
    .split('\n')
    .flatMap((line) => {
      const match = FRAME_LINES.map((pattern) => pattern.exec(line.trimEnd())).find(Boolean);
      if (!match) return [];
      const filename = fileOf(match[2]);
      return [
        {
          function: (match[1] || '?').slice(0, 100),
          filename,
          lineno: Number(match[3]),
          ...(match[4] ? { colno: Number(match[4]) } : {}),
          in_app: !/^node:|^dart:|node_modules\/|^package:(?!productivity_mobile\/)/.test(filename),
        },
      ];
    })
    .slice(0, MAX_FRAMES)
    .reverse();

export interface SentryTarget {
  url: string;
  key: string;
}

/** Where a DSN ("https://key@host/project") says to send; null when it is not one. */
export const sentryTarget = (dsn: string): SentryTarget | null => {
  const match = /^(https?):\/\/([0-9a-z]+)(?::[0-9a-z]+)?@([^/\s]+)((?:\/[^/\s]+)*)\/(\d+)$/i.exec(dsn);
  return match ? { url: `${match[1]}://${match[3]}${match[4]}/api/${match[5]}/envelope/`, key: match[2] } : null;
};

/** The three lines Sentry's envelope endpoint reads: the envelope, the item, the event. */
export const sentryEnvelope = (report: ErrorReport, server: string, now = new Date()) => {
  const eventId = randomUUID().replace(/-/g, '');
  const frames = framesOf(report.stack);
  const event = {
    event_id: eventId,
    timestamp: now.toISOString(),
    platform: report.platform === 'phone' ? 'other' : report.platform === 'web' ? 'javascript' : 'node',
    level: 'error',
    server_name: server,
    ...(report.version ? { release: `${report.platform}@${report.version}` } : {}),
    tags: { app: report.platform, ...(report.requestId ? { request_id: report.requestId } : {}) },
    exception: {
      values: [{ type: report.type, value: report.where, ...(frames.length ? { stacktrace: { frames } } : {}) }],
    },
  };
  return [{ event_id: eventId, sent_at: now.toISOString() }, { type: 'event' }, event].map((line) => JSON.stringify(line)).join('\n');
};

/**
 * One screen opened, in the names PostHog's own web and mobile reports read. No person profile is made, and the
 * place is not guessed from an address, which would be this server's anyway.
 */
export const postHogEvent = (view: ScreenView, apiKey: string, server: string, now = new Date()) => {
  const screen = screenOf(view.screen);
  return {
    api_key: apiKey,
    event: view.platform === 'web' ? '$pageview' : '$screen',
    distinct_id: view.visit,
    timestamp: now.toISOString(),
    properties: {
      ...(view.platform === 'web' ? { $current_url: `https://${server}${screen}`, $pathname: screen } : { $screen_name: screen }),
      $session_id: view.visit,
      app: view.platform,
      app_version: view.version,
      $process_person_profile: false,
      $geoip_disable: true,
    },
  };
};
