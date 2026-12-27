/**
 * For whoever runs the server: which organizations use it, closing or reopening one, and handing one over.
 *
 *   node dist/cli/organizations list
 *   node dist/cli/organizations suspend <id>
 *   node dist/cli/organizations resume <id>
 *   node dist/cli/organizations owner <id> <e-mail>
 *
 * In production: docker compose --env-file .env.production -f docker-compose.prod.yml exec backend node dist/cli/...
 *
 * A command rather than a screen, on purpose: no account of the web application, whatever its role, can reach another
 * organization, and an operator's page would be the first that can. Suspending deletes nothing. From the next request
 * on its people are refused with AUTH_ORGANIZATION_SUSPENDED (auth.service.ts) and its reminders stop.
 *
 * `owner` is the only way to a new owner: nobody may hand out their own role (shared/roles.ts), so an organization whose
 * owner left would otherwise have none for ever. It is written in that organization's own audit log.
 */
import { config } from 'dotenv';
import { DataSource, EntityManager } from 'typeorm';
import { summariseChange } from '../audit/change-summary';
import { UserRole } from '../shared/constants';
import { databaseTls } from '../shared/database/connection';

type Database = Pick<DataSource, 'query' | 'transaction'>;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const USAGE = 'Usage: organizations list | suspend <organization id> | resume <organization id> | owner <organization id> <e-mail of one of its people>';

/** Makes one of its people the owner; whoever was becomes an administrator, whom the new owner can change or remove. */
const handOver = async (manager: EntityManager, id: string, email: string): Promise<string> => {
  // The organization's row first: two hand-overs at once would otherwise leave two owners.
  const [organization] = await manager.query('SELECT name FROM organizations WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id]);
  if (!organization) throw new Error(`No organization ${id}.`);
  const [person] = await manager.query(
    'SELECT id, role, is_active FROM users WHERE organization_id = $1 AND lower(email) = lower($2) AND deleted_at IS NULL',
    [id, email],
  );
  if (!person) throw new Error(`Nobody in ${organization.name} has the address ${email}.`);
  if (!person.is_active) throw new Error(`${email} is deactivated in ${organization.name}.`);
  if (person.role === UserRole.ORGANIZATION_ADMIN) return `${email} already owns ${organization.name}.`;
  if (person.role === UserRole.SUPER_ADMIN) throw new Error(`${email} is a super admin; choose somebody else.`);

  const owners: { id: string }[] = await manager.query('SELECT id FROM users WHERE organization_id = $1 AND role = $2 AND deleted_at IS NULL', [id, UserRole.ORGANIZATION_ADMIN]);
  const changes = [...owners.map((owner) => ({ userId: owner.id, from: UserRole.ORGANIZATION_ADMIN, to: UserRole.ADMIN })), { userId: person.id, from: person.role, to: UserRole.ORGANIZATION_ADMIN }];
  for (const { userId, from, to } of changes) {
    await manager.query('UPDATE users SET role = $1, updated_at = now() WHERE id = $2', [to, userId]);
    await manager.query(
      `INSERT INTO audit_log_entries (organization_id, actor_name, module, action, target_id, method, route, status_code, severity, changes, before_values)
       VALUES ($1, 'Server operator', 'users', 'change-role', $2, 'CLI', 'organizations owner', 200, 'warning', $3, $4)`,
      [id, userId, JSON.stringify(summariseChange({ role: to })), JSON.stringify(summariseChange({ role: from }))],
    );
  }
  return `${email} now owns ${organization.name}.${owners.length ? ' The owner before is an administrator now.' : ''}`;
};

/** Runs one command and returns what to print; throws what went wrong. */
export const runOrganizations = async (database: Database, [command, id, email]: string[]): Promise<string> => {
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

  if (command !== 'suspend' && command !== 'resume' && !(command === 'owner' && email)) throw new Error(USAGE);
  if (!UUID.test(id ?? '')) throw new Error(`${USAGE}\nThe id is in the first column of "list".`);

  if (command === 'owner') return database.transaction((manager) => handOver(manager, id, email));

  const open = command === 'resume';
  await database.query('UPDATE organizations SET is_active = $1, updated_at = now() WHERE id = $2 AND deleted_at IS NULL', [open, id]);
  const [organization] = await database.query('SELECT name, is_active FROM organizations WHERE id = $1 AND deleted_at IS NULL', [id]);
  if (!organization) throw new Error(`No organization ${id}.`);
  return `${organization.name}: ${organization.is_active ? 'open' : 'suspended. Its data is kept; "resume" opens it again'}.`;
};

const main = async () => {
  config();
  const database = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    username: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_DATABASE || 'questionnaire_db',
    ssl: databaseTls((name) => process.env[name]),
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
