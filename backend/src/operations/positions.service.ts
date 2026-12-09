/**
 * Positions as records (PLAN_V2 M1; rules in positions.ts): the structure of positions (unit, seats, reports-to) and
 * the extra positions people hold besides their main one. The position row itself is position_requirements, shared
 * with SkillsService (requirements, job family, grade) and CareerService (what a promotion into it asks): this
 * service only reads and writes the structure fields and the extras.
 *
 * Main positions stay on users.position: whoever changes a person's title (account, profile, promotion) still does
 * so there, and the seats are counted from it.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { User } from '../users/entities/user.entity';
import { Department } from './entities/department.entity';
import { PositionExtra, PositionRequirement } from './entities/skill.entity';
import { gradeBand } from './jobs';
import { NotificationsService } from './notifications.service';
import { cleanPlace, extraRefusal, makesLoop, positionTree, seats, TreeNode } from './positions';
import { positionKey } from './skills';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

const nameOf = (person: Pick<User, 'firstName' | 'lastName'>) => `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim();

@Injectable()
export class PositionsService {
  constructor(
    @InjectRepository(PositionRequirement) private readonly positions: Repository<PositionRequirement>,
    @InjectRepository(PositionExtra) private readonly extras: Repository<PositionExtra>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Department) private readonly departments: Repository<Department>,
    private readonly notifications: NotificationsService,
  ) {}

  private me(user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { id: user.id, organizationId: user.organizationId };
  }

  /**
   * Every position as a tree by reports-to, each with its unit, grade, seats, and who holds it - mainly and as an
   * extra. Titles people carry that have no row yet are shown at the top, with no seats set, so nobody is missing.
   */
  async structure(user: CurrentUser) {
    const { organizationId } = this.me(user);
    const [rows, people, departments, extras] = await Promise.all([
      this.positions.find({ where: { organizationId } }),
      this.users.find({ where: { organizationId, isActive: true }, select: ['id', 'firstName', 'lastName', 'position'] }),
      this.departments.find({ where: { organizationId }, select: ['id', 'name'] }),
      this.extras.find({ where: { organizationId, endedAt: IsNull() }, order: { startedAt: 'ASC' } }),
    ]);
    const departmentName = new Map(departments.map((department) => [department.id, department.name]));
    const holders = new Map<string, Array<{ id: string; name: string }>>();
    for (const person of people) {
      const key = positionKey(person.position);
      if (key) holders.set(key, [...(holders.get(key) ?? []), { id: person.id, name: nameOf(person) }]);
    }
    const personName = new Map(people.map((person) => [person.id, nameOf(person)]));
    const known = new Set(rows.map((row) => row.positionKey));
    // A title carried - as a main or an extra position - with no row yet: shown with no structure, so a position
    // somebody holds is never missing from the tree.
    const carried = new Map<string, string>();
    for (const extra of extras) carried.set(extra.positionKey, extra.position);
    for (const person of people) if (positionKey(person.position)) carried.set(positionKey(person.position), person.position!.trim());
    const untitled = [...carried.keys()]
      .filter((key) => !known.has(key))
      .map((key) => ({
        positionKey: key,
        position: carried.get(key)!,
        reportsToKey: null,
        departmentId: null,
        headcount: null,
        jobFamily: null,
        gradeScore: null,
      }));
    const all = [...rows, ...untitled] as Array<
      Pick<PositionRequirement, 'positionKey' | 'position' | 'reportsToKey' | 'departmentId' | 'headcount' | 'jobFamily' | 'gradeScore'>
    >;
    const shape = (node: TreeNode<(typeof all)[number]>): unknown => {
      const { row } = node;
      const main = holders.get(row.positionKey) ?? [];
      return {
        position: row.position,
        positionKey: row.positionKey,
        reportsTo: row.reportsToKey ?? null,
        departmentId: row.departmentId ?? null,
        departmentName: row.departmentId ? (departmentName.get(row.departmentId) ?? null) : null,
        jobFamily: row.jobFamily ?? null,
        gradeBand: typeof row.gradeScore === 'number' ? gradeBand(row.gradeScore) : null,
        seats: seats(row.headcount, main.length),
        holders: main.sort((a, b) => a.name.localeCompare(b.name)),
        extraHolders: extras
          .filter((extra) => extra.positionKey === row.positionKey && personName.has(extra.userId))
          .map((extra) => ({ id: extra.id, userId: extra.userId, name: personName.get(extra.userId)!, startedAt: extra.startedAt })),
        children: node.children.map(shape),
      };
    };
    return positionTree(all).map(shape);
  }

  /**
   * Sets where a position sits: its unit, seats and the position it reports to (only the fields sent change). The
   * row is made if the title has none yet, and so is the parent's when it is a title somebody carries without a row
   * (the structure shows those, so they can be picked). A unit not of this organisation, a parent nobody holds and
   * no row names, or a loop is refused.
   */
  async setPlace(input: Record<string, unknown>, user: CurrentUser) {
    const me = this.me(user);
    const title = typeof input?.position === 'string' ? input.position.trim().slice(0, 120) : '';
    if (!title) throw apiError(ErrorCode.ValidationFailed, 'position');
    const place = cleanPlace(input ?? {});
    if ('invalid' in place) throw apiError(ErrorCode.ValidationFailed, place.invalid);
    const key = positionKey(title);
    const rows = await this.positions.find({ where: { organizationId: me.organizationId } });
    const row =
      rows.find((existing) => existing.positionKey === key) ??
      this.positions.create({ organizationId: me.organizationId, positionKey: key, position: title, requirements: [], description: '', gradeStatus: 'none' });
    if (place.departmentId) {
      const department = await this.departments.findOne({ where: { id: place.departmentId, organizationId: me.organizationId }, select: ['id'] });
      if (!department) throw apiError(ErrorCode.ValidationFailed, 'departmentId');
    }
    if (place.reportsTo) {
      if (makesLoop(rows, key, place.reportsTo)) throw apiError(ErrorCode.ValidationFailed, 'reportsTo');
      if (!rows.some((existing) => existing.positionKey === place.reportsTo)) {
        const carried = await this.carriedTitle(me.organizationId, place.reportsTo);
        if (!carried) throw apiError(ErrorCode.ValidationFailed, 'reportsTo');
        await this.positions.save(
          this.positions.create({ organizationId: me.organizationId, positionKey: place.reportsTo, position: carried, requirements: [], description: '', gradeStatus: 'none', updatedBy: me.id }),
        );
      }
    }
    if (place.departmentId !== undefined) row.departmentId = place.departmentId;
    if (place.headcount !== undefined) row.headcount = place.headcount;
    if (place.reportsTo !== undefined) row.reportsToKey = place.reportsTo;
    row.updatedBy = me.id;
    await this.positions.save(row);
    return this.structure(user);
  }

  /** The title as somebody in the organisation carries it (main or open extra position), or null when nobody does. */
  private async carriedTitle(organizationId: string, key: string) {
    const [people, extra] = await Promise.all([
      this.users.find({ where: { organizationId, isActive: true }, select: ['id', 'position'] }),
      this.extras.findOne({ where: { organizationId, positionKey: key, endedAt: IsNull() } }),
    ]);
    const holder = people.find((person) => positionKey(person.position) === key);
    return holder?.position?.trim() || extra?.position || null;
  }

  /** A person's extra positions, open first and then ended, newest first; or every open one in the organisation. */
  async listExtras(userId: string | undefined, user: CurrentUser) {
    const { organizationId } = this.me(user);
    const rows = await this.extras.find({
      where: userId ? { organizationId, userId } : { organizationId, endedAt: IsNull() },
      order: { startedAt: 'DESC' },
    });
    return rows.sort((a, b) => Number(Boolean(a.endedAt)) - Number(Boolean(b.endedAt)));
  }

  /** Gives a person an extra position (positions.ts extraRefusal); they are told. */
  async addExtra(input: { userId?: unknown; position?: unknown }, user: CurrentUser) {
    const me = this.me(user);
    const title = typeof input?.position === 'string' ? input.position.trim().slice(0, 120) : '';
    if (!title) throw apiError(ErrorCode.ValidationFailed, 'position');
    const userId = typeof input?.userId === 'string' ? input.userId : '';
    const person = userId
      ? await this.users.findOne({ where: { id: userId, organizationId: me.organizationId, isActive: true }, select: ['id', 'position'] })
      : null;
    if (!person) throw apiError(ErrorCode.ValidationFailed, 'userId');
    const key = positionKey(title);
    const open = await this.extras.find({ where: { organizationId: me.organizationId, userId: person.id, endedAt: IsNull() } });
    const refusal = extraRefusal(person, key, open);
    if (refusal) throw apiError(ErrorCode.ValidationFailed, refusal === 'too_many' ? 'extras' : 'position');
    const known = await this.positions.findOne({ where: { organizationId: me.organizationId, positionKey: key }, select: ['id', 'position'] });
    const saved = await this.extras.save(
      this.extras.create({
        organizationId: me.organizationId,
        userId: person.id,
        positionKey: key,
        position: known?.position ?? title,
        startedAt: new Date(),
        assignedBy: me.id,
      }),
    );
    await this.tell(person.id, me.organizationId, saved, 'raised.extraPositionGiven');
    return saved;
  }

  /** Ends an extra position: kept, with when and by whom it ended. */
  async endExtra(id: string, user: CurrentUser) {
    const me = this.me(user);
    const extra = await this.extras.findOne({ where: { id, organizationId: me.organizationId } });
    if (!extra) throw apiError(ErrorCode.ResourceNotFound, 'Position');
    if (extra.endedAt) throw apiError(ErrorCode.RequestState);
    Object.assign(extra, { endedAt: new Date(), endedBy: me.id });
    const saved = await this.extras.save(extra);
    await this.tell(extra.userId, me.organizationId, saved, 'raised.extraPositionEnded');
    return saved;
  }

  /** One notice to the person; a failed delivery never undoes the change. */
  private async tell(userId: string, organizationId: string, extra: PositionExtra, titleKey: string) {
    const wording: Record<string, string> = {
      'raised.extraPositionGiven': 'You were given an extra position: {{title}}',
      'raised.extraPositionEnded': 'Your extra position ended: {{title}}',
    };
    try {
      await this.notifications.notify({
        userId,
        organizationId,
        title: wording[titleKey].replace('{{title}}', extra.position),
        titleKey,
        titleParams: { title: extra.position },
        body: '',
        link: '/profile',
        sourceType: 'position_extra',
        sourceId: `${extra.id}:${titleKey}`,
      });
    } catch {
      // The change stands either way.
    }
  }
}
