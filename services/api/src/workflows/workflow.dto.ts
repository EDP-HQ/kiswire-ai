import { Type } from "class-transformer";
import { IsInt, IsNotEmpty, IsObject, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from "class-validator";

export class ListWorkflowsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  divisionId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  factoryId?: number;
}

class VersionNoteDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeNote?: string | null;
}

export class SaveVersionDto extends VersionNoteDto {
  @IsObject()
  definition: Record<string, unknown>;
}

export class NewDraftDto extends VersionNoteDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsObject()
  definition?: Record<string, unknown>;
}

export class CreateWorkflowDto extends SaveVersionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  divisionId: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  factoryId?: number | null;
}

export class RequestWorkflowDto extends VersionNoteDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsObject()
  definition: Record<string, unknown>;
}

export class UpdateWorkflowDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;
}
