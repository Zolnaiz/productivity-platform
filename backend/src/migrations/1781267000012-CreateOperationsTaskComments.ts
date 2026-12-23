import { MigrationInterface, QueryRunner } from 'typeorm';

/** Remarks on a task (operations/task-comments.service.ts), read under the task oldest first. */
export class CreateOperationsTaskComments1781267000012 implements MigrationInterface {
  name = 'CreateOperationsTaskComments1781267000012';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS task_comments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        task_id uuid NOT NULL REFERENCES work_tasks(id) ON DELETE CASCADE,
        author_id varchar NOT NULL,
        text text NOT NULL
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_task_comments_task ON task_comments (task_id, "createdAt")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS task_comments`);
  }
}
