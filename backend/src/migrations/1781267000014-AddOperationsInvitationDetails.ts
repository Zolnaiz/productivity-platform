import { MigrationInterface, QueryRunner } from 'typeorm';

/** What whoever invites somebody already knows of them, kept until they join (auth/invitations.service.ts). */
export class AddOperationsInvitationDetails1781267000014 implements MigrationInterface {
  name = 'AddOperationsInvitationDetails1781267000014';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE invitations
        ADD COLUMN IF NOT EXISTS first_name varchar,
        ADD COLUMN IF NOT EXISTS last_name varchar,
        ADD COLUMN IF NOT EXISTS position varchar,
        ADD COLUMN IF NOT EXISTS department_id varchar
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE invitations
        DROP COLUMN IF EXISTS first_name,
        DROP COLUMN IF EXISTS last_name,
        DROP COLUMN IF EXISTS position,
        DROP COLUMN IF EXISTS department_id
    `);
  }
}
