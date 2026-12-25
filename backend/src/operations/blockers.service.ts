/**
 * What stands in the way of the work (/blockers): recorded at the morning meeting, on the screen everybody is looking
 * at (web pages/WallPage.tsx), and cleared there when it is gone. Each organisation sees only its own.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { CreateBlockerDto } from './dto/blockers.dto';
import { Blocker } from './entities/blocker.entity';
import { Department } from './entities/department.entity';

type CurrentUser = { id?: string; organizationId?: string };

@Injectable()
export class BlockersService {
  constructor(
    @InjectRepository(Blocker) private readonly blockers: Repository<Blocker>,
    @InjectRepository(Department) private readonly departments: Repository<Department>,
  ) {}

  private who(user: CurrentUser) {
    if (!user?.organizationId || !user.id) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { organizationId: user.organizationId, me: user.id };
  }

  /** The open ones, the longest standing first. */
  list(user: CurrentUser) {
    const { organizationId } = this.who(user);
    return this.blockers.find({ where: { organizationId, clearedAt: IsNull() }, order: { createdAt: 'ASC' } });
  }

  async add(body: CreateBlockerDto, user: CurrentUser) {
    const { organizationId, me } = this.who(user);
    const place = body.place.trim();
    if (!place) throw apiError(ErrorCode.ValidationFailed, 'place');
    if (body.departmentId && !(await this.departments.findOne({ where: { id: body.departmentId, organizationId } }))) {
      throw apiError(ErrorCode.ResourceNotFound, 'Department');
    }
    await this.blockers.save(
      this.blockers.create({ organizationId, kind: body.kind, place, departmentId: body.departmentId ?? null, reportedBy: me }),
    );
    return this.list(user);
  }

  /** Clearing one twice changes nothing: who cleared it first stays. */
  async clear(id: string, user: CurrentUser) {
    const { organizationId, me } = this.who(user);
    const blocker = await this.blockers.findOne({ where: { id, organizationId } });
    if (!blocker) throw apiError(ErrorCode.ResourceNotFound, 'Blocker');
    if (!blocker.clearedAt) await this.blockers.save(Object.assign(blocker, { clearedAt: new Date(), clearedBy: me }));
    return this.list(user);
  }
}
