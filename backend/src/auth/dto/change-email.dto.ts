/**
 * Body of POST /auth/change-email: the new address, and the password that proves whose account it is.
 */
import { IsEmail, IsString } from 'class-validator';

export class ChangeEmailDto {
  @IsString()
  currentPassword: string;

  @IsEmail()
  email: string;
}
