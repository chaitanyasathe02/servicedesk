// users.credentials_changed_at: when someone else last changed this user's login (email, organization or password).
// Access tokens issued before it are refused, so the change signs the user out at once. NULL means never.
import { MigrationInterface, QueryRunner } from "typeorm";

export class CredentialsChangedAt1797400000000 implements MigrationInterface {
    name = 'CredentialsChangedAt1797400000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`users\` ADD \`credentials_changed_at\` datetime(6) NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`users\` DROP COLUMN \`credentials_changed_at\``);
    }
}
