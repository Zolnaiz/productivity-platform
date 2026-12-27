/** Unit tests for organization-export.ts: every table is decided on, and names are safe to unpack. */
import { getMetadataArgsStorage } from 'typeorm';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { EXPORTED, exportReadme, fileEntryName, WITHHELD } from './organization-export';

/** Loads every entity file, as the application's own database module does (shared/database/database.module.ts). */
const source = join(__dirname, '..');
const entities = (readdirSync(source, { recursive: true }) as string[]).filter((file) => file.endsWith('.entity.ts'));
entities.forEach((file) => require(join(source, file)));

const tables = getMetadataArgsStorage()
  .tables.filter(({ type, name }) => type === 'regular' && name)
  .map(({ name, target }) => ({ name: name!, target }));

/** The database names of a table's columns, its base class's included. */
const columnsOf = (target: unknown) =>
  getMetadataArgsStorage()
    .columns.filter((column) => typeof target === 'function' && (column.target === target || (target as { prototype: unknown }).prototype instanceof (column.target as never)))
    .map((column) => column.options.name ?? column.propertyName);

describe('what an export holds', () => {
  it('decides on every table: a new one goes in EXPORTED or, with the reason, in WITHHELD', () => {
    expect(tables.length).toBeGreaterThan(40);
    expect(tables.map(({ name }) => name).sort()).toEqual([...Object.keys(EXPORTED), ...Object.keys(WITHHELD)].sort());
  });

  it('withholds only columns that exist, so that a renamed one does not slip out', () => {
    const unknown = Object.entries(EXPORTED).flatMap(([table, { without = [] }]) => {
      const columns = columnsOf(tables.find(({ name }) => name === table)!.target);
      return without.filter((column) => !columns.includes(column)).map((column) => `${table}.${column}`);
    });
    expect(unknown).toEqual([]);
  });

  it('lets no secret-looking column through', () => {
    const secrets = Object.keys(EXPORTED).flatMap((table) =>
      columnsOf(tables.find(({ name }) => name === table)!.target)
        .filter((column) => /password|token|secret|storage_key/i.test(column) && !EXPORTED[table].without?.includes(column))
        .map((column) => `${table}.${column}`),
    );
    expect(secrets).toEqual([]);
  });

  it('can keep every exported row to one organization', () => {
    const unscoped = Object.keys(EXPORTED).filter((table) => !columnsOf(tables.find(({ name }) => name === table)!.target).includes('organization_id'));
    expect(unscoped).toEqual(['organizations']);
  });
});

describe('file names', () => {
  it('cannot leave the folder it is unpacked into, and keeps the extension', () => {
    expect(fileEntryName('id', '../..\\evil:name?.pdf')).toBe('files/id-.._.._evil_name_.pdf');
    expect(fileEntryName('id', `${'a'.repeat(300)}.jpg`)).toMatch(/^files\/id-a+\.jpg$/);
    expect(fileEntryName('id', '...')).toBe('files/id-file');
  });

  it('says in both languages what is left out', () => {
    const readme = exportReadme('МБҮТ', '2026-12-28');
    expect(readme).toContain('хувийн тэмдэглэл');
    expect(readme).toContain('private notes');
  });
});
