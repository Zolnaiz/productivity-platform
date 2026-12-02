import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The skills catalogue and what each position needs (PLAN_V2 M4; rules in operations/skills.ts). The group is checked
 * here as well as in code, a skill name is unique per organisation among the living rows, and a position has one row.
 */
export class CreateOperationsSkillTables1781266200000 implements MigrationInterface {
  name = 'CreateOperationsSkillTables1781266200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS skill_catalog (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        name varchar(60) NOT NULL,
        skill_group varchar(1) NOT NULL CHECK (skill_group IN ('A', 'B', 'C', 'D')),
        description text NOT NULL DEFAULT ''
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_skill_catalog_organization ON skill_catalog (organization_id)`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_skill_catalog_name
        ON skill_catalog (organization_id, lower(name)) WHERE "deletedAt" IS NULL
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS position_requirements (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        position varchar(120) NOT NULL,
        position_key varchar(120) NOT NULL,
        requirements jsonb NOT NULL DEFAULT '[]',
        updated_by varchar
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_position_requirements_position ON position_requirements (organization_id, position_key)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS position_requirements`);
    await queryRunner.query(`DROP TABLE IF EXISTS skill_catalog`);
  }
}
