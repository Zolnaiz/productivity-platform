/**
 * For whoever runs the server: which organizations use it, and closing or reopening one.
 *
 *   node dist/cli/organizations list
 *   node dist/cli/organizations suspend <id>
 *   node dist/cli/organizations resume <id>
 *
 * In production: docker compose --env-file .env.production -f docker-compose.prod.yml exec backend node dist/cli/...
 *
 * A command rather than a screen, on purpose: no account of the web application, whatever its role, can reach another
 * organization, and an operator's page would be the first that can. Suspending deletes nothing. From the next request
 * on its people are refused with AUTH_ORGANIZATION_SUSPENDED (auth.service.ts) and its reminders stop.
 */
import { config } from 'dotenv';
import { DataSource } from 'typeorm';

type Database = Pick<DataSource, 'query'>;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const USAGE = 'Usage: organizations list | suspend <organization id> | resume <organization id>';

/** Runs one command and returns what to print; throws what went wrong. */
export const runOrganizations = async (database: Database, [command, id]: string[]): Promise<string> => {
  if (command === 'list') {
    const rows: { id: string; name: string; is_active: boolean; people: string; last_change: Date | null }[] = await database.query(`
      SELECT o.id, o.name, o.is_active,
        (SELECT count(*) FROM users u WHERE u.organization_id = o.id AND u.is_active AND u.deleted_at IS NULL) AS people,
        (SELECT max(a.created_at) FROM audit_log_entries a WHERE a.organization_id = o.id::text) AS last_change
      FROM organizations o WHERE o.deleted_at IS NULL ORDER BY o.name`);
    const line = (row: (typeof rows)[number]) =>
      [row.id, row.is_active ? 'open' : 'SUSPENDED', `${row.people} people`, row.last_change ? `last change ${new Date(row.last_change).toISOString().slice(0, 10)}` : 'no changes yet', row.name].join('  ');
    return rows.length ? rows.map(line).join('\n') : 'No organizations.';
  }

  if (command !== 'suspend' && command !== 'resume') throw new Error(USAGE);
  if (!UUID.test(id ?? '')) throw new Error(`${USAGE}\nThe id is in the first column of "list".`);

  const open = command === 'resume';
  await database.query('UPDATE organizations SET is_active = $1, updated_at = now() WHERE id = $2 AND deleted_at IS NULL', [open, id]);
  const [organization] = await database.query('SELECT name, is_active FROM organizations WHERE id = $1 AND deleted_at IS NULL', [id]);
  if (!organization) throw new Error(`No organization ${id}.`);
  return `${organization.name}: ${organization.is_active ? 'open' : 'suspended. Its data is kept; "resume" opens it again'}.`;
};

const main = async () => {
  config();
  const ssl = String(process.env.DB_SSL).toLowerCase() === 'true';
  const database = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    username: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_DATABASE || 'questionnaire_db',
    ssl,
  });
  await database.initialize();
  try {
    console.log(await runOrganizations(database, process.argv.slice(2)));
  } finally {
    await database.destroy();
  }
};

if (require.main === module) {
  main().catch((error: Error) => {
    console.error(error.message);
    process.exit(1);
  });
}
