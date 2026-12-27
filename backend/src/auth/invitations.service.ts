import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThan, MoreThan, Repository } from 'typeorm';
import { Invitation } from './entities/invitation.entity';
import { UsersService } from '../users/users.service';
import { Organization } from '../organizations/entities/organization.entity';
import { MAILER, Mailer } from '../shared/mail/mailer';
import { interpolate, MailLanguage, mailLanguageOf } from '../shared/mail/wording';
import { UserRole } from '../shared/constants';
import { canAssignRole } from '../shared/roles';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import {
  createInvitationToken,
  hashInvitationToken,
  hashesMatch,
  invitationExpiry,
  normalizeEmail,
} from './invitation-token';

/** The invitation, in each language an organization can work in. */
const INVITATION_MAIL: Record<MailLanguage, Record<'subject' | 'invited' | 'open' | 'code' | 'expiry', string>> = {
  en: {
    subject: 'You have been invited to the productivity platform',
    invited: 'Somebody has invited you to their workspace.',
    open: 'Open this link to accept it:\n{{link}}',
    code: 'Your invitation code is: {{token}}',
    expiry: 'The invitation expires; ask whoever invited you to reissue it if it has.',
  },
  mn: {
    subject: 'Таныг бүтээмжийн платформд урьж байна',
    invited: 'Таныг байгууллагынхаа ажлын орчинд урьсан байна.',
    open: 'Урилгыг хүлээн авахын тулд энэ холбоосыг нээнэ үү:\n{{link}}',
    code: 'Таны урилгын код: {{token}}',
    expiry: 'Урилга хугацаатай. Хугацаа нь дууссан бол таныг урьсан хүнээс дахин илгээхийг хүснэ үү.',
  },
};

