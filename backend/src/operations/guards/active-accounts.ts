/**
 * Cached account lookup for OperationsAuthGuard: whether the user behind a verified access token is still active,
 * and which session version it is on. Answers are kept for 30 seconds, so a deactivation, deletion or sign-out
 * reaches every route within that time without a database query on each request.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../users/entities/user.entity';

/** What the guard compares a token with; null when the account no longer exists (deleted rows are not found). */
export type AccountState = { isActive: boolean; tokenVersion: number };

const CACHE_MS = 30_000;
/** A ceiling so a flood of distinct ids cannot grow the map without bound; past it the cache starts over. */
const MAX_ENTRIES = 10_000;

@Injectable()
export class ActiveAccounts {
  private readonly cache = new Map<string, { state: AccountState | null; until: number }>();

  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  /**
   * `tokenVersion` is the version the token carries: one newer than the cached answer means the account moved on
   * (a fresh sign-in after a sign-out or password change), so the row is read again rather than refusing it.
   */
  async find(userId: string, tokenVersion?: number): Promise<AccountState | null> {
    const now = Date.now();
    const cached = this.cache.get(userId);
    const outdated = tokenVersion !== undefined && cached?.state && tokenVersion > cached.state.tokenVersion;
    if (cached && cached.until > now && !outdated) {
      return cached.state;
    }

    const row = await this.users.findOne({
      where: { id: userId },
      select: { id: true, isActive: true, tokenVersion: true },
    });
    const state = row ? { isActive: row.isActive, tokenVersion: row.tokenVersion ?? 0 } : null;

    if (this.cache.size >= MAX_ENTRIES) {
      this.cache.clear();
    }
    this.cache.set(userId, { state, until: now + CACHE_MS });
    return state;
  }
}
