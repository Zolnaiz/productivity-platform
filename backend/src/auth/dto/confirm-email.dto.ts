/**
 * Body of POST /auth/confirm-email: the token from the link in the mail.
 */
import { IsString, MaxLength } from 'class-validator';

export class ConfirmEmailDto {
  @IsString()
  @MaxLength(2000)
  token: string;
}
