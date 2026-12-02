import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The people side of the organisation (PLAN_V2 M4, M12, M13, M14; entities in operations/entities/people.entity.ts):
 * work profiles (capacity, skills, team, badge number, optional birth year), branches, standing teams, directives,
 * the branch a department sits in, and the feeling a person may add to their weekly check-in.
 *
 * Checked here as well as in code (people.ts, directives.ts): capacity 0-80, feeling 1-5, a directive's status.
 */
export class CreateOperationsPeopleTables1781265900000 implements MigrationInterface {
  name = 'CreateOperationsPeopleTables1781265900000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const common = `
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL`;

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS person_profiles (${common},
        user_id varchar NOT NULL,
        employee_number varchar(40),
        weekly_capacity_hours int CHECK (weekly_capacity_hours IS NULL OR weekly_capacity_hours BETWEEN 0 AND 80),
        skills jsonb NOT NULL DEFAULT '[]',
        team_id uuid,
        birth_year int,
        show_age boolean NOT NULL DEFAULT false,
        updated_by varchar
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_person_profiles_user ON person_profiles (organization_id, user_id)`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS org_branches (${common},
        name varchar(80) NOT NULL,
        position int NOT NULL DEFAULT 0
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_org_branches_organization ON org_branches (organization_id)`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS org_teams (${common},
        department_id uuid NOT NULL REFERENCES departments (id) ON DELETE CASCADE,
        name varchar(80) NOT NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_org_teams_department ON org_teams (organization_id, department_id)`,
    );
    // A team removed leaves its people in their department with no team, never without a profile.
    await queryRunner.query(`
      ALTER TABLE person_profiles ADD CONSTRAINT fk_person_profiles_team
        FOREIGN KEY (team_id) REFERENCES org_teams (id) ON DELETE SET NULL
    `);

    await queryRunner.query(`ALTER TABLE departments ADD COLUMN IF NOT EXISTS branch_id uuid`);
    await queryRunner.query(`
      ALTER TABLE departments ADD CONSTRAINT fk_departments_branch
        FOREIGN KEY (branch_id) REFERENCES org_branches (id) ON DELETE SET NULL
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS directives (${common},
        title varchar(160) NOT NULL,
        description text NOT NULL DEFAULT '',
        due_date date,
        created_by varchar NOT NULL,
        assignee_id varchar NOT NULL,
        status varchar(12) NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'accepted', 'done')),
        accepted_at timestamptz,
        done_at timestamptz,
        project_ids jsonb NOT NULL DEFAULT '[]'
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_directives_organization ON directives (organization_id, status)`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_directives_assignee ON directives (assignee_id)`);

    await queryRunner.query(
      `ALTER TABLE weekly_checkins ADD COLUMN IF NOT EXISTS feeling smallint CHECK (feeling IS NULL OR feeling BETWEEN 1 AND 5)`,
    );
    await queryRunner.query(
      `ALTER TABLE weekly_checkins ADD COLUMN IF NOT EXISTS share_feeling boolean NOT NULL DEFAULT false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE weekly_checkins DROP COLUMN IF EXISTS share_feeling`);
    await queryRunner.query(`ALTER TABLE weekly_checkins DROP COLUMN IF EXISTS feeling`);
    await queryRunner.query(`DROP TABLE IF EXISTS directives`);
    await queryRunner.query(`ALTER TABLE departments DROP CONSTRAINT IF EXISTS fk_departments_branch`);
    await queryRunner.query(`ALTER TABLE departments DROP COLUMN IF EXISTS branch_id`);
    await queryRunner.query(`ALTER TABLE person_profiles DROP CONSTRAINT IF EXISTS fk_person_profiles_team`);
    await queryRunner.query(`DROP TABLE IF EXISTS org_teams`);
    await queryRunner.query(`DROP TABLE IF EXISTS org_branches`);
    await queryRunner.query(`DROP TABLE IF EXISTS person_profiles`);
  }
}
