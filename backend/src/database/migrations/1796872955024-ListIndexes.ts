import { MigrationInterface, QueryRunner } from "typeorm";

export class ListIndexes1796872955024 implements MigrationInterface {
    name = 'ListIndexes1796872955024'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE INDEX \`IDX_9b7ca6d30b94fef571cff87688\` ON \`organizations\` (\`name\`)`);
        await queryRunner.query(`CREATE INDEX \`IDX_7792934859178119e176a46a79\` ON \`users\` (\`organization_id\`, \`full_name\`)`);
        await queryRunner.query(`CREATE INDEX \`IDX_ba3bd69c8ad1e799c0256e9e50\` ON \`refresh_tokens\` (\`expires_at\`)`);
        await queryRunner.query(`CREATE INDEX \`IDX_259a726f157c2d891869ad06a6\` ON \`refiller_machine_assignments\` (\`organization_id\`, \`assigned_at\`)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX \`IDX_259a726f157c2d891869ad06a6\` ON \`refiller_machine_assignments\``);
        await queryRunner.query(`DROP INDEX \`IDX_ba3bd69c8ad1e799c0256e9e50\` ON \`refresh_tokens\``);
        await queryRunner.query(`DROP INDEX \`IDX_7792934859178119e176a46a79\` ON \`users\``);
        await queryRunner.query(`DROP INDEX \`IDX_9b7ca6d30b94fef571cff87688\` ON \`organizations\``);
    }

}
