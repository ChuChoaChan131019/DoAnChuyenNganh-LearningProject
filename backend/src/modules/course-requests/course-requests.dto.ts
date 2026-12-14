import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateCourseRequestDto {
  @IsString() @MinLength(3) @MaxLength(120)
  title!: string;

  @IsString() @MinLength(10) @MaxLength(2000)
  description!: string;
}

export class CreateCourseRequestCommentDto {
  @IsString() @MinLength(1) @MaxLength(1000)
  content!: string;
}

export class UpdateCourseRequestStatusDto {
  @IsIn(['open', 'planned', 'completed', 'hidden'])
  status!: 'open' | 'planned' | 'completed' | 'hidden';
}

export class UpdateCourseRequestCommentStatusDto {
  @IsIn(['visible', 'hidden'])
  status!: 'visible' | 'hidden';
}
