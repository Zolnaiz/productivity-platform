import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A draft of the organisation map sent for approval (PLAN_V2 M13): a new request type, `org_change`, whose payload is
 * the moves; approving it makes them (approvals.ts, approvals.service.ts).
 */
export class AddOperationsOrgChangeRequests1781267000006 implements MigrationInterface {
  name = 'AddOperationsOrgChangeRequests1781267000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE approval_requests DROP CONSTRAINT IF EXISTS approval_requests_type_check`);
    await queryRunner.query(`
      ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_type_check
        CHECK (type IN ('cross_unit_task', 'skill', 'over_limit', 'job_grade', 'promotion', 'credit_spend', 'org_change'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM approval_requests WHERE type = 'org_change'`);
    await queryRunner.query(`ALTER TABLE approval_requests DROP CONSTRAINT IF EXISTS approval_requests_type_check`);
    await queryRunner.query(`
      ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_type_check
        CHECK (type IN ('cross_unit_task', 'skill', 'over_limit', 'job_grade', 'promotion', 'credit_spend'))
    `);
  }
}
