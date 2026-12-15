/**
 * The daily and monthly jobs run on the organization's clock (APP_TIME_ZONE,
 * task-completion.ts), not the container's UTC: "9 AM" must be 9 AM in
 * Ulaanbaatar, not 17:00.
 */
import { SCHEDULE_CRON_OPTIONS } from '@nestjs/schedule/dist/schedule.constants';
import { ApprovalsService } from './approvals.service';
import { AuditSchedulerService } from './audit-scheduler.service';
import { CertificateReminderService } from './certificate-reminder.service';
import { DevelopmentService } from './development.service';
import { MonthReportMailService } from './month-report-mail.service';
import { NotesService } from './notes.service';

describe('scheduled jobs', () => {
  it.each([
    ['approval-follow-up', ApprovalsService.prototype.scheduledFollowUp],
    ['five-s-audit-due', AuditSchedulerService.prototype.raiseDueAudits],
    ['pin-reminder', NotesService.prototype.scheduledReminders],
    ['certificate-expiry', CertificateReminderService.prototype.scheduled],
    ['month-report-mail', MonthReportMailService.prototype.scheduled],
    ['credit-award', DevelopmentService.prototype.scheduledAward],
  ])('runs %s on the organization clock', (name, method) => {
    expect(Reflect.getMetadata(SCHEDULE_CRON_OPTIONS, method)).toEqual(
      expect.objectContaining({ name, timeZone: 'Asia/Ulaanbaatar' }),
    );
  });
});
