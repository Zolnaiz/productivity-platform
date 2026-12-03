import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Requests and their decisions (PLAN_V2 M1 approval matrix; rules in operations/approvals.ts). The type and state are
 * checked here as well as in code. A request asked again while the first waits is answered with the first
 * (ApprovalsService.create), so a double-click does not send it twice.
 */
export class CreateOperationsApprovalRequests1781266000000 implements MigrationInterface {
  name = 'CreateOperationsApprovalRequests1781266000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS approval_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        type varchar(24) NOT NULL CHECK (type IN ('cross_unit_task', 'skill', 'over_limit')),
        status varchar(12) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'approved', 'returned', 'cancelled')),
        requester_id varchar NOT NULL,
        approver_id varchar NOT NULL,
        original_approver_id varchar,
        payload jsonb NOT NULL DEFAULT '{}',
        subject varchar(300) NOT NULL DEFAULT '',
        reason text NOT NULL DEFAULT '',
        decision_note text,
        decided_by varchar,
        decided_at timestamptz,
        submitted_at timestamptz NOT NULL DEFAULT now(),
        reminded_at timestamptz,
        escalated_at timestamptz
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_approval_requests_organization ON approval_requests (organization_id, status)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_approval_requests_approver ON approval_requests (approver_id, status)`,
    );
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_approval_requests_requester ON approval_requests (requester_id)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS approval_requests`);
  }
}
