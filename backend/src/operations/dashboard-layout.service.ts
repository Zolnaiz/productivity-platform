/**
 * Keeps each person's home page layout (PLAN_V2 M10; rules in dashboard-layout.ts) on their profile, so it follows
 * them from one browser to another. Only the person reads or changes their own; nobody else's is addressable.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { cleanLayout, WidgetPlace } from './dashboard-layout';
import { PersonProfile } from './entities/people.entity';

type CurrentUser = { id?: string; organizationId?: string };

@Injectable()
export class DashboardLayoutService {
  constructor(@InjectRepository(PersonProfile) private readonly profiles: Repository<PersonProfile>) {}

  /** My layout: every widget once, in my order (the default when I never arranged it). */
  async mine(user: CurrentUser): Promise<WidgetPlace[]> {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    const profile = await this.profiles.findOne({
      where: { organizationId: user.organizationId, userId: user.id },
      select: ['id', 'dashboardLayout'],
    });
    return cleanLayout(profile?.dashboardLayout);
  }

  /** Saves my layout as sent, cleaned; a profile is made for somebody who has none yet. */
  async save(input: unknown, user: CurrentUser): Promise<WidgetPlace[]> {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    const layout = cleanLayout(input);
    const profile =
      (await this.profiles.findOne({ where: { organizationId: user.organizationId, userId: user.id } })) ??
      this.profiles.create({ organizationId: user.organizationId, userId: user.id, skills: [], showAge: false });
    profile.dashboardLayout = layout;
    await this.profiles.save(profile);
    return layout;
  }
}
