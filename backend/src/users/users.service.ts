/**
 * Team members of an organisation: list, create, update, change role (only to roles the actor may assign,
 * roles.ts), disable, and issue an admin password-reset link when mail is not available.
 */
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, MoreThan, Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { User } from './entities/user.entity';
import { AssignmentHistory } from '../operations/entities/assignment-history.entity';
import { historyRows } from '../operations/assignment-history.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserRole, PaginationParams } from '../shared/constants';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { canAssignRole, permissionsFor } from '../shared/roles';
import { createInvitationToken, hashInvitationToken, normalizeEmail } from '../auth/invitation-token';
import { PASSWORD_RESET_TTL_MS } from '../auth/password-reset-mail';

/** A hash no password matches, compared when an address has no account, so that answer takes as long as a wrong one. */
const NOBODYS_HASH = bcrypt.hashSync(randomBytes(32).toString('hex'), 10);

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    // For APP_BASE_URL, so a reset link points at the address people reach
    // the system by, as the reset mail's does. Optional so a unit test can
    // build the service from a repository alone.
    @Optional() private readonly config?: ConfigService,
    // Where a changed title is written down (operations/assignment-history.ts); optional for the same reason.
    @Optional() @InjectRepository(AssignmentHistory) private readonly history?: Repository<AssignmentHistory>,
  ) {}

  /** `manager`: the transaction a registration makes its organization in, so the two are saved together or not at all. */
  async create(createUserDto: CreateUserDto, organizationId?: string, manager?: EntityManager) {
    const users = manager?.getRepository(User) ?? this.usersRepository;
    const holder = await this.addressHolder(createUserDto.email, users);

    if (holder && !holder.deletedAt) {
      throw new ConflictException('User with this email already exists');
    }

    const password = await bcrypt.hash(createUserDto.password, 10);
    const belongsTo = organizationId || createUserDto.organizationId;

    // Removed from this organization and invited back: the same person, so the same account, and the tasks, logs and
    // audits from before are theirs again. Sessions and reset links from then are not.
    if (holder && holder.organizationId === belongsTo) {
      Object.assign(holder, {
        ...createUserDto,
        password,
        isActive: true,
        deletedAt: null,
        tokenVersion: (holder.tokenVersion ?? 0) + 1,
        resetPasswordToken: null,
        resetPasswordExpires: null,
      });
      return users.save(holder);
    }

    if (holder) await this.releaseAddress(holder, users);

    return users.save(users.create({ ...createUserDto, password, organizationId: belongsTo }));
  }

  /**
   * The account an address belongs to, removed ones included.
   *
   * Removing somebody keeps their row for the work that names them, and the address with it. The database counts that
   * address as taken, so a lookup that leaves removed accounts out said it was free and the save then failed.
   */
  private addressHolder(email: string, users = this.usersRepository) {
    return users.findOne({ where: { email: normalizeEmail(email) }, withDeleted: true });
  }

  /** Takes the address off an account removed elsewhere, so its owner can use it here. The rest of the row stays. */
  private releaseAddress(removed: User, users = this.usersRepository) {
    return users.update(removed.id, { email: `removed-${removed.id}@removed.invalid` });
  }

  async directory(organizationId?: string) {
    if (!organizationId) return [];

    const people = await this.usersRepository.find({
      where: { organizationId, isActive: true },
      order: { firstName: 'ASC', lastName: 'ASC' },
    });

    return people.map((person) => ({
      id: person.id,
      firstName: person.firstName,
      lastName: person.lastName,
      position: person.position,
      departmentId: person.departmentId,
      role: person.role,
      isActive: person.isActive,
    }));
  }

  async findAll(
    params: PaginationParams,
    organizationId?: string,
    userRole?: UserRole,
  ) {
    // Callers inside the application pass a plain object; the controller
    // passes a validated DTO. Defaulting here keeps an undefined page from
    // turning the offset into NaN and returning an empty list.
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 20));
    const { search, role } = params;
    const skip = (page - 1) * limit;

    const query = this.usersRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.organization', 'organization')
      .where('user.isActive = :isActive', { isActive: true });

    // Filter by organization if not super admin
    if (userRole !== UserRole.SUPER_ADMIN && organizationId) {
      query.andWhere('user.organizationId = :organizationId', {
        organizationId,
      });
    }

    // Filter by role
    if (role) {
      query.andWhere('user.role = :role', { role });
    }

    // Search
    if (search) {
      // ILIKE, not LIKE: PostgreSQL compares case-sensitively, so searching
      // for a colleague by the lower-case start of their name found nobody.
      query.andWhere(
        '(user.email ILIKE :search OR user.firstName ILIKE :search OR user.lastName ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    // Get total count
    const total = await query.getCount();

    // Get paginated results
    const users = await query
      .skip(skip)
      .take(limit)
      .orderBy('user.createdAt', 'DESC')
      .getMany();

    return {
      data: users,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string, currentUser: any) {
    const user = await this.usersRepository.findOne({
      where: { id },
      relations: ['organization'],
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    // Check permissions
    this.checkUserAccess(user, currentUser);

    return user;
  }

  // Stored emails are lowercased (User.normalizeEmail), so the lookup is too:
  // otherwise "Bat@x.mn" cannot sign in and registering it hits the unique index.
  async findByEmail(email: string) {
    return this.usersRepository.findOne({
      where: { email: normalizeEmail(email) },
      relations: ['organization'],
    });
  }

  async findById(id: string) {
    return this.usersRepository.findOne({
      where: { id },
      relations: ['organization'],
    });
  }

  /**
   * The details of a member. Nothing here decides what they can do.
   *
   * `UpdateUserDto` deliberately has no `role`, `organizationId`, `isActive`
   * or `password`; this list is the second lock, because the service is also
   * called from inside the application where no validation pipe runs. A field
   * reaching here that is not on the list is ignored rather than assigned.
   */
  private static readonly editableFields = [
    'firstName',
    'lastName',
    'email',
    'phone',
    'position',
    'profileImageUrl',
  ] as const;

  private async applyEdit(user: User, updateUserDto: UpdateUserDto, actorId?: string) {
    const positionBefore = user.position ?? null;
    const readdressed = Boolean(updateUserDto.email) && normalizeEmail(updateUserDto.email!) !== user.email;
    if (updateUserDto.email && readdressed) {
      const holder = await this.addressHolder(updateUserDto.email);
      if (holder && holder.id !== user.id) {
        if (!holder.deletedAt) throw new ConflictException('Email already in use');
        await this.releaseAddress(holder);
      }
    }

    for (const field of UsersService.editableFields) {
      const value = updateUserDto[field];
      if (value !== undefined) {
        user[field] = value;
      }
    }

    // Nobody has answered from the new address yet, and a reset link still lying in the old mailbox must not open this.
    if (readdressed) Object.assign(user, { emailVerified: false, resetPasswordToken: null, resetPasswordExpires: null });

    if (updateUserDto.language !== undefined) {
      user.language = updateUserDto.language || null;
    }

    const saved = await this.usersRepository.save(user);
    // A new title is a new position held from today: kept in the assignment history.
    if (this.history && user.organizationId && updateUserDto.position !== undefined) {
      const rows = historyRows(user.organizationId, user.id, { position: positionBefore }, { position: user.position ?? null }, actorId ?? user.id, 'account');
      if (rows.length) await this.history.save(rows.map((row) => this.history!.create(row)));
    }
    return saved;
  }

  async update(id: string, updateUserDto: UpdateUserDto, currentUser: any) {
    const user = await this.findOne(id, currentUser);
    this.assertOutranks(user, currentUser);
    if (user.id === currentUser?.id) this.refuseOwnAddress(user, updateUserDto);

    return this.applyEdit(user, updateUserDto, currentUser?.id);
  }

  /**
   * One's own address changes only with the password (changeEmail): a device left open could otherwise be used to move
   * the address, have the password reset there, and keep the account.
   */
  private refuseOwnAddress(user: User, { email }: UpdateUserDto) {
    if (email && normalizeEmail(email) !== user.email) throw apiError(ErrorCode.AuthCurrentPasswordWrong);
  }

  /** Moves the account to another address, for whoever knows its password. */
  async changeEmail(userId: string, currentPassword: string, email: string) {
    const user = await this.findById(userId);
    if (!user) throw apiError(ErrorCode.AuthUserNotFound);
    if (!(await bcrypt.compare(currentPassword, user.password))) throw apiError(ErrorCode.AuthCurrentPasswordWrong);

    return this.applyEdit(user, { email });
  }

  async updateProfile(userId: string, updateUserDto: UpdateUserDto) {
    const user = await this.findById(userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }
    this.refuseOwnAddress(user, updateUserDto);

    return this.applyEdit(user, updateUserDto);
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.findById(userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.password);
    if (!isCurrentPasswordValid) {
      throw apiError(ErrorCode.AuthCurrentPasswordWrong);
    }

    user.password = await bcrypt.hash(newPassword, 10);
    // Every other session ends: the reason to change a password is often
    // that somebody else may have it.
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    return this.usersRepository.save(user);
  }

  /**
   * Ends every session of the account: refresh tokens carry the version they
   * were issued at, so AuthService.refreshToken refuses all older ones.
   * One atomic increment, safe against a password change at the same time.
   */
  async endSessions(userId: string) {
    await this.usersRepository.update(userId, { tokenVersion: () => 'token_version + 1' });
  }

  /** Ends one sign-in, and forgets the ended ones whose tokens have run out since. One statement, safe against another. */
  async endSession(userId: string, sessionId: string, tokensEndAt: number) {
    await this.usersRepository.query(
      `UPDATE users
          SET ended_sessions = jsonb_build_object($2::text, $3::bigint) || COALESCE(
            (SELECT jsonb_object_agg(key, value) FROM jsonb_each(ended_sessions)
              WHERE value::text::bigint > extract(epoch FROM now())), '{}')
        WHERE id = $1`,
      [userId, sessionId, tokensEndAt],
    );
  }

  /**
   * Stops notices to the person's phones: when every session ends because one may be in the wrong hands, a lost phone
   * must not go on showing them. A phone that signs in again registers again (operations/push.service.ts).
   */
  async forgetPhones(userId: string) {
    await this.usersRepository.query('DELETE FROM push_devices WHERE user_id = $1', [userId]);
  }

  /** Stores the hash of a reset token. One live token per account: a new request replaces the old. */
  async setResetToken(userId: string, tokenHash: string, expiresAt: Date) {
    await this.usersRepository.update(userId, {
      resetPasswordToken: tokenHash,
      resetPasswordExpires: expiresAt,
    });
  }

  /** Marks the address as confirmed while it is still the account's; answers whether it is. */
  async markEmailVerified(userId: string, email: string) {
    const { affected } = await this.usersRepository.update({ id: userId, email }, { emailVerified: true });
    return Boolean(affected);
  }

  findByResetToken(tokenHash: string) {
    return this.usersRepository.findOne({ where: { resetPasswordToken: tokenHash } });
  }

  /**
   * Sets a new password and burns the reset token in one conditional write.
   *
   * The token hash and its expiry are part of the WHERE clause, so a second
   * request racing with the same token finds nothing to update. Returns
   * whether this call was the one that consumed it.
   */
  async completePasswordReset(userId: string, tokenHash: string, newPassword: string) {
    const result = await this.usersRepository.update(
      { id: userId, resetPasswordToken: tokenHash, resetPasswordExpires: MoreThan(new Date()) },
      {
        password: await bcrypt.hash(newPassword, 10),
        resetPasswordToken: null as unknown as undefined,
        resetPasswordExpires: null as unknown as undefined,
        tokenVersion: () => 'token_version + 1',
      },
    );

    return (result.affected ?? 0) === 1;
  }

  async remove(id: string, currentUser: any) {
    const user = await this.findOne(id, currentUser);

    // Prevent self-deletion
    if (user.id === currentUser.id) {
      throw new BadRequestException('Cannot delete your own account');
    }
    this.assertOutranks(user, currentUser);

    // Soft delete
    user.isActive = false;
    user.deletedAt = new Date();
    
    return this.usersRepository.save(user);
  }

  /**
   * Puts a removed member back.
   *
   * `remove` soft-deletes, and TypeORM hides soft-deleted rows from every
   * ordinary find — so looking the member up the usual way reported them as
   * missing and there was no way back in. The row has to be asked for
   * explicitly, and the delete mark cleared along with the flag.
   */
  async activate(id: string, currentUser: any) {
    const user = await this.usersRepository.findOne({
      where: { id },
      relations: ['organization'],
      withDeleted: true,
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    this.checkUserAccess(user, currentUser);
    this.assertOutranks(user, currentUser);

    user.isActive = true;
    user.deletedAt = null;
    return this.usersRepository.save(user);
  }

  async deactivate(id: string, currentUser: any) {
    const user = await this.findOne(id, currentUser);

    // Prevent self-deactivation
    if (user.id === currentUser.id) {
      throw new BadRequestException('Cannot deactivate your own account');
    }
    this.assertOutranks(user, currentUser);

    user.isActive = false;
    return this.usersRepository.save(user);
  }

  async getProfile(userId: string) {
    const user = await this.usersRepository.findOne({
      where: { id: userId },
      relations: ['organization'],
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async getPermissions(id: string, currentUser: any) {
    const user = await this.findOne(id, currentUser);

    // Get permissions based on role
    const permissions = this.getRolePermissions(user.role);

    return {
      userId: user.id,
      role: user.role,
      permissions,
    };
  }

  /**
   * Moves a member to another role.
   *
   * Three things have to hold: you are not editing yourself, the role you are
   * granting is one you may grant, and the role the member holds *now* is one
   * you may grant. The last is the one that is easy to miss — without it an
   * administrator could not promote a colleague past themselves but could
   * demote the person above them, which comes to the same thing.
   */
  async changeRole(id: string, role: UserRole, currentUser: any) {
    const user = await this.findOne(id, currentUser);

    if (user.id === currentUser.id) {
      throw new ForbiddenException('Cannot change your own role');
    }

    if (!canAssignRole(currentUser.role, role)) {
      throw new ForbiddenException('You cannot assign this role');
    }

    if (!canAssignRole(currentUser.role, user.role)) {
      throw new ForbiddenException('You cannot change this role');
    }

    user.role = role;
    return this.usersRepository.save(user);
  }

  /**
   * A password reset link an administrator hands over in person.
   *
   * The sign-in page's "forgot password" mails the link, and where mail is not
   * set up (MAIL_TRANSPORT=log, as on the pilot server) it reaches nobody:
   * somebody who forgot their password was locked out for good. This issues
   * the same token the mail would carry (AuthService.forgotPassword): only its
   * hash is stored, it lasts PASSWORD_RESET_TTL_MS, it works once, and a newer
   * one replaces it. The raw token is returned here, once, for the
   * administrator to pass on; it is never logged, and the audit trail records
   * request bodies, not answers.
   *
   * Not for yourself (your account page changes your password), not for an
   * inactive account, and not for anyone whose role you could not assign: an
   * administrator must not be able to take over the account above them.
   */
  async issuePasswordResetLink(id: string, currentUser: any) {
    const user = await this.findOne(id, currentUser);

    if (user.id === currentUser.id) {
      throw apiError(ErrorCode.ValidationFailed, 'id');
    }
    if (!canAssignRole(currentUser.role, user.role)) {
      throw apiError(ErrorCode.AccessDenied);
    }
    if (!user.isActive) {
      throw apiError(ErrorCode.AuthAccountInactive);
    }

    const token = createInvitationToken();
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
    await this.setResetToken(user.id, hashInvitationToken(token), expiresAt);

    // The link the mail would carry (passwordResetMail); null where no public
    // address is configured, and the web then builds it from its own.
    const base = (this.config?.get<string>('APP_BASE_URL') ?? '').replace(/\/$/, '');
    return { token, expiresAt, link: base ? `${base}/reset-password/${token}` : null };
  }

  async validateUser(email: string, password: string): Promise<User | null> {
    const user = await this.findByEmail(email);
    
    if (!user) {
      // Answered at once, an unknown address told whoever asked which addresses have an account.
      await bcrypt.compare(password, NOBODYS_HASH);
      return null;
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    
    if (!isPasswordValid) {
      return null;
    }

    return user;
  }

  /**
   * Acting on somebody else's account (edit, remove, deactivate, activate)
   * needs the same rank as giving them their role: an admin who could change
   * the organization_admin's email could take the account over through
   * forgot-password. One's own record is always reachable.
   */
  private assertOutranks(user: User, currentUser: any) {
    if (user.id !== currentUser?.id && !canAssignRole(currentUser?.role, user.role)) {
      throw apiError(ErrorCode.AccessDenied);
    }
  }

  private checkUserAccess(user: User, currentUser: any) {
    // Super admin can access all users
    if (currentUser.role === UserRole.SUPER_ADMIN) {
      return;
    }

    // Organization admin can only access users in their organization
    if (
      (currentUser.role === UserRole.ORGANIZATION_ADMIN || currentUser.role === UserRole.ADMIN) &&
      user.organizationId === currentUser.organizationId
    ) {
      return;
    }

    // Anybody may reach their own record, whatever their role. Checking for
    // one specific role here locked managers and viewers out of themselves.
    if (user.id === currentUser.id) {
      return;
    }

    throw new ForbiddenException('Access denied');
  }

  /**
   * What this role may do.
   *
   * The list comes from `shared/roles.ts`, which is also what
   * `PermissionsGuard` enforces — so the capabilities the client is told about
   * are the same ones the server will actually allow. Before, this was a
   * hand-written second list that named questionnaires and responses, modules
   * this system does not have.
   */
  private getRolePermissions(role: UserRole): string[] {
    return permissionsFor(role);
  }
}
