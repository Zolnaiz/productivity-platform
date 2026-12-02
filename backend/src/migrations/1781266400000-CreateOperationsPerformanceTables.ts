import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Performance (PLAN_V2 M6; rules in operations/performance.ts): KPIs, reviews and 360° feedback. Methods, sources,
 * stages and ratings are checked here as well as in code; one review per person per period, one 360° answer per
 * writer per person per period.
 */
export class CreateOperationsPerformanceTables1781266400000 implements MigrationInterface {
  name = 'CreateOperationsPerformanceTables1781266400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const common = `
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL`;
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS kpis (${common},
        user_id varchar NOT NULL,
        title varchar(160) NOT NULL,
        description text NOT NULL DEFAULT '',
        unit varchar(20) NOT NULL DEFAULT '',
        method varchar(12) NOT NULL CHECK (method IN ('higher', 'lower', 'range', 'milestone', 'rating')),
        source varchar(20) NOT NULL DEFAULT 'manual'
          CHECK (source IN ('manual', 'k1_on_time', 'tasks_done', 'project_progress', 'audit_score')),
        source_ref varchar,
        period varchar(7) NOT NULL,
        baseline numeric(12,2),
        target numeric(12,2),
        range_min numeric(12,2),
        range_max numeric(12,2),
        milestones jsonb NOT NULL DEFAULT '[]',
        actual numeric(12,2),
        weight int NOT NULL DEFAULT 0 CHECK (weight BETWEEN 0 AND 100),
        verified_by varchar,
        verified_at timestamptz,
        created_by varchar NOT NULL
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_kpis_person_period ON kpis (organization_id, user_id, period)`);

    const rating = (column: string) => `${column} smallint CHECK (${column} IS NULL OR ${column} BETWEEN 1 AND 5)`;
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS performance_reviews (${common},
        user_id varchar NOT NULL,
        period varchar(7) NOT NULL,
        stage varchar(10) NOT NULL DEFAULT 'self' CHECK (stage IN ('self', 'manager', 'hr', 'approved')),
        ${rating('self_rating')},
        self_note text NOT NULL DEFAULT '',
        ${rating('manager_rating')},
        manager_note text NOT NULL DEFAULT '',
        strengths text NOT NULL DEFAULT '',
        improvements text NOT NULL DEFAULT '',
        goals text NOT NULL DEFAULT '',
        manager_id varchar,
        hr_note text NOT NULL DEFAULT '',
        ${rating('final_rating')},
        kpi_score numeric(6,1),
        approved_by varchar,
        approved_at timestamptz,
        acknowledged_at timestamptz,
        employee_comment text NOT NULL DEFAULT '',
        disputed boolean NOT NULL DEFAULT false
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_performance_reviews_period ON performance_reviews (organization_id, user_id, period)`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS feedback_360 (${common},
        about_user_id varchar NOT NULL,
        from_user_id varchar NOT NULL,
        relation varchar(8) NOT NULL CHECK (relation IN ('peer', 'manager', 'self')),
        period varchar(7) NOT NULL,
        strengths text NOT NULL DEFAULT '',
        improvements text NOT NULL DEFAULT ''
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_feedback_360_about ON feedback_360 (organization_id, about_user_id, period)`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_feedback_360_writer ON feedback_360 (from_user_id, about_user_id, period)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS feedback_360`);
    await queryRunner.query(`DROP TABLE IF EXISTS performance_reviews`);
    await queryRunner.query(`DROP TABLE IF EXISTS kpis`);
  }
}
