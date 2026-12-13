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

export class CreateCourseDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(ProgrammingLanguage)
  programming_language?: ProgrammingLanguage;

  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(160)
  title!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'slug must contain lowercase letters, numbers, and hyphens only',
  })
  slug!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  @Matches(/^(Beginner|Intermediate|Advanced)$/)
  level?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  thumbnail_url?: string;
}
