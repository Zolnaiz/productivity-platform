/**
 * Pay structure (PLAN_V2 M9): the organisation's bands for each level and grade (pay.ts), kept in the organisation's
 * settings under `pay` and written one key at a time (organization-settings.ts). HR and authorised management
 * (org:update) read and change all bands; a person reads only the ones that apply to them. Every read - all bands or
 * one's own - is written to the audit log with who read it, as the Personal Data Protection Law asks of pay data.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLogService } from '../audit/audit-log.service';
import { Organization } from '../organizations/entities/organization.entity';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { hasPermission } from '../shared/roles';
import { User } from '../users/entities/user.entity';
import { PersonProfile } from './entities/people.entity';
import { PositionRequirement } from './entities/skill.entity';
import { gradeBand } from './jobs';
import { setOrganizationSetting } from './organization-settings';
import { bandsFor, cleanBand, PayBand, sortBands } from './pay';
import { positionKey } from './skills';

type CurrentUser = { id?: string; organizationId?: string; role?: string; name?: string };

@Injectable()
export class PayService {
  constructor(
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(PersonProfile) private readonly profiles: Repository<PersonProfile>,
    @InjectRepository(PositionRequirement) private readonly positions: Repository<PositionRequirement>,
    private readonly audit: AuditLogService,
  ) {}

  private me(user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { id: user.id, organizationId: user.organizationId, isHr: hasPermission(user.role, 'org:update') };
  }

  private async stored(organizationId: string): Promise<{ currency: string; bands: PayBand[] }> {
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    const pay = (organization?.settings?.pay ?? {}) as { currency?: string; bands?: unknown[] };
    const bands = (Array.isArray(pay.bands) ? pay.bands : []).map((band) => cleanBand(band as Record<string, unknown>)).filter((band): band is PayBand => !('invalid' in band));
    return { currency: typeof pay.currency === 'string' ? pay.currency : 'MNT', bands: sortBands(bands) };
  }

  /** Who read pay data, and what: one audit entry per read. */
  private noteRead(user: CurrentUser, route: string, targetId?: string) {
    return this.audit.record({
      organizationId: user.organizationId!,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      module: 'pay',
      action: 'read',
      targetId,
      method: 'GET',
      route,
      statusCode: 200,
      severity: 'warning',
    });
  }

  /** Every band, for HR and authorised management. */
  async all(user: CurrentUser) {
    const me = this.me(user);
    if (!me.isHr) throw apiError(ErrorCode.AccessDenied);
    await this.noteRead(user, '/pay/bands');
    return this.stored(me.organizationId);
  }

  /** Replaces one band (HR); the others stay. */
  async setBand(input: Record<string, unknown>, user: CurrentUser) {
    const me = this.me(user);
    if (!me.isHr) throw apiError(ErrorCode.AccessDenied);
    const band = cleanBand(input);
    if ('invalid' in band) throw apiError(ErrorCode.ValidationFailed, band.invalid);
    const current = await this.stored(me.organizationId);
    const bands = sortBands([...current.bands.filter((row) => !(row.kind === band.kind && row.key === band.key)), band]);
    const currency = typeof input.currency === 'string' && /^[A-Z]{3}$/.test(input.currency) ? input.currency : current.currency;
    await setOrganizationSetting(this.organizations, me.organizationId, 'pay', { currency, bands });
    return { currency, bands };
  }

  /** The bands that apply to me: my Q level's and my position's approved grade's. */
  async mine(user: CurrentUser) {
    const me = this.me(user);
    const [member, profile, stored] = await Promise.all([
      this.users.findOne({ where: { id: me.id, organizationId: me.organizationId }, select: ['id', 'position'] }),
      this.profiles.findOne({ where: { organizationId: me.organizationId, userId: me.id }, select: ['qLevel'] }),
      this.stored(me.organizationId),
    ]);
    const position = member?.position
      ? await this.positions.findOne({ where: { organizationId: me.organizationId, positionKey: positionKey(member.position) } })
      : null;
    const approvedBand = position?.gradeStatus === 'approved' && typeof position.gradeScore === 'number' ? gradeBand(position.gradeScore) : null;
    await this.noteRead(user, '/pay/mine', me.id);
    return {
      currency: stored.currency,
      qLevel: profile?.qLevel ?? null,
      gradeBand: approvedBand,
      bands: bandsFor(stored.bands, { qLevel: profile?.qLevel, gradeBand: approvedBand }),
    };
  }
}
