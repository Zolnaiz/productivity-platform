/**
 * Writes one key of organizations.settings, and only that key, in one statement.
 *
 * Reading the whole settings object, changing one key and saving it back loses any other key saved in between:
 * the workspace page saving the month-close day while somebody changed the assignment rule left one of the two
 * changes gone (seen in the live browser run, 11.27). `jsonb_set` changes the one key inside the database, so two
 * changes to different keys never undo each other. Used for the keys the operations module owns: `workload`
 * (workload.service.ts), `approvals`, `approvalSteps` and `committee` (approvals.service.ts), `people` (org.service.ts), `levels` and `jobDescription` (skills.service.ts), `pay` (pay.service.ts), `setup` (org-setup.service.ts) and `me` (me.service.ts, the sector for the benchmark).
 */
import { Repository } from 'typeorm';
import { Organization } from '../organizations/entities/organization.entity';
import { apiError, ErrorCode } from '../shared/errors/api-error';

export const setOrganizationSetting = async (
  organizations: Repository<Organization>,
  organizationId: string,
  key: 'workload' | 'approvals' | 'approvalSteps' | 'committee' | 'people' | 'levels' | 'jobDescription' | 'pay' | 'setup' | 'me',
  value: unknown,
) => {
  const result = await organizations.query(
    `UPDATE organizations SET settings = jsonb_set(COALESCE(settings, '{}'::jsonb), $1::text[], $2::jsonb, true) WHERE id = $3 RETURNING id`,
    [[key], JSON.stringify(value), organizationId],
  );
  // node-postgres returns [rows, count] for an UPDATE … RETURNING through TypeORM; either way, no row = no organisation.
  const rows = Array.isArray(result?.[0]) ? result[0] : result;
  if (!rows?.length) throw apiError(ErrorCode.ResourceNotFound, 'Organization');
  return value;
};
