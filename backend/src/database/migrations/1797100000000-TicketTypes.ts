// Ticket types and POS IDs: tickets.type (MACHINE or GENERAL, existing rows with a machine code become
// MACHINE) and the searchable child table ticket_pos_ids (cascades when a ticket is deleted).
import { MigrationInterface, QueryRunner } from "typeorm";

export class TicketTypes1797100000000 implements MigrationInterface {
    name = 'TicketTypes1797100000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`tickets\` ADD \`type\` enum ('MACHINE', 'GENERAL') NOT NULL DEFAULT 'GENERAL'`);
        await queryRunner.query(`UPDATE \`tickets\` SET \`type\` = 'MACHINE' WHERE \`machine_code\` IS NOT NULL`);
        await queryRunner.query(`ALTER TABLE \`tickets\` ALTER COLUMN \`type\` DROP DEFAULT`);
        await queryRunner.query(`CREATE TABLE \`ticket_pos_ids\` (\`id\` int NOT NULL AUTO_INCREMENT, \`ticket_id\` char(36) NOT NULL, \`pos_id\` varchar(64) NOT NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), INDEX \`IDX_ticket_pos_ids_pos_id\` (\`pos_id\`), UNIQUE INDEX \`IDX_ticket_pos_ids_ticket_pos\` (\`ticket_id\`, \`pos_id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`ALTER TABLE \`ticket_pos_ids\` ADD CONSTRAINT \`FK_ticket_pos_ids_ticket\` FOREIGN KEY (\`ticket_id\`) REFERENCES \`tickets\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`ticket_pos_ids\` DROP FOREIGN KEY \`FK_ticket_pos_ids_ticket\``);
        await queryRunner.query(`DROP TABLE \`ticket_pos_ids\``);
        await queryRunner.query(`ALTER TABLE \`tickets\` DROP COLUMN \`type\``);
    }
}
