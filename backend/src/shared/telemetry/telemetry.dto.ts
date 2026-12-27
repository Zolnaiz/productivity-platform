/** What the web and phone apps may send to /telemetry (TelemetryController). Anything else in the body is refused. */
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { ClientPlatform } from './telemetry';

class ClientReport {
  @IsIn(['web', 'phone'])
  platform: ClientPlatform;

  /** The page or screen that was open; ids in it are removed before it goes on (screenOf). */
  @IsString()
  @MaxLength(300)
  screen: string;

  @IsOptional()
  @Matches(/^[\w.+-]{1,30}$/)
  version?: string;
}

export class ClientErrorDto extends ClientReport {
  /** The error's class, never its message. */
  @Matches(/^[\w.$<>]{1,80}$/)
  type: string;

  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  stack?: string;
}

export class ScreenViewDto extends ClientReport {
  @IsUUID()
  visit: string;
}
