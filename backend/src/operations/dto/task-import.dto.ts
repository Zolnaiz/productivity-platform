/** Request body of POST /tasks/import (task-import.controller.ts). */
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';

/** One line of the file, as text: a bad cell is reported beside its line, not refused with the whole file. */
export class TaskImportRowDto {
  @IsString()
  @MaxLength(2000)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  /** A project's name; one that is not there yet is made. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  project?: string;

  /** An e-mail address or a full name. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  assignee?: string;

  /** YYYY-MM-DD. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  dueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  priority?: string;
}

export class TaskImportDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => TaskImportRowDto)
  rows: TaskImportRowDto[];

  /** Check only; save nothing. */
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
