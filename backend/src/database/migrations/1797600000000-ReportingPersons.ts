// A user can have several reporting persons: users.reports_to_id becomes the join table user_reporting_persons.
// Existing values are copied first, so demo data survives. The down keeps one reporting person per user.
import { MigrationInterface, QueryRunner } from "typeorm";

export class ReportingPersons1797600000000 implements MigrationInterface {
    name = 'ReportingPersons1797600000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE \`user_reporting_persons\` (\`user_id\` char(36) NOT NULL, \`reporting_person_id\` char(36) NOT NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), INDEX \`IDX_user_reporting_persons_person\` (\`reporting_person_id\`), PRIMARY KEY (\`user_id\`, \`reporting_person_id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`ALTER TABLE \`user_reporting_persons\` ADD CONSTRAINT \`FK_user_reporting_persons_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`user_reporting_persons\` ADD CONSTRAINT \`FK_user_reporting_persons_person\` FOREIGN KEY (\`reporting_person_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`INSERT INTO \`user_reporting_persons\` (\`user_id\`, \`reporting_person_id\`) SELECT \`id\`, \`reports_to_id\` FROM \`users\` WHERE \`reports_to_id\` IS NOT NULL`);
        await queryRunner.query(`ALTER TABLE \`users\` DROP FOREIGN KEY \`FK_users_reports_to\``);
        await queryRunner.query(`ALTER TABLE \`users\` DROP COLUMN \`reports_to_id\``);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`users\` ADD \`reports_to_id\` char(36) NULL`);
        await queryRunner.query(`ALTER TABLE \`users\` ADD CONSTRAINT \`FK_users_reports_to\` FOREIGN KEY (\`reports_to_id\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`UPDATE \`users\` u SET u.\`reports_to_id\` = (SELECT r.\`reporting_person_id\` FROM \`user_reporting_persons\` r WHERE r.\`user_id\` = u.\`id\` ORDER BY r.\`created_at\`, r.\`reporting_person_id\` LIMIT 1)`);
        await queryRunner.query(`ALTER TABLE \`user_reporting_persons\` DROP FOREIGN KEY \`FK_user_reporting_persons_person\``);
        await queryRunner.query(`ALTER TABLE \`user_reporting_persons\` DROP FOREIGN KEY \`FK_user_reporting_persons_user\``);
        await queryRunner.query(`DROP TABLE \`user_reporting_persons\``);
    }
}
