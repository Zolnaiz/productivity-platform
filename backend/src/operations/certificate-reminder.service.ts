/**
 * Every morning: a certificate that has come within 30 days of its end (credentials.ts) is reminded once to its
 * holder and to the manager of their department, so it is renewed before the work that needs it has to stop.
 * "Once" is the notification's source (person, certificate, end day): a renewed certificate has a new end day and
 * is reminded again when its time comes. Off with the other daily reminders (ENABLE_DAILY_REMINDERS=false).
 */
import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Organization } from '../organizations/entities/organization.entity';
import { User } from '../users/entities/user.entity';
import { certificatesToRemind } from './credentials';
import { Department } from './entities/department.entity';
import { PersonProfile } from './entities/people.entity';
import { NotificationsService } from './notifications.service';
import { clockFrom } from './organization-clock';
import { organizationTimeZone, todayIn } from './task-completion';

@Injectable()
export class CertificateReminderService {
  private readonly logger = new Logger(CertificateReminderService.name);

  constructor(
    @InjectRepository(PersonProfile) private readonly profiles: Repository<PersonProfile>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Department) private readonly departments: Repository<Department>,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
    private readonly notifications: NotificationsService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  @Cron('0 30 8 * * *', { name: 'certificate-expiry', timeZone: organizationTimeZone() })
  async scheduled() {
    if (this.config && !this.config.get<boolean>('ENABLE_DAILY_REMINDERS', true)) return;
    try {
      await this.remind();
    } catch (error) {
      this.logger.error(`certificate reminders failed: ${(error as Error).message}`);
    }
  }

  /** Sends what is due; `today` per organisation unless given (tests). Returns how many reminders went out. */
  async remind(today?: string) {
    const allProfiles = (await this.profiles.find({ select: ['organizationId', 'userId', 'certificates'] })).filter(
      (profile) => (profile.certificates ?? []).some((certificate) => certificate.expiresOn),
    );
    if (!allProfiles.length) return 0;

    const organizationIds = [...new Set(allProfiles.map((profile) => profile.organizationId))];
    const organizations = await this.organizations.find({ where: { id: In(organizationIds), isActive: true } });
    // Those of a suspended organization wait until it is open again.
    const open = new Set(organizations.map((organization) => organization.id));
    const profiles = allProfiles.filter((profile) => open.has(profile.organizationId));
    if (!profiles.length) return 0;
    const todayOf = new Map(organizations.map((organization) => [organization.id, today ?? todayIn(clockFrom(organization.settings).timeZone)]));
    const people = await this.users.find({ where: { id: In(profiles.map((profile) => profile.userId)), isActive: true } });
    const personOf = new Map(people.map((person) => [person.id, person]));
    const departmentIds = [...new Set(people.map((person) => person.departmentId).filter((id): id is string => Boolean(id)))];
    const managerOf = new Map(
      (departmentIds.length ? await this.departments.find({ where: { id: In(departmentIds) } }) : []).map((department) => [department.id, department.managerId]),
    );

    let sent = 0;
    for (const profile of profiles) {
      const person = personOf.get(profile.userId);
      const day = todayOf.get(profile.organizationId);
      if (!person || !day) continue;
      const name = `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim();
      for (const certificate of certificatesToRemind(profile.certificates, day)) {
        const manager = person.departmentId ? managerOf.get(person.departmentId) : null;
        const recipients = [...new Set([person.id, manager].filter((id): id is string => Boolean(id)))];
        for (const userId of recipients) {
          const note = await this.notifications.notify({
            userId,
            organizationId: profile.organizationId,
            title: `Certificate ends ${certificate.expiresOn}: ${certificate.name} (${name})`,
            titleKey: 'raised.certificateExpiring',
            titleParams: { title: certificate.name, name, date: certificate.expiresOn as string },
            body: '',
            link: '/organization',
            sourceType: 'certificate_expiry',
            sourceId: `${person.id}:${certificate.name}:${certificate.expiresOn}`,
          });
          if (note) sent += 1;
        }
      }
    }
    return sent;
  }
}
