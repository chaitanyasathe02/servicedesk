// Customer Support routing: users.is_customer_support (extra duty on top of the role) and team-addressed
// transfers. ticket_transfers.to_user_id becomes nullable and to_team is added. While a transfer is PENDING
// exactly one of them is set (CHECK, enforced by MySQL 8.0.16+). On accept the accepting person is written
// into to_user_id, so the row then records both the team it was addressed to and who took it.
import { MigrationInterface, QueryRunner } from "typeorm";

export class CustomerSupport1797000000000 implements MigrationInterface {
    name = 'CustomerSupport1797000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`users\` ADD \`is_customer_support\` tinyint NOT NULL DEFAULT 0`);
        await queryRunner.query(`ALTER TABLE \`ticket_transfers\` MODIFY \`to_user_id\` char(36) NULL`);
        await queryRunner.query(`ALTER TABLE \`ticket_transfers\` ADD \`to_team\` enum ('CUSTOMER_SUPPORT') NULL`);
        await queryRunner.query(`CREATE INDEX \`IDX_ticket_transfers_team_status\` ON \`ticket_transfers\` (\`to_team\`, \`status\`)`);
        await queryRunner.query(
            "ALTER TABLE `ticket_transfers` ADD CONSTRAINT `CHK_ticket_transfers_one_target` CHECK (`status` <> 'PENDING' OR ((`to_user_id` IS NULL) <> (`to_team` IS NULL)))",
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`ticket_transfers\` DROP CHECK \`CHK_ticket_transfers_one_target\``);
        await queryRunner.query(`DROP INDEX \`IDX_ticket_transfers_team_status\` ON \`ticket_transfers\``);
        await queryRunner.query(`ALTER TABLE \`ticket_transfers\` DROP COLUMN \`to_team\``);
        await queryRunner.query(`DELETE FROM \`ticket_transfers\` WHERE \`to_user_id\` IS NULL`);
        await queryRunner.query(`ALTER TABLE \`ticket_transfers\` MODIFY \`to_user_id\` char(36) NOT NULL`);
        await queryRunner.query(`ALTER TABLE \`users\` DROP COLUMN \`is_customer_support\``);
    }
}
