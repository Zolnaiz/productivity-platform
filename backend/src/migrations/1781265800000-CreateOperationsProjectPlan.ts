import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A project's plan (PLAN_V2 M2; rules in operations/project-plan.ts): phases, the place of each task in a phase,
 * the step a task waits for, a checklist inside each task, and the project setting that only approved documents
 * finish a step.
 *
 * Phase and prerequisite are plain uuid columns with ON DELETE SET NULL foreign keys: removing a phase or a step
 * must never take other work with it, only loosen it.
 */
export class CreateOperationsProjectPlan1781265800000 implements MigrationInterface {
  name = 'CreateOperationsProjectPlan1781265800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS project_phases (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
        name varchar(120) NOT NULL,
        position int NOT NULL DEFAULT 0,
        due_date date,
        created_by varchar NOT NULL,
        updated_by varchar
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_project_phases_project ON project_phases (project_id, position)`,
    );

    await queryRunner.query(`ALTER TABLE work_tasks ADD COLUMN IF NOT EXISTS phase_id uuid`);
    await queryRunner.query(`ALTER TABLE work_tasks ADD COLUMN IF NOT EXISTS position int NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE work_tasks ADD COLUMN IF NOT EXISTS depends_on_task_id uuid`);
    await queryRunner.query(`ALTER TABLE work_tasks ADD COLUMN IF NOT EXISTS updated_by varchar`);
    await queryRunner.query(`
      ALTER TABLE work_tasks ADD CONSTRAINT fk_work_tasks_phase
        FOREIGN KEY (phase_id) REFERENCES project_phases (id) ON DELETE SET NULL
    `);
    await queryRunner.query(`
      ALTER TABLE work_tasks ADD CONSTRAINT fk_work_tasks_depends_on
        FOREIGN KEY (depends_on_task_id) REFERENCES work_tasks (id) ON DELETE SET NULL
    `);
    await queryRunner.query(`
      ALTER TABLE work_tasks ADD CONSTRAINT chk_work_tasks_not_own_prerequisite
        CHECK (depends_on_task_id IS NULL OR depends_on_task_id <> id)
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_work_tasks_phase ON work_tasks (phase_id, position)`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_work_tasks_depends_on ON work_tasks (depends_on_task_id) WHERE depends_on_task_id IS NOT NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS task_checklist_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        task_id uuid NOT NULL REFERENCES work_tasks (id) ON DELETE CASCADE,
        text varchar(300) NOT NULL,
        position int NOT NULL DEFAULT 0,
        done_at timestamptz,
        done_by varchar,
        created_by varchar NOT NULL,
        updated_by varchar
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_task_checklist_items_task ON task_checklist_items (task_id, position)`,
    );

    await queryRunner.query(
      `ALTER TABLE projects ADD COLUMN IF NOT EXISTS requires_approval boolean NOT NULL DEFAULT false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE projects DROP COLUMN IF EXISTS requires_approval`);
    await queryRunner.query(`DROP TABLE IF EXISTS task_checklist_items`);
    await queryRunner.query(`DROP INDEX IF EXISTS idx_work_tasks_depends_on`);
    await queryRunner.query(`DROP INDEX IF EXISTS idx_work_tasks_phase`);
    await queryRunner.query(`ALTER TABLE work_tasks DROP CONSTRAINT IF EXISTS chk_work_tasks_not_own_prerequisite`);
    await queryRunner.query(`ALTER TABLE work_tasks DROP CONSTRAINT IF EXISTS fk_work_tasks_depends_on`);
    await queryRunner.query(`ALTER TABLE work_tasks DROP CONSTRAINT IF EXISTS fk_work_tasks_phase`);
    await queryRunner.query(`ALTER TABLE work_tasks DROP COLUMN IF EXISTS updated_by`);
    await queryRunner.query(`ALTER TABLE work_tasks DROP COLUMN IF EXISTS depends_on_task_id`);
    await queryRunner.query(`ALTER TABLE work_tasks DROP COLUMN IF EXISTS position`);
    await queryRunner.query(`ALTER TABLE work_tasks DROP COLUMN IF EXISTS phase_id`);
    await queryRunner.query(`DROP TABLE IF EXISTS project_phases`);
  }
}
