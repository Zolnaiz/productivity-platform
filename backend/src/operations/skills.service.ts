/**
 * Skills (PLAN_V2 M4): the catalogue, what each position needs, each person's gaps and the training needs they add up
 * to, and "who can do what". Loads one organisation's rows and asks skills.ts. People's own skills are read from
 * their profiles (person_profiles.skills); this service never writes them.
 *
 * Who sees what: the catalogue, the requirements and the search are for everybody; the gaps are for whoever runs
 * others' work (workload:read) - and each person sees their own.
 */
import { forwardRef, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { hasPermission } from '../shared/roles';
import { User } from '../users/entities/user.entity';
import { PersonProfile } from './entities/people.entity';
import { PositionRequirement, SkillCatalogItem } from './entities/skill.entity';
import { cleanCatalogItem, cleanRequirements, findPeople, gapsFor, positionKey, trainingNeeds } from './skills';
import { cleanFactors, cleanLevels, compareInFamily, gradeBand, gradeScore } from './jobs';
import { cleanCareerLimits, cleanRequiredCertificates } from './career';
import { cleanSections, missingSections } from './job-description';
import { ApprovalsService } from './approvals.service';
import { Organization } from '../organizations/entities/organization.entity';
import { setOrganizationSetting } from './organization-settings';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

/** Postgres's code for a unique constraint: a skill already in the catalogue. */
const isUniqueViolation = (error: unknown) => (error as { code?: string })?.code === '23505';

@Injectable()
export class SkillsService {
  constructor(
    @InjectRepository(SkillCatalogItem) private readonly catalog: Repository<SkillCatalogItem>,
    @InjectRepository(PositionRequirement) private readonly positions: Repository<PositionRequirement>,
    @InjectRepository(PersonProfile) private readonly profiles: Repository<PersonProfile>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
    // approvals.service.ts reaches back here to apply an approved grade, so the import is circular: resolved late.
    @Inject(forwardRef(() => ApprovalsService)) private readonly approvals: ApprovalsService,
  ) {}

  private me(user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { id: user.id, organizationId: user.organizationId, role: user.role };
  }

  listCatalog(user: CurrentUser) {
    const { organizationId } = this.me(user);
    return this.catalog.find({ where: { organizationId }, order: { group: 'ASC', name: 'ASC' } });
  }

  async addToCatalog(input: unknown, user: CurrentUser) {
    const { organizationId } = this.me(user);
    const item = cleanCatalogItem(input);
    if (!item) throw apiError(ErrorCode.ValidationFailed, 'skill');
    try {
      await this.catalog.save(this.catalog.create({ organizationId, ...item }));
    } catch (error) {
      if (isUniqueViolation(error)) throw apiError(ErrorCode.ValidationFailed, 'name');
      throw error;
    }
    return this.listCatalog(user);
  }

  async removeFromCatalog(id: string, user: CurrentUser) {
    const { organizationId } = this.me(user);
    const item = await this.catalog.findOne({ where: { id, organizationId } });
    if (!item) throw apiError(ErrorCode.ResourceNotFound, 'Skill');
    // People keep the level they had: the profile is a record, the catalogue a list to choose from.
    await this.catalog.softRemove(item);
    return this.listCatalog(user);
  }

  /** Every position with its requirements, including titles people carry that have none yet. */
  async listPositions(user: CurrentUser) {
    const { organizationId } = this.me(user);
    const [rows, members, organization] = await Promise.all([
      this.positions.find({ where: { organizationId }, order: { position: 'ASC' } }),
      this.users.find({ where: { organizationId, isActive: true }, select: ['position'] }),
      this.organizations.findOne({ where: { id: organizationId } }),
    ]);
    // What each description still lacks of the organisation's template (job-description.ts); nothing without one.
    const sections = cleanSections((organization?.settings?.jobDescription as { sections?: unknown } | undefined)?.sections);
    const known = new Set(rows.map((row) => row.positionKey));
    const untitled = [...new Map(members.filter((m) => positionKey(m.position) && !known.has(positionKey(m.position))).map((m) => [positionKey(m.position), m.position!.trim()])).values()];
    const graded = rows.map((row) => ({
      position: row.position,
      requirements: row.requirements,
      jobFamily: row.jobFamily ?? null,
      description: row.description ?? '',
      gradeFactors: row.gradeFactors ?? null,
      gradeScore: row.gradeScore ?? null,
      gradeBand: typeof row.gradeScore === 'number' ? gradeBand(row.gradeScore) : null,
      gradeStatus: row.gradeStatus ?? 'none',
      minQLevel: row.minQLevel ?? null,
      minYears: row.minYears ?? null,
      minRating: row.minRating ?? null,
      requiredCertificates: row.requiredCertificates ?? [],
      requiredTrainings: row.requiredTrainings ?? [],
      missingSections: missingSections(row.description, sections),
      // Where it sits (positions.ts; set through /positions/place).
      departmentId: row.departmentId ?? null,
      headcount: row.headcount ?? null,
      reportsTo: row.reportsToKey ?? null,
    }));
    return [
      // Each position read beside the scored positions of its family (jobs.ts compareInFamily).
      ...graded.map((row) => ({
        ...row,
        family: compareInFamily(graded, row.jobFamily).map(({ position, gradeScore: score, gradeBand: band }) => ({ position, gradeScore: score, gradeBand: band })),
      })),
      ...untitled.sort().map((position) => ({
        position,
        requirements: [],
        jobFamily: null,
        description: '',
        gradeFactors: null,
        gradeScore: null,
        gradeBand: null,
        gradeStatus: 'none',
        minQLevel: null,
        minYears: null,
        minRating: null,
        requiredCertificates: [],
        requiredTrainings: [],
        missingSections: sections,
        departmentId: null,
        headcount: null,
        reportsTo: null,
        family: [],
      })),
    ];
  }

  private async positionRow(position: unknown, organizationId: string) {
    const title = typeof position === 'string' ? position.trim().slice(0, 120) : '';
    if (!title) throw apiError(ErrorCode.ValidationFailed, 'position');
    const key = positionKey(title);
    const existing = await this.positions.findOne({ where: { organizationId, positionKey: key } });
    return existing ?? this.positions.create({ organizationId, positionKey: key, position: title, requirements: [], description: '', gradeStatus: 'none' });
  }

  /**
   * Sets what a position needs and, if given, its job family and description. A position left with nothing at all
   * (no requirements, family, description or grade) is removed.
   */
  async setPosition(
    input: {
      position?: unknown;
      requirements?: unknown;
      jobFamily?: unknown;
      description?: unknown;
      minQLevel?: unknown;
      minYears?: unknown;
      minRating?: unknown;
      requiredCertificates?: unknown;
      requiredTrainings?: unknown;
    },
    user: CurrentUser,
  ) {
    const me = this.me(user);
    const row = await this.positionRow(input?.position, me.organizationId);
    row.position = String(input.position).trim().slice(0, 120);
    if (input?.requirements !== undefined) row.requirements = cleanRequirements(input.requirements);
    if (input?.jobFamily !== undefined) row.jobFamily = typeof input.jobFamily === 'string' && input.jobFamily.trim() ? input.jobFamily.trim().slice(0, 80) : null;
    if (input?.description !== undefined) row.description = typeof input.description === 'string' ? input.description.trim().slice(0, 4000) : '';
    // What a promotion into it asks besides skills (career.ts): only the limits that were sent change.
    const limits = cleanCareerLimits(input as Record<string, unknown>);
    if (input?.minQLevel !== undefined) row.minQLevel = limits.minQLevel;
    if (input?.minYears !== undefined) row.minYears = limits.minYears;
    if (input?.minRating !== undefined) row.minRating = limits.minRating;
    if (input?.requiredCertificates !== undefined) row.requiredCertificates = cleanRequiredCertificates(input.requiredCertificates);
    // The same rule as certificates: trimmed names, each once, at most ten.
    if (input?.requiredTrainings !== undefined) row.requiredTrainings = cleanRequiredCertificates(input.requiredTrainings);
    row.updatedBy = me.id;
    const empty =
      !row.requirements.length &&
      !row.jobFamily &&
      !row.description &&
      row.gradeStatus === 'none' &&
      !row.gradeFactors &&
      !row.minQLevel &&
      !row.minYears &&
      !row.minRating &&
      !row.requiredCertificates?.length &&
      !row.requiredTrainings?.length &&
      // A place in the structure is something too (positions.ts): a position with only that stays.
      !row.departmentId &&
      row.headcount == null &&
      !row.reportsToKey;
    if (empty) {
      if (row.id) await this.positions.remove(row);
    } else {
      await this.positions.save(row);
    }
    return this.listPositions(user);
  }

  /**
   * Proposes a grade for a position from the six factors (jobs.ts) and sends it for approval (approvals.ts,
   * job_grade). The request is made first, so a grade nobody can approve is never left half-proposed.
   */
  async proposeGrade(input: { position?: unknown; factors?: unknown }, user: CurrentUser) {
    const me = this.me(user);
    const factors = cleanFactors(input?.factors);
    if (!factors) throw apiError(ErrorCode.ValidationFailed, 'factors');
    const row = await this.positionRow(input?.position, me.organizationId);
    if (row.gradeStatus === 'proposed') throw apiError(ErrorCode.RequestState);
    const score = gradeScore(factors);
    await this.approvals.create('job_grade', { positionKey: row.positionKey, subject: `${row.position}: ${gradeBand(score)} (${score.toFixed(2)})` }, user);
    Object.assign(row, { gradeFactors: factors, gradeScore: score, gradeStatus: 'proposed', updatedBy: me.id });
    await this.positions.save(row);
    return this.listPositions(user);
  }

  /** The approver's decision, made through the approval request (approvals.service.ts). */
  async approveGrade(key: string, approver: CurrentUser) {
    const me = this.me(approver);
    const row = await this.positions.findOne({ where: { organizationId: me.organizationId, positionKey: key } });
    if (!row) throw apiError(ErrorCode.ResourceNotFound, 'Position');
    Object.assign(row, { gradeStatus: 'approved', gradedBy: me.id, gradedAt: new Date() });
    await this.positions.save(row);
  }

  /** A returned grade can be changed and proposed again; the factors stay as a starting point. */
  async returnGrade(key: string, approver: CurrentUser) {
    const me = this.me(approver);
    await this.positions.update({ organizationId: me.organizationId, positionKey: key }, { gradeStatus: 'none' });
  }

  /** The standards of Q1-Q5, as the organisation wrote them (jobs.ts cleanLevels gives defaults). */
  async levels(user: CurrentUser) {
    const { organizationId } = this.me(user);
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    return cleanLevels(organization?.settings?.levels);
  }

  /** The organisation's job description headings (job-description.ts); empty when it has not set any. */
  async descriptionTemplate(user: CurrentUser) {
    const { organizationId } = this.me(user);
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    return { sections: cleanSections((organization?.settings?.jobDescription as { sections?: unknown } | undefined)?.sections) };
  }

  async setDescriptionTemplate(input: { sections?: unknown }, user: CurrentUser) {
    const { organizationId } = this.me(user);
    const template = { sections: cleanSections(input?.sections) };
    // Only this key, in one statement (organization-settings.ts).
    await setOrganizationSetting(this.organizations, organizationId, 'jobDescription', template);
    return template;
  }

  async setLevels(input: unknown, user: CurrentUser) {
    const { organizationId } = this.me(user);
    const levels = cleanLevels(input);
    // Only this key, in one statement (organization-settings.ts).
    await setOrganizationSetting(this.organizations, organizationId, 'levels', levels);
    return levels;
  }

  private async peopleWithSkills(organizationId: string) {
    const [members, profiles] = await Promise.all([
      this.users.find({ where: { organizationId, isActive: true }, select: ['id', 'position'] }),
      this.profiles.find({ where: { organizationId }, select: ['userId', 'skills'] }),
    ]);
    const skillsOf = new Map(profiles.map((profile) => [profile.userId, profile.skills ?? []]));
    return members.map((member) => ({ userId: member.id, position: member.position ?? '', skills: skillsOf.get(member.id) ?? [] }));
  }

  /**
   * Each person's gaps against their position, and the training needs they add up to. A manager sees everybody;
   * anybody else sees only themselves (and the needs are then theirs alone).
   */
  async gaps(user: CurrentUser) {
    const me = this.me(user);
    const [people, rows] = await Promise.all([
      this.peopleWithSkills(me.organizationId),
      this.positions.find({ where: { organizationId: me.organizationId } }),
    ]);
    const needs = new Map(rows.map((row) => [row.positionKey, row.requirements]));
    const visible = hasPermission(me.role, 'workload:read') ? people : people.filter((person) => person.userId === me.id);
    const byPerson = visible.map((person) => ({
      userId: person.userId,
      position: person.position,
      gaps: gapsFor(person.skills, needs.get(positionKey(person.position)) ?? []),
    }));
    return { people: byPerson, needs: trainingNeeds(byPerson) };
  }

  /** "Who can do what": everybody with the skill at `minLevel` or above, strongest first. */
  async search(skill: string, minLevel: number, user: CurrentUser) {
    const { organizationId } = this.me(user);
    return findPeople(await this.peopleWithSkills(organizationId), skill, minLevel);
  }
}
