// Second team for team-addressed transfers: ORG_MANAGEMENT (the admins and managers of the ticket's own
// organization). The "exactly one target" CHECK already holds for any to_team value, so it is unchanged.
import { MigrationInterface, QueryRunner } from "typeorm";

export class OrgManagementTeam1797150000000 implements MigrationInterface {
    name = 'OrgManagementTeam1797150000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`ticket_transfers\` MODIFY \`to_team\` enum ('CUSTOMER_SUPPORT', 'ORG_MANAGEMENT') NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DELETE FROM \`ticket_transfers\` WHERE \`to_team\` = 'ORG_MANAGEMENT'`);
        await queryRunner.query(`ALTER TABLE \`ticket_transfers\` MODIFY \`to_team\` enum ('CUSTOMER_SUPPORT') NULL`);
    }
}
