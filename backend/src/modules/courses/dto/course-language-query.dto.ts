import { IsEnum, ValidateIf } from 'class-validator';
import { ProgrammingLanguage } from '../../../common/programming-language.js';

export class CourseLanguageQueryDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(ProgrammingLanguage)
  programming_language?: ProgrammingLanguage;
}
