/** Unit test for i18n.ts: translations. */
import { beforeEach, describe, expect, it } from 'vitest';
import i18n, { changeLanguage, languageStorageKey, normalizeLanguage, supportedLanguages } from './index';
import en from './locales/en';
import mn from './locales/mn';

const flatten = (value: unknown, prefix = ''): string[] =>
  typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key))
    : [prefix];

describe('translations', () => {
  it('covers every English key in every other locale', () => {
    const reference = flatten(en).sort();

    expect(flatten(mn).sort()).toEqual(reference);
  });

  it('leaves no key untranslated', () => {
    // Terms both languages genuinely share. Everything else must differ — a
    // repeated English value is almost always a forgotten translation.
    const sharedTerms = [
      'organizations.workspaceId',
      'adminDashboard.workspace',
      // "Demo workspace" is the product's own name for the mode and stays in
      // Latin script in Mongolian copy, as it already does in `auth.openDemo`.
      'auth.demoWorkspace',
      // Only its parts and the separators between them; there is no word in
      // it to translate.
      'actions.assessmentMeta',
      // The keys printed on a keyboard, the same on a Mongolian one.
      'search.shortcut',
      // A name and a date, with nothing between them to translate.
      'ideas.byWhen',
      // Two dates and a dash.
      'weekly.range',
      // Two dates and a dash on a person's work history.
      'org.history.between',
      // The method's name, written the same way in Mongolian.
      'huddle.fiveS',
      'nav.section.quality',
      // "KPI" is the term in Mongolian workplaces too.
      'performance.columns.kpi',
      'performance.kpiTitle',
    ];

    const untranslated = flatten(en)
      .filter((key) => !sharedTerms.includes(key))
      .filter((key) => {
        const read = (source: unknown) =>
          key.split('.').reduce<unknown>((value, part) => (value as Record<string, unknown>)?.[part], source);

        return read(en) === read(mn);
      });

    expect(untranslated).toEqual([]);
  });
});

/*
  Mongolian sentences with English words left in them - "deadline",
  "workspace", "Dashboard" - read as unfinished. Names that are the same in
  both languages, keys on a keyboard and file formats are the exceptions.
*/
describe('Mongolian wording', () => {
  const allowed = new Set([
    'BILZENO', 'Ctrl', 'Shift', 'Delete', 'Space', 'Enter', 'Alt', 'Esc',
    'PDF', 'CSV', 'JSON', 'Excel', 'xlsx', 'SVG', 'QR', 'WCAG', 'Google', 'Play',
    'Kaizen', 'Gemba', 'Claude', 'Anthropic', 'Pomodoro', 'Demo', 'workspace',
    'Sentry', 'PostHog',
  ]);
  const read = (key: string) =>
    key.split('.').reduce<unknown>((value, part) => (value as Record<string, unknown>)?.[part], mn);

  it('leaves no English word inside a Mongolian sentence', () => {
    const mixed = flatten(mn).filter((key) => {
      const text = String(read(key) ?? '').replace(/\{\{\w+\}\}/g, '');
      if (!/[А-Яа-яӨөҮү]/.test(text)) return false;
      const words = text.match(/[A-Za-z][A-Za-z-]{3,}/g) ?? [];
      return words.some((word) => !allowed.has(word.replace(/-$/, '')));
    });

    expect(mixed).toEqual([]);
  });
});

describe('language selection', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('accepts both a locale tag and a short code', () => {
    expect(normalizeLanguage('mn-MN')).toBe('mn');
    expect(normalizeLanguage('en-US')).toBe('en');
    expect(normalizeLanguage('en')).toBe('en');
  });

  it('falls back to Mongolian for anything unsupported', () => {
    expect(normalizeLanguage('fr-FR')).toBe('mn');
    expect(normalizeLanguage(null)).toBe('mn');
    expect(normalizeLanguage('')).toBe('mn');
  });

  it('applies and remembers the chosen language', async () => {
    await changeLanguage('en-US');

    expect(i18n.language).toBe('en');
    expect(localStorage.getItem(languageStorageKey)).toBe('en');
    expect(i18n.t('nav.projects')).toBe(en.nav.projects);

    await changeLanguage('mn-MN');

    expect(i18n.t('nav.projects')).toBe(mn.nav.projects);
  });

  it('offers exactly the languages it can actually render', () => {
    expect([...supportedLanguages].sort()).toEqual(['en', 'mn']);
  });
});

describe('the workspace language', () => {
  it('is what somebody sees until they choose their own', async () => {
    const { default: i18n, applyWorkspaceLanguage, languageStorageKey } = await import('./index');
    localStorage.removeItem(languageStorageKey);
    await i18n.changeLanguage('mn');

    applyWorkspaceLanguage('en-US');

    expect(i18n.language).toBe('en');
  });

  it('never overrides a language somebody chose', async () => {
    const { default: i18n, applyWorkspaceLanguage, changeLanguage, languageStorageKey } = await import('./index');
    await changeLanguage('mn');

    applyWorkspaceLanguage('en-US');

    expect(i18n.language).toBe('mn');
    localStorage.removeItem(languageStorageKey);
  });
});

describe('task sources', () => {
  // The backend's TaskSource enum (operations/entities/task.entity.ts). A
  // source without a label showed its raw key on the task card:
  // "tasks.source.gemba_walk" on every task raised from a Gemba walk.
  const sources = ['five_s_red_tag', 'audit_run', 'five_s_improvement', 'idea', 'gemba_walk'];

  it('names every source a task can come from, in both languages', () => {
    for (const locale of [en, mn]) {
      for (const source of sources) {
        expect(locale.tasks.source).toHaveProperty(source);
      }
    }
  });
});
