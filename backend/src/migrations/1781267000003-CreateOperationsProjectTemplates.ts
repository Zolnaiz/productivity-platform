import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Project templates (PLAN_V2 M2; rules in operations/project-templates.ts): a project's plan saved under a name, to
 * start the next project of the same kind from.
 */
export class CreateOperationsProjectTemplates1781267000003 implements MigrationInterface {
  name = 'CreateOperationsProjectTemplates1781267000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS project_templates (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        name varchar(120) NOT NULL,
        plan jsonb NOT NULL,
        step_count int NOT NULL DEFAULT 0,
        created_by varchar NOT NULL
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_project_templates_name ON project_templates (organization_id, name)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS project_templates`);
  }
}
