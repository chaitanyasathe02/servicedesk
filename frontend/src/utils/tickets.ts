import type { TicketStatus, TicketTeam, TicketType, WaitingReason } from '../api/types';
import type { BadgeTone } from '../components/ui/Badge';
import { formatInr } from './format';

export const STATUS_LABELS: Record<TicketStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  WAITING: 'Waiting',
  RESOLVED: 'Resolved',
};

export const WAITING_REASON_LABELS: Record<WaitingReason, string> = {
  PART: 'Part',
  CLIENT_OR_PARTNER: 'Client or partner',
  APPROVAL: 'Approval',
  OTHER_TEAM: 'Another team',
};

export const TYPE_LABELS: Record<TicketType, string> = {
  MACHINE: 'Machine issue',
  GENERAL: 'General query',
};

/** Name of a team a ticket was sent to, e.g. "Grabbit management (team)". */
export function teamLabel(team: TicketTeam, organizationName: string): string {
  return team === 'CUSTOMER_SUPPORT' ? 'Customer Support (team)' : `${organizationName} management (team)`;
}

export const STATUS_TONES: Record<TicketStatus, BadgeTone> = {
  OPEN: 'violet',
  IN_PROGRESS: 'blue',
  WAITING: 'amber',
  RESOLVED: 'green',
};

export function describeEvent(type: string, details: Record<string, unknown> | null): string {
  const text = (key: string): string => {
    const value = details?.[key];
    return typeof value === 'string' && value ? value : '';
  };
  const withText = (label: string, extra: string): string => (extra ? `${label}: ${extra}` : label);
  switch (type) {
    case 'CREATED':
      return 'Created the ticket';
    case 'STARTED':
      return 'Started work';
    case 'WAITING': {
      const reason = text('reason');
      const label = reason in WAITING_REASON_LABELS ? WAITING_REASON_LABELS[reason as WaitingReason] : reason;
      return withText(`Put on hold (${label})`, text('note'));
    }
    case 'RESUMED':
      return 'Resumed work';
    case 'RESOLVED':
      return withText('Resolved', text('outcome'));
    case 'COMMENTED':
      return 'Added a comment';
    case 'TRANSFER_REQUESTED': {
      const kind = details?.isEscalation === true ? 'Escalated to' : details?.automatic === true ? 'Sent to' : 'Proposed transfer to';
      const receiver = details?.toTeam ? `${text('toTeamName') || 'the team'} (team), automatically` : text('toUserName');
      return withText(`${kind} ${receiver}`, text('note'));
    }
    case 'TRANSFER_ACCEPTED':
      return 'Accepted the transfer';
    case 'TRANSFER_REJECTED':
      return withText('Rejected the transfer', text('reason'));
    case 'TRANSFER_WITHDRAWN':
      return 'Withdrew the transfer';
    case 'REOPENED':
      return withText('Reopened', text('reason'));
    case 'REOPENED_BY_OVERRIDE':
      return withText('Reopened (admin override)', text('reason'));
    case 'APPROVAL_REQUESTED': {
      const amount = typeof details?.amount === 'number' ? ` (${formatInr(details.amount)})` : '';
      return withText(`Asked ${text('toUserName')} for approval${amount}`, text('description'));
    }
    case 'APPROVAL_FORWARDED':
      return withText(`Sent an approval request up to ${text('toUserName')}`, text('note'));
    case 'APPROVAL_APPROVED':
      return withText('Approved a request', text('reason'));
    case 'APPROVAL_REJECTED':
      return withText('Rejected a request', text('reason'));
    case 'APPROVAL_CANCELLED':
      return withText('Cancelled an approval request', text('reason'));
    case 'APPROVAL_VERBAL':
      return withText(`Recorded a verbal approval from ${text('toUserName')}`, text('note'));
    case 'REASSIGNED':
      return `Ticket moved from ${text('fromUserName')} (owner deactivated)`;
    default:
      return type;
  }
}
