/**
 * Body of a finished focus session.
 */
import { IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { IsCalendarDay } from '../../shared/dates/is-calendar-day.decorator';

export class CreateFocusSessionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsNumber()
  @Min(1)
  @Max(600)
  minutes: number;

  /** YYYY-MM-DD; left out, today on the organization's calendar. */
  @IsOptional()
  @IsCalendarDay()
  date?: string;
}
