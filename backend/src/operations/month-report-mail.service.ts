/**
 * Sends last month's report to every manager early each month (PLAN_V2 M10; rules in month-report-mail.ts). The
 * report is the one the monthly report page shows (ReportArchiveService: the stored copy once the month is closed,
 * counted live before), built once per organisation. One notification per person and month - its source is the
 * month - so running every morning of the first days sends it once. Off with the other daily reminders.
 */
import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Organization } from '../organizations/entities/organization.entity';
import { hasPermission } from '../shared/roles';
import { User } from '../users/entities/user.entity';
import { NotificationKind } from './entities/notification.entity';
import { monthDue, summaryParams } from './month-report-mail';
import { NotificationsService } from './notifications.service';
import { clockFrom } from './organization-clock';
import { ReportArchiveService } from './report-archive.service';
import { organizationTimeZone, todayIn } from './task-completion';

@Injectable()
export class MonthReportMailService {
  private readonly logger = new Logger(MonthReportMailService.name);

  constructor(
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly archive: ReportArchiveService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  @Cron('0 0 9 * * *', { name: 'month-report-mail', timeZone: organizationTimeZone() })
  async scheduled() {
    if (this.config && !this.config.get<boolean>('ENABLE_DAILY_REMINDERS', true)) return;
    try {
      await this.send();
    } catch (error) {
      this.logger.error(`monthly report mail failed: ${(error as Error).message}`);
    }
  }

  /** Sends what is due; `today` per organisation unless given (tests). Returns how many people it reached. */
  async send(today?: string) {
    let reached = 0;
    for (const organization of await this.organizations.find({ where: { isActive: true } })) {
      const month = monthDue(today ?? todayIn(clockFrom(organization.settings).timeZone));
      if (!month) continue;
      const managers = (await this.users.find({ where: { organizationId: organization.id, isActive: true } })).filter((user) =>
        hasPermission(user.role, 'reports:close'),
      );
      if (!managers.length) continue;
      // A manager's view of the report is the team's; built once, read by all of them.
      const reader = managers[0];
      const report = await this.archive.monthlyReport({ id: reader.id, organizationId: organization.id, role: reader.role }, month);
      const params = summaryParams(month, report.measurements as never);
      for (const manager of managers) {
        const note = await this.notifications.notify({
          userId: manager.id,
          organizationId: organization.id,
          kind: NotificationKind.TEAM_DIGEST,
          title: `Report for ${month}: on time ${params.onTime}%, late ${params.late}, 5S ${params.audit}, check-ins ${params.checkins}%`,
          titleKey: 'raised.monthReport',
          titleParams: params,
          body: '',
          link: `/reports?month=${month}`,
          sourceType: 'month_report',
          sourceId: month,
        });
        if (note) reached += 1;
      }
    }
    return reached;
  }
}
