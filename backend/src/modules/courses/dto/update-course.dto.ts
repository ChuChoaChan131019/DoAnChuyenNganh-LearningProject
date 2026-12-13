import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  IsEnum,
  ValidateIf,
} from 'class-validator';
import { ProgrammingLanguage } from '../../../common/programming-language.js';

export class UpdateCourseDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(ProgrammingLanguage)
  programming_language?: ProgrammingLanguage;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  @Matches(/^(Beginner|Intermediate|Advanced)$/)
  level?: string;

}
