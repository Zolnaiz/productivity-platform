/**
 * Writes an organization's export (organization-export.ts says what is in it) as a ZIP, straight into the response:
 * nothing is kept on the server and no table or file is held in memory whole.
 *
 * The tables are read in one read-only snapshot, so a task and its project are from the same moment. The files follow
 * after it is closed: a slow download must not hold the database back.
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { DataSource, QueryRunner } from 'typeorm';
import { ZipFile } from 'yazl';
import { hidePrivate } from '../audit/change-summary';
import { csvLine } from '../shared/csv/csv';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { ATTACHMENT_STORE, AttachmentStore } from './attachment-store';
import { EXPORTED, exportReadme, fileEntryName } from './organization-export';

type Row = Record<string, string | null>;
type StoredFile = { id: string; file_name: string; storage_key: string; owner_type: string; owner_id: string };

const BATCH = 1000;
/** So that Excel reads the Cyrillic as UTF-8. */
const BYTE_ORDER_MARK = '\uFEFF';

/** An audit entry's change, without what is private to its author (older entries still hold it). */
const publicChange = (module: string | null, change: string | null) => (change ? JSON.stringify(hidePrivate(module ?? '', JSON.parse(change))) : change);

@Injectable()
export class OrganizationExportService {
  private readonly logger = new Logger(OrganizationExportService.name);

  constructor(
    @InjectDataSource() private readonly database: DataSource,
    @Inject(ATTACHMENT_STORE) private readonly store: AttachmentStore,
  ) {}

  /** The organization's name, for the file's; refuses somebody who belongs to none. */
  async nameOf(organizationId?: string): Promise<string> {
    if (!organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    const [organization] = await this.database.query('SELECT name FROM organizations WHERE id = $1 AND deleted_at IS NULL', [organizationId]);
    if (!organization) throw apiError(ErrorCode.AuthOrganizationRequired);
    return organization.name;
  }

  /** Writes the whole archive and ends `output`; rejects, with `output` destroyed, when it could not be finished. */
  async write(organizationId: string, name: string, output: Writable): Promise<void> {
    const reader = this.database.createQueryRunner();
    const zip = new ZipFile();
    const archive = zip.outputStream as Readable;
    // yazl reports a part that could not be read here, and would otherwise leave the download hanging.
    zip.on('error', (error: Error) => archive.destroy(error));

    try {
      await reader.startTransaction('REPEATABLE READ');
      await reader.query('SET TRANSACTION READ ONLY');
      const files: StoredFile[] = await reader.query(
        'SELECT id, file_name, storage_key, owner_type, owner_id FROM attachments WHERE organization_id = $1 AND "deletedAt" IS NULL ORDER BY id',
        [organizationId],
      );

      // Each part is opened when its turn comes, one after another, so the tables share the reader's connection.
      const add = (entry: string, source: () => AsyncIterable<string | Buffer>, compress = true) =>
        zip.addReadStreamLazy(entry, { compress }, (open) => open(null, Readable.from(source(), { objectMode: false })));

      zip.addBuffer(Buffer.from(BYTE_ORDER_MARK + exportReadme(name, new Date().toISOString())), 'README.txt');
      for (const table of Object.keys(EXPORTED)) add(`data/${table}.csv`, () => this.table(reader, table, organizationId));

      const missing = new Set<string>();
      const { store, logger } = this;
      let snapshotOpen = true;
      const closeSnapshot = async () => {
        if (snapshotOpen) await reader.commitTransaction();
        snapshotOpen = false;
      };
      for (const file of files) {
        add(
          fileEntryName(file.id, file.file_name),
          async function* () {
            await closeSnapshot();
            try {
              yield await store.get(file.storage_key);
            } catch (error) {
              // One lost photograph is no reason to refuse the rest; the index names it.
              missing.add(file.id);
              logger.warn(`Export: attachment ${file.id} could not be read: ${(error as Error).message}`);
            }
          },
          false,
        );
      }
      add('files/index.csv', async function* () {
        await closeSnapshot();
        yield `${BYTE_ORDER_MARK}${csvLine(['file', 'name', 'owner_type', 'owner_id', 'state'])}\n`;
        for (const file of files) {
          yield `${csvLine([fileEntryName(file.id, file.file_name), file.file_name, file.owner_type, file.owner_id, missing.has(file.id) ? 'missing' : 'ok'])}\n`;
        }
      });
      zip.end();

      await pipeline(archive, output);
    } finally {
      if (reader.isTransactionActive) await reader.rollbackTransaction().catch(() => undefined);
      await reader.release();
    }
  }

  /** One table as CSV, read in batches by id. Values come as PostgreSQL writes them, so no date moves a time zone. */
  private async *table(reader: QueryRunner, table: string, organizationId: string): AsyncGenerator<string> {
    const { without = [], batch = BATCH } = EXPORTED[table];
    const metadata = this.database.entityMetadatas.find((entity) => entity.tableName === table)!;
    const deletedAt = metadata.deleteDateColumn?.databaseName;
    const present = metadata.columns.map((column) => column.databaseName);
    const columns = present.filter((column) => column !== deletedAt && !without.includes(column));

    const query = `
      SELECT ${columns.map((column) => `"${column}"::text AS "${column}"`).join(', ')} FROM "${table}"
      WHERE "${present.includes('organization_id') ? 'organization_id' : 'id'}" = $1
        AND ($2::uuid IS NULL OR id > $2::uuid)
        ${deletedAt ? `AND "${deletedAt}" IS NULL` : ''}
      ORDER BY id LIMIT ${batch}`;

    yield `${BYTE_ORDER_MARK}${csvLine(columns)}\n`;
    for (let after: string | null = null; ; ) {
      const rows: Row[] = await reader.query(query, [organizationId, after]);
      if (!rows.length) return;
      if (table === 'audit_log_entries') {
        rows.forEach((row) => Object.assign(row, { changes: publicChange(row.module, row.changes), before_values: publicChange(row.module, row.before_values) }));
      }
      yield `${rows.map((row) => csvLine(columns.map((column) => row[column]))).join('\n')}\n`;
      if (rows.length < batch) return;
      after = rows[rows.length - 1].id;
    }
  }
}
