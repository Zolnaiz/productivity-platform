import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Development (PLAN_V2 M8; rules in operations/development.ts): IDP goals and the credit ledger, and spending credits
 * as a kind of request in the approval matrix. A ledger key is unique per person, so an award cannot be given twice
 * even by two runs at once.
 */
export class CreateOperationsDevelopmentTables1781266600000 implements MigrationInterface {
  name = 'CreateOperationsDevelopmentTables1781266600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const common = `
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL`;
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS development_goals (${common},
        user_id varchar NOT NULL,
        skill varchar(60) NOT NULL,
        current_level smallint NOT NULL DEFAULT 0 CHECK (current_level BETWEEN 0 AND 5),
        target_level smallint NOT NULL CHECK (target_level BETWEEN 1 AND 5),
        kind varchar(12) NOT NULL CHECK (kind IN ('experience', 'social', 'formal')),
        action text NOT NULL DEFAULT '',
        due_date date,
        status varchar(12) NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'done')),
        outcome text NOT NULL DEFAULT '',
        verified_by varchar,
        verified_at timestamptz,
        created_by varchar NOT NULL
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_development_goals_person ON development_goals (organization_id, user_id)`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS credit_entries (${common},
        user_id varchar NOT NULL,
        amount int NOT NULL,
        reason varchar(16) NOT NULL
          CHECK (reason IN ('years', 'on_time_month', 'logs_month', 'idea', 'training', 'grant', 'spend', 'reversal')),
        key varchar(80) NOT NULL,
        "on" date NOT NULL,
        note text NOT NULL DEFAULT '',
        reverses_id uuid,
        created_by varchar
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_credit_entries_person ON credit_entries (organization_id, user_id)`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_credit_entries_key ON credit_entries (organization_id, user_id, key)`,
    );

    await queryRunner.query(`ALTER TABLE approval_requests DROP CONSTRAINT IF EXISTS approval_requests_type_check`);
    await queryRunner.query(`
      ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_type_check
        CHECK (type IN ('cross_unit_task', 'skill', 'over_limit', 'job_grade', 'promotion', 'credit_spend'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE approval_requests DROP CONSTRAINT IF EXISTS approval_requests_type_check`);
    await queryRunner.query(`
      ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_type_check
        CHECK (type IN ('cross_unit_task', 'skill', 'over_limit', 'job_grade', 'promotion'))
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS credit_entries`);
    await queryRunner.query(`DROP TABLE IF EXISTS development_goals`);
  }
}
