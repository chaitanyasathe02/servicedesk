import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { TicketStatus } from './ticket-enums';
import { Ticket } from './ticket.entity';

const DAY_MS = 24 * 60 * 60 * 1000;
const RETENTION_MONTHS = 6;

// Deletes tickets resolved more than 6 months ago. Comments, events, transfers and participants go with
// them (ON DELETE CASCADE). Reopening clears resolved_at, so reopened tickets are never matched.
@Injectable()
export class TicketRetentionService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(TicketRetentionService.name);
  private timer?: NodeJS.Timeout;

  constructor(@InjectRepository(Ticket) private readonly tickets: Repository<Ticket>) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.runSafely();
    this.timer = setInterval(() => void this.runSafely(), DAY_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  async purgeOld(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime());
    cutoff.setUTCMonth(cutoff.getUTCMonth() - RETENTION_MONTHS);
    const result = await this.tickets.delete({ status: TicketStatus.RESOLVED, resolvedAt: LessThan(cutoff) });
    return result.affected ?? 0;
  }

  private async runSafely(): Promise<void> {
    try {
      const deleted = await this.purgeOld();
      this.logger.log(`Deleted ${deleted} tickets resolved more than ${RETENTION_MONTHS} months ago`);
    } catch (error) {
      this.logger.error(error instanceof Error ? error.message : String(error));
    }
  }
}
