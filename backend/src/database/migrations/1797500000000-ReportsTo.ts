// Reporting chain: users.reports_to_id is the person a user escalates tickets to (set by a Super Admin).
import { MigrationInterface, QueryRunner } from "typeorm";

export class ReportsTo1797500000000 implements MigrationInterface {
    name = 'ReportsTo1797500000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`users\` ADD \`reports_to_id\` char(36) NULL`);
        await queryRunner.query(`ALTER TABLE \`users\` ADD CONSTRAINT \`FK_users_reports_to\` FOREIGN KEY (\`reports_to_id\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`users\` DROP FOREIGN KEY \`FK_users_reports_to\``);
        await queryRunner.query(`ALTER TABLE \`users\` DROP COLUMN \`reports_to_id\``);
    }
}
