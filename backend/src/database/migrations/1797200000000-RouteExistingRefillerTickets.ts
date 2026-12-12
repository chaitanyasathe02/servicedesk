// Data fix: unresolved tickets owned by a refiller with no pending transfer are routed exactly as
// TicketsService.routeRefillerTicket does on create: a 24buy7 (parent organization) refiller goes to
// Customer Support, a refiller of any other organization goes to that organization's management.
import { MigrationInterface, QueryRunner } from "typeorm";

export class RouteExistingRefillerTickets1797200000000 implements MigrationInterface {
    name = 'RouteExistingRefillerTickets1797200000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const rows = (await queryRunner.query(
            `SELECT t.id AS ticketId, t.owner_id AS ownerId, o.is_parent AS isParent, o.name AS orgName
             FROM tickets t
             JOIN users u ON u.id = t.owner_id AND u.role = 'REFILLER'
             JOIN organizations o ON o.id = u.organization_id
             WHERE t.status <> 'RESOLVED'
               AND NOT EXISTS (SELECT 1 FROM ticket_transfers tt WHERE tt.ticket_id = t.id AND tt.status = 'PENDING')`,
        )) as Array<{ ticketId: string; ownerId: string; isParent: number; orgName: string }>;
        for (const row of rows) {
            const team = row.isParent ? 'CUSTOMER_SUPPORT' : 'ORG_MANAGEMENT';
            const teamName = row.isParent ? 'Customer Support' : `${row.orgName} management`;
            const transferId = (await queryRunner.query(`SELECT UUID() AS id`))[0].id as string;
            await queryRunner.query(
                `INSERT INTO ticket_transfers (id, ticket_id, from_user_id, to_user_id, to_team, is_escalation, note, status)
                 VALUES (?, ?, ?, NULL, ?, 0, NULL, 'PENDING')`,
                [transferId, row.ticketId, row.ownerId, team],
            );
            const details = JSON.stringify({
                transferId,
                toTeam: team,
                toTeamName: teamName,
                automatic: true,
                isEscalation: false,
                note: null,
            });
            await queryRunner.query(
                `INSERT INTO ticket_events (ticket_id, actor_id, type, details) VALUES (?, ?, 'TRANSFER_REQUESTED', ?)`,
                [row.ticketId, row.ownerId, details],
            );
        }
    }

    public async down(): Promise<void> {
        // Data fix only. Ticket history is append-only, so the added transfers and events are not removed.
    }
}
