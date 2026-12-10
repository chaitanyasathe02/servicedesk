// Phase 3 ticket tables: tickets, ticket_counters, ticket_transfers, ticket_comments, ticket_events,
// ticket_participants and app_settings. Ticket child tables cascade on ticket delete so the 6-month
// retention job can remove a ticket and its history with one delete. ticket_transfers.active_key
// allows only one PENDING transfer per ticket, enforced by MySQL (VIRTUAL: MySQL rejects ON DELETE CASCADE on a column feeding a STORED generated column). Seeds the 'ticket' counter and the
// 'see_all_tickets_roles' setting. typeorm_metadata rows use DATABASE() so this also runs on servicedesk_test.
import { MigrationInterface, QueryRunner } from "typeorm";

export class TicketsSchema1796904443873 implements MigrationInterface {
    name = 'TicketsSchema1796904443873'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE \`app_settings\` (\`key\` varchar(64) NOT NULL, \`value\` json NOT NULL, \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), \`updated_by\` char(36) NULL, PRIMARY KEY (\`key\`)) ENGINE=InnoDB`);
        await queryRunner.query(`CREATE TABLE \`tickets\` (\`id\` char(36) NOT NULL, \`number\` varchar(16) NOT NULL, \`organization_id\` char(36) NOT NULL, \`title\` varchar(200) NOT NULL, \`description\` text NOT NULL, \`machine_code\` varchar(32) NULL, \`customer_name\` varchar(255) NULL, \`customer_phone\` varchar(32) NULL, \`status\` enum ('OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED') NOT NULL DEFAULT 'OPEN', \`waiting_reason\` enum ('PART', 'CLIENT_OR_PARTNER', 'APPROVAL', 'OTHER_TEAM') NULL, \`waiting_note\` varchar(500) NULL, \`outcome\` varchar(500) NULL, \`created_by_id\` char(36) NOT NULL, \`owner_id\` char(36) NOT NULL, \`resolved_by_id\` char(36) NULL, \`resolved_at\` datetime(6) NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_5542c2cb7ee8effa911ec34a3b\` (\`status\`, \`resolved_at\`), INDEX \`IDX_caa4e50812b4cb8a6b44748350\` (\`organization_id\`, \`machine_code\`), INDEX \`IDX_2795b766fe25fa81f97673d5ac\` (\`owner_id\`, \`status\`), INDEX \`IDX_d0f97611ef9402daad2ac30a96\` (\`organization_id\`, \`status\`, \`updated_at\`), UNIQUE INDEX \`IDX_78e08cc1101fc17f77c6f11b4c\` (\`number\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`CREATE TABLE \`ticket_comments\` (\`id\` char(36) NOT NULL, \`ticket_id\` char(36) NOT NULL, \`author_id\` char(36) NOT NULL, \`body\` text NOT NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), INDEX \`IDX_78947a00c0b866af1392a6725e\` (\`ticket_id\`, \`created_at\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`CREATE TABLE \`ticket_counters\` (\`name\` varchar(32) NOT NULL, \`next_value\` int UNSIGNED NOT NULL, PRIMARY KEY (\`name\`)) ENGINE=InnoDB`);
        await queryRunner.query(`CREATE TABLE \`ticket_events\` (\`id\` bigint UNSIGNED NOT NULL AUTO_INCREMENT, \`ticket_id\` char(36) NOT NULL, \`actor_id\` char(36) NOT NULL, \`type\` enum ('CREATED', 'STARTED', 'WAITING', 'RESUMED', 'RESOLVED', 'REOPENED', 'REOPENED_BY_OVERRIDE', 'TRANSFER_REQUESTED', 'TRANSFER_ACCEPTED', 'TRANSFER_REJECTED', 'TRANSFER_WITHDRAWN', 'COMMENTED', 'REASSIGNED') NOT NULL, \`details\` json NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), INDEX \`IDX_659e86bdff64b785a179e6709f\` (\`ticket_id\`, \`id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`CREATE TABLE \`ticket_participants\` (\`ticket_id\` char(36) NOT NULL, \`user_id\` char(36) NOT NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), INDEX \`IDX_5b2713c3467151cf02a84a644b\` (\`user_id\`, \`ticket_id\`), PRIMARY KEY (\`ticket_id\`, \`user_id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`CREATE TABLE \`ticket_transfers\` (\`id\` char(36) NOT NULL, \`ticket_id\` char(36) NOT NULL, \`from_user_id\` char(36) NOT NULL, \`to_user_id\` char(36) NOT NULL, \`is_escalation\` tinyint NOT NULL DEFAULT 0, \`note\` varchar(1000) NULL, \`status\` enum ('PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN') NOT NULL DEFAULT 'PENDING', \`response_reason\` varchar(500) NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`responded_at\` datetime(6) NULL, \`active_key\` varchar(36) AS (CASE WHEN \`status\` = 'PENDING' THEN \`ticket_id\` END) VIRTUAL NULL, INDEX \`IDX_2992fb276670331320f561ca04\` (\`ticket_id\`, \`created_at\`), INDEX \`IDX_40ead57ed156cbb96f895ee1ed\` (\`to_user_id\`, \`status\`), UNIQUE INDEX \`IDX_7e6df57d555158c56e3a3c9b0e\` (\`active_key\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(
            'INSERT INTO `typeorm_metadata` (`database`, `schema`, `table`, `type`, `name`, `value`) VALUES (DEFAULT, DATABASE(), ?, ?, ?, ?)',
            ['ticket_transfers', 'GENERATED_COLUMN', 'active_key', "CASE WHEN `status` = 'PENDING' THEN `ticket_id` END"],
        );
        await queryRunner.query(`ALTER TABLE \`app_settings\` ADD CONSTRAINT \`FK_86f2bd557aa404784f673e5e39d\` FOREIGN KEY (\`updated_by\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`tickets\` ADD CONSTRAINT \`FK_613ef43a793c628ad7b22981f33\` FOREIGN KEY (\`organization_id\`) REFERENCES \`organizations\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`tickets\` ADD CONSTRAINT \`FK_f131b2269095005a89841a11e4a\` FOREIGN KEY (\`created_by_id\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`tickets\` ADD CONSTRAINT \`FK_5051ef7bf7d664ad1d081a110e6\` FOREIGN KEY (\`owner_id\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`tickets\` ADD CONSTRAINT \`FK_ce5e516016201cf1b8cb005ee42\` FOREIGN KEY (\`resolved_by_id\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`ticket_comments\` ADD CONSTRAINT \`FK_4ee48e3e18e7c3ac35152a9fb7b\` FOREIGN KEY (\`ticket_id\`) REFERENCES \`tickets\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`ticket_comments\` ADD CONSTRAINT \`FK_580b2a4f5b78b556eb684f96dbe\` FOREIGN KEY (\`author_id\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`ticket_events\` ADD CONSTRAINT \`FK_9cf43c4478294faa98129c47c21\` FOREIGN KEY (\`ticket_id\`) REFERENCES \`tickets\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`ticket_events\` ADD CONSTRAINT \`FK_f13e732854401f6f00cdd045f23\` FOREIGN KEY (\`actor_id\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`ticket_participants\` ADD CONSTRAINT \`FK_9037c6573a87bb7590574e8c508\` FOREIGN KEY (\`ticket_id\`) REFERENCES \`tickets\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`ticket_participants\` ADD CONSTRAINT \`FK_042ea52fc7ade1b0a04b9bb325f\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`ticket_transfers\` ADD CONSTRAINT \`FK_618d1116a90701322eeeef9f9fb\` FOREIGN KEY (\`ticket_id\`) REFERENCES \`tickets\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`ticket_transfers\` ADD CONSTRAINT \`FK_c969a54f2c91b177d90a80f0e0e\` FOREIGN KEY (\`from_user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`ticket_transfers\` ADD CONSTRAINT \`FK_0661a0fd18f2f4a3ad38aab3d14\` FOREIGN KEY (\`to_user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query("INSERT INTO `ticket_counters` (`name`, `next_value`) VALUES ('ticket', 1)");
        await queryRunner.query(
            "INSERT INTO `app_settings` (`key`, `value`, `updated_at`) VALUES ('see_all_tickets_roles', '[\"DIRECTOR\",\"ADMIN\",\"MANAGER\"]', CURRENT_TIMESTAMP(6))",
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`ticket_transfers\` DROP FOREIGN KEY \`FK_0661a0fd18f2f4a3ad38aab3d14\``);
        await queryRunner.query(`ALTER TABLE \`ticket_transfers\` DROP FOREIGN KEY \`FK_c969a54f2c91b177d90a80f0e0e\``);
        await queryRunner.query(`ALTER TABLE \`ticket_transfers\` DROP FOREIGN KEY \`FK_618d1116a90701322eeeef9f9fb\``);
        await queryRunner.query(`ALTER TABLE \`ticket_participants\` DROP FOREIGN KEY \`FK_042ea52fc7ade1b0a04b9bb325f\``);
        await queryRunner.query(`ALTER TABLE \`ticket_participants\` DROP FOREIGN KEY \`FK_9037c6573a87bb7590574e8c508\``);
        await queryRunner.query(`ALTER TABLE \`ticket_events\` DROP FOREIGN KEY \`FK_f13e732854401f6f00cdd045f23\``);
        await queryRunner.query(`ALTER TABLE \`ticket_events\` DROP FOREIGN KEY \`FK_9cf43c4478294faa98129c47c21\``);
        await queryRunner.query(`ALTER TABLE \`ticket_comments\` DROP FOREIGN KEY \`FK_580b2a4f5b78b556eb684f96dbe\``);
        await queryRunner.query(`ALTER TABLE \`ticket_comments\` DROP FOREIGN KEY \`FK_4ee48e3e18e7c3ac35152a9fb7b\``);
        await queryRunner.query(`ALTER TABLE \`tickets\` DROP FOREIGN KEY \`FK_ce5e516016201cf1b8cb005ee42\``);
        await queryRunner.query(`ALTER TABLE \`tickets\` DROP FOREIGN KEY \`FK_5051ef7bf7d664ad1d081a110e6\``);
        await queryRunner.query(`ALTER TABLE \`tickets\` DROP FOREIGN KEY \`FK_f131b2269095005a89841a11e4a\``);
        await queryRunner.query(`ALTER TABLE \`tickets\` DROP FOREIGN KEY \`FK_613ef43a793c628ad7b22981f33\``);
        await queryRunner.query(`ALTER TABLE \`app_settings\` DROP FOREIGN KEY \`FK_86f2bd557aa404784f673e5e39d\``);
        await queryRunner.query(
            'DELETE FROM `typeorm_metadata` WHERE `type` = ? AND `name` = ? AND `schema` = DATABASE() AND `table` = ?',
            ['GENERATED_COLUMN', 'active_key', 'ticket_transfers'],
        );
        await queryRunner.query(`DROP INDEX \`IDX_7e6df57d555158c56e3a3c9b0e\` ON \`ticket_transfers\``);
        await queryRunner.query(`DROP INDEX \`IDX_40ead57ed156cbb96f895ee1ed\` ON \`ticket_transfers\``);
        await queryRunner.query(`DROP INDEX \`IDX_2992fb276670331320f561ca04\` ON \`ticket_transfers\``);
        await queryRunner.query(`DROP TABLE \`ticket_transfers\``);
        await queryRunner.query(`DROP INDEX \`IDX_5b2713c3467151cf02a84a644b\` ON \`ticket_participants\``);
        await queryRunner.query(`DROP TABLE \`ticket_participants\``);
        await queryRunner.query(`DROP INDEX \`IDX_659e86bdff64b785a179e6709f\` ON \`ticket_events\``);
        await queryRunner.query(`DROP TABLE \`ticket_events\``);
        await queryRunner.query(`DROP TABLE \`ticket_counters\``);
        await queryRunner.query(`DROP INDEX \`IDX_78947a00c0b866af1392a6725e\` ON \`ticket_comments\``);
        await queryRunner.query(`DROP TABLE \`ticket_comments\``);
        await queryRunner.query(`DROP INDEX \`IDX_78e08cc1101fc17f77c6f11b4c\` ON \`tickets\``);
        await queryRunner.query(`DROP INDEX \`IDX_d0f97611ef9402daad2ac30a96\` ON \`tickets\``);
        await queryRunner.query(`DROP INDEX \`IDX_2795b766fe25fa81f97673d5ac\` ON \`tickets\``);
        await queryRunner.query(`DROP INDEX \`IDX_caa4e50812b4cb8a6b44748350\` ON \`tickets\``);
        await queryRunner.query(`DROP INDEX \`IDX_5542c2cb7ee8effa911ec34a3b\` ON \`tickets\``);
        await queryRunner.query(`DROP TABLE \`tickets\``);
        await queryRunner.query(`DROP TABLE \`app_settings\``);
    }

}
