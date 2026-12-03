import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Assignment history (PLAN_V2 M1, M13; rules in operations/assignment-history.ts): every change of a person's position,
 * department or team, kept so "who worked where, from when to when" survives renames and moves.
 */
export class CreateOperationsAssignmentHistory1781267000002 implements MigrationInterface {
  name = 'CreateOperationsAssignmentHistory1781267000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS assignment_history (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        user_id varchar NOT NULL,
        field varchar(12) NOT NULL CHECK (field IN ('position', 'department', 'team')),
        from_value varchar(160),
        to_value varchar(160),
        from_label varchar(160),
        to_label varchar(160),
        reason varchar(12) NOT NULL CHECK (reason IN ('map', 'promotion', 'account', 'profile', 'setup')),
        changed_by varchar NOT NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_assignment_history_person ON assignment_history (organization_id, user_id, "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS assignment_history`);
  }
}