/** Deliberately plain: the spreadsheet's errors are reported, not thrown. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface BulkInviteRow {
  email: string;
  role: string;
}

export type BulkInviteError =
  | 'email_invalid'
  | 'duplicate_in_file'
  | 'role_invalid'
  | 'role_not_allowed'
  | 'email_taken';

export interface BulkInviteResult {
  row: number;
  email: string;
  role: string;
  status: 'ok' | 'error';
  error?: BulkInviteError;
}

interface Inviter {
  id?: string;
  organizationId?: string;
  role?: string;
}


@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);

  constructor(
    @InjectRepository(Invitation) private readonly invitations: Repository<Invitation>,
    private readonly usersService: UsersService,
    @Inject(MAILER) private readonly mailer: Mailer,
    private readonly configService: ConfigService,
    // For the language the invitation is written in.
    @Optional()
    @InjectRepository(Organization)
    private readonly organizations?: Repository<Organization>,
  ) {}

  /** The inviting organization's language; English when it names none. */
  private async languageFor(organizationId: string): Promise<MailLanguage> {
    try {
      const organization = await this.organizations?.findOne({ where: { id: organizationId } });

      return mailLanguageOf(organization?.settings) ?? 'en';
    } catch {
      return 'en';
    }
  }

  /**
   * Sends the invitation to the person it is for.
   *
   * The token is in the message because that is what an invitation is. It is
   * not logged anywhere, it is returned to the inviter exactly once, and a
   * failure here does not fail the invitation: it exists, and can be reissued.
   *
   * Without a configured transport this logs the subject and the recipient and
   * sends nothing, which is the state the product was in altogether — the
   * inviter copies the link out of the response and sends it by hand.
   */
  private async deliver(email: string, token: string, organizationId: string) {
    const base = (this.configService.get<string>('APP_BASE_URL') ?? '').replace(/\/$/, '');
    const link = base ? `${base}/accept-invitation?token=${token}` : token;

    try {
      const words = INVITATION_MAIL[await this.languageFor(organizationId)];

      await this.mailer.send({
        to: email,
        subject: words.subject,
        body: [
          words.invited,
          base ? interpolate(words.open, { link }) : interpolate(words.code, { token }),
          words.expiry,
        ].join('\n\n'),
      });
    } catch {
      this.logger.warn(`Could not email the invitation for organization ${organizationId}`);
    }
  }

  private requireOrganization(inviter: Inviter) {
    if (!inviter?.organizationId) {
      throw apiError(ErrorCode.AuthOrganizationRequired);
    }

    return inviter.organizationId;
  }

  /**
   * Creates an invitation and returns it with the raw token.
   *
   * The token is returned exactly once, here. Nothing stores it, so it cannot
   * be recovered — a lost invitation is revoked and reissued.
   */
  async invite(email: string, role: UserRole, inviter: Inviter) {
    const organizationId = this.requireOrganization(inviter);
    const address = normalizeEmail(email);

    // The same table that governs changing an existing member's role: an
    // invitation must not be a way around the hierarchy.
    if (!canAssignRole(inviter.role, role)) {
      throw apiError(ErrorCode.AccessDenied, 'role');
    }

    if (await this.usersService.findByEmail(address)) {
      throw apiError(ErrorCode.AuthEmailTaken);
    }

    // Re-inviting the same person replaces the pending invitation rather than
    // leaving two valid tokens for one seat.
    await this.invitations.delete({
      organizationId,
      email: address,
      acceptedAt: IsNull(),
    });

    const token = createInvitationToken();
    const invitation = await this.invitations.save(
      this.invitations.create({
        organizationId,
        email: address,
        role,
        tokenHash: hashInvitationToken(token),
        invitedBy: inviter.id,
        expiresAt: invitationExpiry(),
      }),
    );

    this.logger.log(`Invitation ${invitation.id} created in organization ${organizationId}`);

    await this.deliver(address, token, organizationId);

    return { invitation: this.toSummary(invitation), token };
  }

  /**
   * Invites many people at once, from a spreadsheet the caller uploaded.
   *
   * Every row is checked by the same rules as a single invitation and the
   * answer says, row by row, what was wrong. With `dryRun` nothing is created:
   * that is the preview the screen shows before anybody presses import.
   * Rows that pass are invited even when others fail, so fixing one typo does
   * not mean uploading forty people again.
   */
  async importMany(rows: BulkInviteRow[], inviter: Inviter, dryRun = false) {
    this.requireOrganization(inviter);
    const seen = new Set<string>();
    const results: BulkInviteResult[] = [];

    for (const [index, row] of rows.entries()) {
      const email = normalizeEmail(row.email ?? '');
      const role = (row.role ?? '').trim().toLowerCase() as UserRole;
      const base = { row: index + 1, email, role };
      let error: BulkInviteError | undefined;

      if (!EMAIL_PATTERN.test(email)) error = 'email_invalid';
      else if (seen.has(email)) error = 'duplicate_in_file';
      else if (!Object.values(UserRole).includes(role)) error = 'role_invalid';
      else if (!canAssignRole(inviter.role, role)) error = 'role_not_allowed';
      else if (await this.usersService.findByEmail(email)) error = 'email_taken';
      seen.add(email);

      if (error) {
        results.push({ ...base, status: 'error', error });
        continue;
      }
      if (!dryRun) await this.invite(email, role, inviter);
      results.push({ ...base, status: 'ok' });
    }

    return {
      dryRun,
      total: rows.length,
      valid: results.filter((result) => result.status === 'ok').length,
      rows: results,
    };
  }

  /** Pending invitations for the caller's organization. Never includes a token. */
  async findPending(inviter: Inviter) {
    const organizationId = this.requireOrganization(inviter);

    const invitations = await this.invitations.find({
      where: { organizationId, acceptedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      order: { createdAt: 'DESC' },
    });

    return invitations.map((invitation) => this.toSummary(invitation));
  }

  async revoke(id: string, inviter: Inviter) {
    const organizationId = this.requireOrganization(inviter);
    const invitation = await this.invitations.findOne({ where: { id, organizationId } });

    if (!invitation || invitation.acceptedAt) {
      throw apiError(ErrorCode.ResourceNotFound, 'Invitation');
    }

    await this.invitations.remove(invitation);

    return { id, revoked: true };
  }

  /**
   * What the accept screen may show before anyone signs up.
   *
   * Deliberately thin: the organization it is for and the address it was sent
   * to. A valid token should not become a way to read an organization's data.
   */
  async preview(token: string) {
    const invitation = await this.findUsable(token);

    return {
      email: invitation.email,
      role: invitation.role,
      organizationId: invitation.organizationId,
    };
  }

  /**
   * Turns an invitation into a member of the organization.
   *
   * The address is fixed by the invitation, so a forwarded token cannot be
   * used to join under a different identity.
   */
  async accept(token: string, details: { firstName: string; lastName: string; password: string }) {
    const invitation = await this.findUsable(token);

    if (await this.usersService.findByEmail(invitation.email)) {
      throw apiError(ErrorCode.AuthEmailTaken);
    }

    const user = await this.usersService.create(
      {
        email: invitation.email,
        password: details.password,
        firstName: details.firstName,
        lastName: details.lastName,
        role: invitation.role,
      } as never,
      invitation.organizationId,
    );

    invitation.acceptedAt = new Date();
    invitation.acceptedUserId = user.id;
    await this.invitations.save(invitation);

    this.logger.log(`Invitation ${invitation.id} accepted by user ${user.id}`);

    return user;
  }

  /** Removes invitations nobody used. Keeps the table honest. */
  async purgeExpired(now = new Date()) {
    const result = await this.invitations.delete({
      acceptedAt: IsNull(),
      expiresAt: LessThan(now),
    });

    return result.affected ?? 0;
  }

  private async findUsable(token: string) {
    if (!token) {
      throw apiError(ErrorCode.InvitationInvalid);
    }

    const tokenHash = hashInvitationToken(token);
    const invitation = await this.invitations.findOne({ where: { tokenHash } });

    if (!invitation || !hashesMatch(invitation.tokenHash, tokenHash)) {
      throw apiError(ErrorCode.InvitationInvalid);
    }

    if (invitation.acceptedAt) {
      throw apiError(ErrorCode.InvitationUsed);
    }

    if (invitation.expiresAt.getTime() <= Date.now()) {
      throw apiError(ErrorCode.InvitationExpired);
    }

    const organization = await this.organizations?.findOne({ where: { id: invitation.organizationId } });
    if (organization?.isActive === false) throw apiError(ErrorCode.AuthOrganizationSuspended);

    return invitation;
  }

  private toSummary(invitation: Invitation) {
    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      organizationId: invitation.organizationId,
      invitedBy: invitation.invitedBy,
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt,
    };
  }
}
