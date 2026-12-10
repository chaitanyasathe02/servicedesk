import { MigrationInterface, QueryRunner } from 'typeorm';

// Allows only one ACTIVE assignment per refiller and machine, enforced by MySQL even under
// concurrent requests. Ended assignments get NULL, and NULLs never collide in a unique index.
// typeorm_metadata rows use DATABASE() (not a fixed name) so this also runs on servicedesk_test.
export class UniqueActiveAssignment1796871347431 implements MigrationInterface {
  name = 'UniqueActiveAssignment1796871347431';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "ALTER TABLE `refiller_machine_assignments` ADD `active_key` varchar(69) AS (CASE WHEN `ended_at` IS NULL THEN CONCAT(`user_id`, ':', `machine_code`) END) STORED NULL",
    );
    await queryRunner.query(
      'INSERT INTO `typeorm_metadata` (`database`, `schema`, `table`, `type`, `name`, `value`) VALUES (DEFAULT, DATABASE(), ?, ?, ?, ?)',
      [
        'refiller_machine_assignments',
        'GENERATED_COLUMN',
        'active_key',
        "CASE WHEN `ended_at` IS NULL THEN CONCAT(`user_id`, ':', `machine_code`) END",
      ],
    );
    await queryRunner.query(
      'ALTER TABLE `refiller_machine_assignments` ADD UNIQUE INDEX `IDX_5f21e1a6e2cc02d6206fd9212e` (`active_key`)',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `refiller_machine_assignments` DROP INDEX `IDX_5f21e1a6e2cc02d6206fd9212e`',
    );
    await queryRunner.query(
      'DELETE FROM `typeorm_metadata` WHERE `type` = ? AND `name` = ? AND `schema` = DATABASE() AND `table` = ?',
      ['GENERATED_COLUMN', 'active_key', 'refiller_machine_assignments'],
    );
    await queryRunner.query('ALTER TABLE `refiller_machine_assignments` DROP COLUMN `active_key`');
  }
}
