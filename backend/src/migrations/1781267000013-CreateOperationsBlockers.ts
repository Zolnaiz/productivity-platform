import { MigrationInterface, QueryRunner } from 'typeorm';

/** What stands in the way of the work, recorded on the wall screen (operations/blockers.service.ts). */
export class CreateOperationsBlockers1781267000013 implements MigrationInterface {
  name = 'CreateOperationsBlockers1781267000013';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS blockers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        kind varchar NOT NULL,
        place varchar(120) NOT NULL,
        department_id varchar,
        reported_by varchar NOT NULL,
        cleared_at timestamptz,
        cleared_by varchar
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_blockers_open ON blockers (organization_id, cleared_at)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS blockers`);
  }
}
