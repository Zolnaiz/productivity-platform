/**
 * Push to phones (PLAN_V2 §2; rules in push.ts). Keeps each person's device tokens and, when NotificationsService
 * saves a new notification, sends it to their devices through FCM HTTP v1.
 *
 * Off unless the server has a Firebase service account (push.ts fcmConfig): then `enabled` is false, registering a
 * device still works (so phones are ready the day it is switched on) and `send` does nothing. The service account
 * signs a short assertion (RS256, Node's crypto) that Google exchanges for an access token, kept until shortly
 * before it runs out. Nothing here ever throws into the caller: a push that fails is a missed nudge, and the inbox
 * already holds the notice.
 */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createSign } from 'node:crypto';
import { In, Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { PushDevice } from './entities/push-device.entity';
import { assertionClaims, cleanPlatform, cleanToken, devicesToDrop, fcmConfig, FcmConfig, pushMessage, tokenGone } from './push';

type CurrentUser = { id?: string; organizationId?: string };
type Fetch = typeof fetch;

const base64url = (input: string | Buffer) => Buffer.from(input).toString('base64url');

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly config: FcmConfig | null;
  private access: { token: string; until: number } | null = null;
  /** The HTTP client; a spec puts a fake in its place. */
  http: Fetch = (input, init) => fetch(input, init);

  constructor(
    @InjectRepository(PushDevice) private readonly devices: Repository<PushDevice>,
    configService: ConfigService,
  ) {
    this.config = fcmConfig({
      FCM_PROJECT_ID: configService.get<string>('FCM_PROJECT_ID'),
      FCM_CLIENT_EMAIL: configService.get<string>('FCM_CLIENT_EMAIL'),
      FCM_PRIVATE_KEY: configService.get<string>('FCM_PRIVATE_KEY'),
    });
  }

  /** Whether this server sends pushes at all; the phone asks, so it does not ask the person for permission in vain. */
  get enabled() {
    return this.config !== null;
  }

  /**
   * Keeps a device for the signed-in person: a token already known moves to them (a shared phone signed in by
   * somebody else); past push.ts MAX_DEVICES the devices seen longest ago are dropped.
   */
  async register(input: { token?: unknown; platform?: unknown }, user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    const token = cleanToken(input?.token);
    if (!token) throw apiError(ErrorCode.ValidationFailed, 'token');
    const existing = await this.devices.findOne({ where: { token } });
    const device = existing ?? this.devices.create({ token });
    Object.assign(device, { organizationId: user.organizationId, userId: user.id, platform: cleanPlatform(input?.platform), lastSeenAt: new Date() });
    await this.devices.save(device);
    const mine = await this.devices.find({ where: { userId: user.id }, select: ['id', 'lastSeenAt'] });
    const drop = devicesToDrop(mine);
    if (drop.length) await this.devices.delete({ id: In(drop.map((row) => row.id)) });
    return { registered: true, enabled: this.enabled };
  }

  /** Forgets a device of the signed-in person (they signed out on it); another person's token is left alone. */
  async forget(input: { token?: unknown }, user: CurrentUser) {
    const token = cleanToken(input?.token);
    if (!user?.id || !token) return { forgotten: false };
    const result = await this.devices.delete({ token, userId: user.id });
    return { forgotten: (result.affected ?? 0) > 0 };
  }

  /** Sends one notice to every device of one person; tokens FCM reports gone are removed. Never throws. */
  async send(userId: string, notice: { id: string; title: string; body?: string | null; link?: string | null }) {
    if (!this.config) return { sent: 0 };
    let sent = 0;
    try {
      const devices = await this.devices.find({ where: { userId } });
      if (!devices.length) return { sent };
      const accessToken = await this.accessToken();
      const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(this.config.projectId)}/messages:send`;
      for (const device of devices) {
        const response = await this.http(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(pushMessage(device.token, notice)),
        });
        if (response.ok) {
          sent += 1;
          continue;
        }
        const body = await response.text().catch(() => '');
        if (tokenGone(response.status, body)) await this.devices.delete({ id: device.id });
        else this.logger.warn(`Push to a device of ${userId} failed with ${response.status}`);
      }
    } catch (error) {
      this.logger.warn(`Push for ${userId} failed: ${(error as Error).message}`);
    }
    return { sent };
  }

  /** An access token for FCM, reused until a minute before it runs out. */
  private async accessToken() {
    const now = Date.now();
    if (this.access && this.access.until > now) return this.access.token;
    const config = this.config as FcmConfig;
    const unsigned = `${base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64url(JSON.stringify(assertionClaims(config, Math.floor(now / 1000))))}`;
    const signature = createSign('RSA-SHA256').update(unsigned).sign(config.privateKey);
    const response = await this.http('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${base64url(signature)}` }).toString(),
    });
    if (!response.ok) throw new Error(`token exchange answered ${response.status}`);
    const answer = (await response.json()) as { access_token: string; expires_in?: number };
    this.access = { token: answer.access_token, until: now + ((answer.expires_in ?? 3600) - 60) * 1000 };
    return answer.access_token;
  }
}
