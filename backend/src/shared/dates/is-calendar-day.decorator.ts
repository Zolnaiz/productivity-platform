/**
 * `@IsCalendarDay()`: a DTO field holding a real day, YYYY-MM-DD.
 *
 * Replaces `@Matches(/^\d{4}-\d{2}-\d{2}$/)`, which let 2026-02-31 through to
 * the database (see calendar-day.ts). Fields holding a full timestamp use
 * `@IsDateString({ strict: true })` instead.
 */
import { ValidateBy, ValidationOptions, buildMessage } from 'class-validator';
import { isCalendarDay } from './calendar-day';

export const IsCalendarDay = (options?: ValidationOptions): PropertyDecorator =>
  ValidateBy(
    {
      name: 'isCalendarDay',
      validator: {
        validate: (value: unknown) => isCalendarDay(value),
        defaultMessage: buildMessage((each) => `${each}$property must be a real day, YYYY-MM-DD`, options),
      },
    },
    options,
  );
