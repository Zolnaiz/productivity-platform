/**
 * Body of a new personal note.
 */
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { IsCalendarDay } from '../../shared/dates/is-calendar-day.decorator';

export class CreateNoteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  content?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  tag?: string;

  /** A pin (PLAN_V2 M3), and the day to be reminded on (or null). */
  @IsOptional()
  @IsBoolean()
  pinned?: boolean;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsCalendarDay()
  remindOn?: string | null;
}

/** Body of PATCH /notes/:id: pin or unpin, set or clear the reminder day. */
export class UpdateNoteDto {
  @IsOptional()
  @IsBoolean()
  pinned?: boolean;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsCalendarDay()
  remindOn?: string | null;
}
