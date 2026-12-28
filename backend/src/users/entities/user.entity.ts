/**
 * A person's account: credentials, role, status, department and profile fields.
 */
import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
  BeforeInsert,
  BeforeUpdate,
} from 'typeorm';
import { Exclude } from 'class-transformer';
import { Organization } from '../../organizations/entities/organization.entity';
import { UserRole } from '../../shared/constants';

@Entity('users')
@Index(['email'], { unique: true })
@Index(['organizationId'])
@Index(['role'])
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  firstName: string;

  @Column()
  lastName: string;

  @Column()
  email: string;

  @Column()
  @Exclude()
  password: string;

  @Column({
    type: 'enum',
    enum: UserRole,
    default: UserRole.USER,
  })
  role: UserRole;

  @Column({ nullable: true })
  position?: string;

  /**
   * Which department this person belongs to, as a department id.
   *
   * Plain column rather than a relation: a department is deleted by a decision
   * the application makes — its people are left without one, which is a real
   * state — and not by a database refusing the delete.
   */
  @Column({ nullable: true, name: 'department_id' })
  departmentId?: string;

  @Column({ nullable: true })
  phone?: string;

  @Column({ nullable: true, name: 'profile_image_url' })
  profileImageUrl?: string;

  /** The language they read in, `mn` or `en`; empty until they choose one. */
  @Column({ type: 'varchar', length: 8, nullable: true })
  language?: string | null;

  @Column({ default: true, name: 'is_active' })
  isActive: boolean;

  @Column({ nullable: true, name: 'organization_id' })
  organizationId?: string;

  @ManyToOne(() => Organization, (organization) => organization.users, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'organization_id' })
  organization?: Organization;

  @Column({ nullable: true, name: 'last_login' })
  lastLogin?: Date;

  @Column({ nullable: true, name: 'email_verified' })
  emailVerified: boolean;

  /*
    The tokens are as good as the password while they are live: whoever holds
    a reset token can set the account's password. They were serialised with
    every user, so anybody allowed to list colleagues could read a pending
    reset for an administrator and take the account. The response is built
    through class-transformer, which is what keeps `password` out; these are
    kept out the same way.
  */
  @Column({ nullable: true, name: 'verification_token' })
  @Exclude()
  verificationToken?: string;

  @Column({ nullable: true, name: 'reset_password_token' })
  @Exclude()
  resetPasswordToken?: string;

  @Column({ nullable: true, name: 'reset_password_expires' })
  @Exclude()
  resetPasswordExpires?: Date;

  /** Refresh tokens issued under an older version are refused. Moved on by a password change or reset. */
  @Column({ name: 'token_version', type: 'int', default: 0 })
  @Exclude()
  tokenVersion: number;

  /**
   * Sign-ins ended one by one before their tokens ran out: session id to when the last of its tokens does (epoch
   * seconds). Written only by UsersService.endSession; `update: false` keeps saving a person from putting back an
   * older copy, which would sign an ended session in again.
   */
  @Column({ name: 'ended_sessions', type: 'jsonb', default: {}, update: false })
  @Exclude()
  endedSessions: Record<string, number>;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt?: Date;

  // Virtual property for full name
  get fullName(): string {
    return `${this.firstName} ${this.lastName}`;
  }

  // Virtual property for initials
  get initials(): string {
    return `${this.firstName.charAt(0)}${this.lastName.charAt(0)}`.toUpperCase();
  }

  @BeforeInsert()
  @BeforeUpdate()
  normalizeEmail() {
    if (this.email) {
      this.email = this.email.toLowerCase().trim();
    }
  }

  @BeforeInsert()
  setDefaultValues() {
    if (!this.role) {
      this.role = UserRole.USER;
    }
    if (this.isActive === undefined) {
      this.isActive = true;
    }
    if (this.emailVerified === undefined) {
      this.emailVerified = false;
    }
  }
}