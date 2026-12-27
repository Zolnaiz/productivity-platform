/**
 * Request bodies for invitations: a single invite, a bulk (CSV) import and accepting an invitation.
 */
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PASSWORD_MAX, PASSWORD_MIN } from '../password-policy';
import { UserRole } from '../../shared/constants';

export class CreateInvitationDto {
  @IsEmail()
  email: string;

  @IsEnum(UserRole)
  role: UserRole;
}

export class AcceptInvitationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  firstName: string;

  @IsString()
  @MinLength(1)
  @MaxLength(50)
  lastName: string;

  @IsString()
  @MinLength(PASSWORD_MIN)
  @MaxLength(PASSWORD_MAX)
  @MaxLength(72)
  password: string;
}

/** One spreadsheet row. Strings, not enums: a bad cell is reported per row, not refused whole. */
export class BulkInviteRowDto {
  @IsString()
  @MaxLength(320)
  email: string;

  @IsString()
  @MaxLength(40)
  role: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  lastName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  position?: string;

  /** A department's name, as it is on the organization's map. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  department?: string;
}

export class BulkInviteDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => BulkInviteRowDto)
  rows: BulkInviteRowDto[];

  /** Check only; invite nobody. */
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
