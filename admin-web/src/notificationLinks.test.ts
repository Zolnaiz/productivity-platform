/** Every address the server puts in a notification must open a page of this app, not fall through to the front page. */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const server = resolve(__dirname, '../../backend/src/operations');
const sources = readdirSync(server).filter((name) => name.endsWith('.ts') && !name.endsWith('.spec.ts'));
const links = new Set(
  sources.flatMap((name) =>
    [...readFileSync(resolve(server, name), 'utf8').matchAll(/\blink: ['"`]\/([a-z/-]+)/g)].map((match) => match[1].replace(/\/$/, '')),
  ),
);
// A page may take the record it opens: "tasks/:taskId?" answers both /tasks and /tasks/<id>.
const pages = new Set([...readFileSync(resolve(__dirname, 'App.tsx'), 'utf8').matchAll(/path="\/?([a-z/-]+?)(?:\/:\w+\?)?"/g)].map((match) => match[1]));

describe('notification links', () => {
  it('all lead to a page', () => {
    expect(links.size).toBeGreaterThan(3);
    expect([...links].filter((link) => !pages.has(link))).toEqual([]);
  });

  it('still open for the directives sent before their link was corrected', () => {
    expect(pages.has('home')).toBe(true);
  });
});
