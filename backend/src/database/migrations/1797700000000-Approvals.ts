// Approvals follow the reporting persons: approval_requests (several may be open on one ticket) and the append-only
// approval_steps. The ticket history gets APPROVAL_* event types.
import { MigrationInterface, QueryRunner } from "typeorm";

const OLD_EVENT_TYPES = "'CREATED', 'STARTED', 'WAITING', 'RESUMED', 'RESOLVED', 'REOPENED', 'REOPENED_BY_OVERRIDE', 'TRANSFER_REQUESTED', 'TRANSFER_ACCEPTED', 'TRANSFER_REJECTED', 'TRANSFER_WITHDRAWN', 'COMMENTED', 'REASSIGNED'";
const NEW_EVENT_TYPES = `${OLD_EVENT_TYPES}, 'APPROVAL_REQUESTED', 'APPROVAL_FORWARDED', 'APPROVAL_APPROVED', 'APPROVAL_REJECTED', 'APPROVAL_CANCELLED', 'APPROVAL_VERBAL'`;

export class Approvals1797700000000 implements MigrationInterface {
    name = 'Approvals1797700000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`ticket_events\` MODIFY \`type\` enum (${NEW_EVENT_TYPES}) NOT NULL`);
        await queryRunner.query(`CREATE TABLE \`approval_requests\` (\`id\` char(36) NOT NULL, \`ticket_id\` char(36) NOT NULL, \`requested_by_id\` char(36) NOT NULL, \`current_approver_id\` char(36) NOT NULL, \`description\` varchar(1000) NOT NULL, \`amount\` decimal(12,2) NULL, \`status\` enum ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'PENDING', \`is_verbal\` tinyint NOT NULL DEFAULT 0, \`decided_by_id\` char(36) NULL, \`decision_reason\` varchar(1000) NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`decided_at\` datetime(6) NULL, INDEX \`IDX_approval_requests_approver_status\` (\`current_approver_id\`, \`status\`), INDEX \`IDX_approval_requests_requester\` (\`requested_by_id\`, \`created_at\`), INDEX \`IDX_approval_requests_ticket\` (\`ticket_id\`, \`created_at\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`CREATE TABLE \`approval_steps\` (\`id\` bigint UNSIGNED NOT NULL AUTO_INCREMENT, \`request_id\` char(36) NOT NULL, \`actor_id\` char(36) NOT NULL, \`action\` enum ('REQUESTED', 'FORWARDED', 'APPROVED', 'REJECTED', 'CANCELLED', 'VERBAL_RECORDED') NOT NULL, \`to_user_id\` char(36) NULL, \`note\` varchar(1000) NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), INDEX \`IDX_approval_steps_request\` (\`request_id\`, \`id\`), INDEX \`IDX_approval_steps_actor\` (\`actor_id\`), INDEX \`IDX_approval_steps_to_user\` (\`to_user_id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`ALTER TABLE \`approval_requests\` ADD CONSTRAINT \`FK_approval_requests_ticket\` FOREIGN KEY (\`ticket_id\`) REFERENCES \`tickets\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`approval_requests\` ADD CONSTRAINT \`FK_approval_requests_requested_by\` FOREIGN KEY (\`requested_by_id\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`approval_requests\` ADD CONSTRAINT \`FK_approval_requests_approver\` FOREIGN KEY (\`current_approver_id\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`approval_requests\` ADD CONSTRAINT \`FK_approval_requests_decided_by\` FOREIGN KEY (\`decided_by_id\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`approval_steps\` ADD CONSTRAINT \`FK_approval_steps_request\` FOREIGN KEY (\`request_id\`) REFERENCES \`approval_requests\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`approval_steps\` ADD CONSTRAINT \`FK_approval_steps_actor\` FOREIGN KEY (\`actor_id\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`approval_steps\` ADD CONSTRAINT \`FK_approval_steps_to_user\` FOREIGN KEY (\`to_user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`approval_steps\` DROP FOREIGN KEY \`FK_approval_steps_to_user\``);
        await queryRunner.query(`ALTER TABLE \`approval_steps\` DROP FOREIGN KEY \`FK_approval_steps_actor\``);
        await queryRunner.query(`ALTER TABLE \`approval_steps\` DROP FOREIGN KEY \`FK_approval_steps_request\``);
        await queryRunner.query(`DROP TABLE \`approval_steps\``);
        await queryRunner.query(`ALTER TABLE \`approval_requests\` DROP FOREIGN KEY \`FK_approval_requests_decided_by\``);
        await queryRunner.query(`ALTER TABLE \`approval_requests\` DROP FOREIGN KEY \`FK_approval_requests_approver\``);
        await queryRunner.query(`ALTER TABLE \`approval_requests\` DROP FOREIGN KEY \`FK_approval_requests_requested_by\``);
        await queryRunner.query(`ALTER TABLE \`approval_requests\` DROP FOREIGN KEY \`FK_approval_requests_ticket\``);
        await queryRunner.query(`DROP TABLE \`approval_requests\``);
        await queryRunner.query(`DELETE FROM \`ticket_events\` WHERE \`type\` LIKE 'APPROVAL\\_%'`);
        await queryRunner.query(`ALTER TABLE \`ticket_events\` MODIFY \`type\` enum (${OLD_EVENT_TYPES}) NOT NULL`);
    }
}
