/** Body of POST /blockers. */
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { BLOCKER_KINDS, BlockerKind } from '../entities/blocker.entity';

export class CreateBlockerDto {
  @IsIn(BLOCKER_KINDS)
  kind: BlockerKind;

  @IsString()
  @MaxLength(120)
  place: string;

  @IsOptional()
  @IsUUID()
  departmentId?: string;
}
