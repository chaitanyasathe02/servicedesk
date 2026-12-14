// Approvers: users.approver_title marks a 24buy7 user as an approver (Operations Head or Finance Head).
// NULL means not an approver. The Director is an approver implicitly and has no stored title.
import { MigrationInterface, QueryRunner } from "typeorm";

export class Approvers1797300000000 implements MigrationInterface {
    name = 'Approvers1797300000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`users\` ADD \`approver_title\` enum ('OPERATIONS_HEAD', 'FINANCE_HEAD') NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`users\` DROP COLUMN \`approver_title\``);
    }
}
