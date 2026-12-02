/**
 * Set-up by organisation type (PLAN_V2 M11): applies a template's plan (org-templates.ts) to the caller's
 * organisation - branches, departments (placed in the first branch), skills catalogue, positions with their
 * requirements - adding only what is missing, and records the type and answers (settings `setup`). Applying it again
 * adds nothing that is already there. For administrators (org:update). `preview` says what would be added first.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Organization } from '../organizations/entities/organization.entity';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { Department } from './entities/department.entity';
import { OrgBranch } from './entities/people.entity';
import { PositionRequirement, SkillCatalogItem } from './entities/skill.entity';
import { setOrganizationSetting } from './organization-settings';
import { Language, missingOnly, ORG_TYPES, OrgType, planFor } from './org-templates';
import { positionKey } from './skills';

type CurrentUser = { id?: string; organizationId?: string };

@Injectable()
export class OrgSetupService {
  constructor(
    @InjectRepository(OrgBranch) private readonly branches: Repository<OrgBranch>,
    @InjectRepository(Department) private readonly departments: Repository<Department>,
    @InjectRepository(SkillCatalogItem) private readonly catalog: Repository<SkillCatalogItem>,
    @InjectRepository(PositionRequirement) private readonly positions: Repository<PositionRequirement>,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
  ) {}

  private async gather(input: Record<string, unknown>, user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    const type = ORG_TYPES.includes(input.type as OrgType) ? (input.type as OrgType) : null;
    if (!type) throw apiError(ErrorCode.ValidationFailed, 'type');
    const language: Language = input.language === 'en' ? 'en' : 'mn';
    const organizationId = user.organizationId;
    const plan = planFor(type, { branches: input.branches, departments: input.departments }, language);
    const [branches, departments, skills, positions] = await Promise.all([
      this.branches.find({ where: { organizationId }, select: ['id', 'name'] }),
      this.departments.find({ where: { organizationId }, select: ['id', 'name'] }),
      this.catalog.find({ where: { organizationId }, select: ['name'] }),
      this.positions.find({ where: { organizationId }, select: ['positionKey'] }),
    ]);
    const known = new Set(positions.map((row) => row.positionKey));
    return {
      type,
      organizationId,
      existingBranches: branches,
      add: {
        branches: missingOnly(plan.branches, branches.map((b) => b.name)),
        departments: missingOnly(plan.departments, departments.map((d) => d.name)),
        skills: plan.skills.filter((s) => missingOnly([s.name], skills.map((k) => k.name)).length),
        positions: plan.positions.filter((p) => !known.has(positionKey(p.position))),
      },
    };
  }

  /** What applying would add, nothing written. */
  async preview(input: Record<string, unknown>, user: CurrentUser) {
    const { type, add } = await this.gather(input, user);
    return { type, ...add };
  }

  async apply(input: Record<string, unknown>, user: CurrentUser) {
    const { type, organizationId, existingBranches, add } = await this.gather(input, user);
    const createdBranches = await this.branches.save(
      add.branches.map((name, index) => this.branches.create({ organizationId, name, position: existingBranches.length + index })),
    );
    const firstBranch = existingBranches[0]?.id ?? createdBranches[0]?.id ?? null;
    await this.departments.save(add.departments.map((name) => this.departments.create({ organizationId, name, branchId: firstBranch })));
    await this.catalog.save(add.skills.map((skill) => this.catalog.create({ organizationId, name: skill.name, group: skill.group, description: '' })));
    await this.positions.save(
      add.positions.map((p) =>
        this.positions.create({
          organizationId,
          position: p.position,
          positionKey: positionKey(p.position),
          jobFamily: p.jobFamily,
          requirements: p.requirements,
          description: '',
          gradeStatus: 'none',
          updatedBy: user.id,
        }),
      ),
    );
    await setOrganizationSetting(this.organizations, organizationId, 'setup', {
      type,
      answers: { branches: input.branches ?? 1, departments: input.departments ?? null },
      appliedAt: new Date().toISOString(),
    });
    return { type, added: { branches: add.branches.length, departments: add.departments.length, skills: add.skills.length, positions: add.positions.length } };
  }
}
