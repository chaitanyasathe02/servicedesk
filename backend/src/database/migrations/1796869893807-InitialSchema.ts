import { MigrationInterface, QueryRunner } from "typeorm";

export class InitialSchema1796869893807 implements MigrationInterface {
    name = 'InitialSchema1796869893807'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE \`organizations\` (\`id\` char(36) NOT NULL, \`name\` varchar(255) NOT NULL, \`is_parent\` tinyint NOT NULL DEFAULT 0, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`CREATE TABLE \`users\` (\`id\` char(36) NOT NULL, \`email\` varchar(255) NOT NULL, \`password_hash\` varchar(255) NOT NULL, \`full_name\` varchar(255) NOT NULL, \`organization_id\` char(36) NOT NULL, \`role\` enum ('DIRECTOR', 'ADMIN', 'MANAGER', 'STAFF', 'REFILLER') NOT NULL, \`is_active\` tinyint NOT NULL DEFAULT 1, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), UNIQUE INDEX \`IDX_97672ac88f789774dd47f7c8be\` (\`email\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`CREATE TABLE \`refresh_tokens\` (\`id\` char(36) NOT NULL, \`user_id\` char(36) NOT NULL, \`token_hash\` varchar(64) NOT NULL, \`expires_at\` datetime(6) NOT NULL, \`revoked_at\` datetime(6) NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), UNIQUE INDEX \`IDX_a7838d2ba25be1342091b6695f\` (\`token_hash\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`CREATE TABLE \`machine_references\` (\`id\` char(36) NOT NULL, \`organization_id\` char(36) NOT NULL, \`machine_code\` varchar(32) NOT NULL, \`display_name\` varchar(255) NOT NULL, \`location\` varchar(255) NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), UNIQUE INDEX \`IDX_2634b857005554497140db3f56\` (\`machine_code\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`CREATE TABLE \`refiller_machine_assignments\` (\`id\` char(36) NOT NULL, \`user_id\` char(36) NOT NULL, \`organization_id\` char(36) NOT NULL, \`machine_code\` varchar(32) NOT NULL, \`assigned_at\` datetime(6) NOT NULL, \`ended_at\` datetime(6) NULL, \`assigned_by\` char(36) NOT NULL, PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`ALTER TABLE \`users\` ADD CONSTRAINT \`FK_21a659804ed7bf61eb91688dea7\` FOREIGN KEY (\`organization_id\`) REFERENCES \`organizations\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`refresh_tokens\` ADD CONSTRAINT \`FK_3ddc983c5f7bcf132fd8732c3f4\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`machine_references\` ADD CONSTRAINT \`FK_0ef520b4efa5e432d287bebbcaf\` FOREIGN KEY (\`organization_id\`) REFERENCES \`organizations\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`refiller_machine_assignments\` ADD CONSTRAINT \`FK_6b7624ed704ececaee6febef850\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`refiller_machine_assignments\` ADD CONSTRAINT \`FK_fba832b7ea41a7c003eaa5737c2\` FOREIGN KEY (\`organization_id\`) REFERENCES \`organizations\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`refiller_machine_assignments\` ADD CONSTRAINT \`FK_0392a7eb31a007eea0827cb9dbd\` FOREIGN KEY (\`assigned_by\`) REFERENCES \`users\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`refiller_machine_assignments\` DROP FOREIGN KEY \`FK_0392a7eb31a007eea0827cb9dbd\``);
        await queryRunner.query(`ALTER TABLE \`refiller_machine_assignments\` DROP FOREIGN KEY \`FK_fba832b7ea41a7c003eaa5737c2\``);
        await queryRunner.query(`ALTER TABLE \`refiller_machine_assignments\` DROP FOREIGN KEY \`FK_6b7624ed704ececaee6febef850\``);
        await queryRunner.query(`ALTER TABLE \`machine_references\` DROP FOREIGN KEY \`FK_0ef520b4efa5e432d287bebbcaf\``);
        await queryRunner.query(`ALTER TABLE \`refresh_tokens\` DROP FOREIGN KEY \`FK_3ddc983c5f7bcf132fd8732c3f4\``);
        await queryRunner.query(`ALTER TABLE \`users\` DROP FOREIGN KEY \`FK_21a659804ed7bf61eb91688dea7\``);
        await queryRunner.query(`DROP TABLE \`refiller_machine_assignments\``);
        await queryRunner.query(`DROP INDEX \`IDX_2634b857005554497140db3f56\` ON \`machine_references\``);
        await queryRunner.query(`DROP TABLE \`machine_references\``);
        await queryRunner.query(`DROP INDEX \`IDX_a7838d2ba25be1342091b6695f\` ON \`refresh_tokens\``);
        await queryRunner.query(`DROP TABLE \`refresh_tokens\``);
        await queryRunner.query(`DROP INDEX \`IDX_97672ac88f789774dd47f7c8be\` ON \`users\``);
        await queryRunner.query(`DROP TABLE \`users\``);
        await queryRunner.query(`DROP TABLE \`organizations\``);
    }

}
