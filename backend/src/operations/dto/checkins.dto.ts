/**
 * Body of PUT /checkins/mine.
 */
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { IsCalendarDay } from '../../shared/dates/is-calendar-day.decorator';

export class SaveCheckinDto {
  /** The Monday of the week, YYYY-MM-DD. Any other day is moved to its Monday. */
  @IsCalendarDay()
  week: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  progress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  plans?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  problems?: string;

  /** 1-5, or null to take it back (PLAN_V2 M12). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(5)
  feeling?: number | null;

  /** Let my department's manager see my feeling. */
  @IsOptional()
  @IsBoolean()
  shareFeeling?: boolean;
}
