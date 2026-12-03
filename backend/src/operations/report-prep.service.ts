/**
 * K5 storage (rules in report-prep.ts). Whoever prepares reports (reports:close: managers and administrators)
 * records how long a month's report took; anybody who reads reports (reports:read) sees the organisation's means,
 * never a colleague's single time. Recording the same month and method again replaces the earlier time.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { ReportPrepTime } from './entities/report-prep.entity';
import { PrepInput, prepRefusal, summarizePrep } from './report-prep';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

const isMonth = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

@Injectable()
export class ReportPrepService {
  constructor(@InjectRepository(ReportPrepTime) private readonly times: Repository<ReportPrepTime>) {}

  private me(user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { id: user.id, organizationId: user.organizationId };
  }

  private view(row: ReportPrepTime) {
    return { id: row.id, period: row.period, method: row.method, minutes: row.minutes, note: row.note };
  }

  /**
   * The organisation's K5 over `from`..`to` (months, inclusive; all months when not given), and my own times in it.
   */
  async overview(query: { from?: string; to?: string }, user: CurrentUser) {
    const me = this.me(user);
    const range = isMonth(query.from) && isMonth(query.to) ? { period: Between(query.from, query.to) } : {};
    const rows = await this.times.find({ where: { organizationId: me.organizationId, ...range }, order: { period: 'ASC' } });
    return {
      summary: summarizePrep(rows),
      mine: rows.filter((row) => row.userId === me.id).map((row) => this.view(row)),
    };
  }

  /** Records (or replaces) my time for one month and method. */
  async save(input: PrepInput, user: CurrentUser) {
    const me = this.me(user);
    const refusal = prepRefusal(input);
    if (refusal) throw apiError(ErrorCode.ValidationFailed, refusal);
    const key = { organizationId: me.organizationId, period: input.period as string, userId: me.id, method: input.method as string };
    const row = (await this.times.findOne({ where: key })) ?? this.times.create(key);
    row.minutes = input.minutes as number;
    row.note = typeof input.note === 'string' ? input.note.trim() : '';
    return this.view(await this.times.save(row));
  }

  /** Takes back one of my own times; somebody else's is not found. */
  async remove(id: string, user: CurrentUser) {
    const me = this.me(user);
    const row = await this.times.findOne({ where: { id, organizationId: me.organizationId, userId: me.id } });
    if (!row) throw apiError(ErrorCode.ResourceNotFound, 'Report preparation time');
    await this.times.softRemove(row);
    return { id, deleted: true };
  }
}
