/**
 * One phone (or browser) that can receive a person's notifications by push (PLAN_V2 §2; rules in push.ts). The token
 * is FCM's address for the app on that device; it is unique, so a phone passed to somebody else and signed in again
 * moves to its new owner. A token FCM reports gone is removed by PushService.
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';

@Entity('push_devices')
@Index(['userId'])
export class PushDevice extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 4096 })
  token: string;

  /** android, ios or web (push.ts PLATFORMS). */
  @Column({ type: 'varchar', length: 8, default: 'android' })
  platform: string;

  /** When the device last registered: the oldest go first past push.ts MAX_DEVICES. */
  @Column({ name: 'last_seen_at', type: 'timestamptz' })
  lastSeenAt: Date;
}
