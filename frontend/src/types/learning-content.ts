export type ContentStatus = "Published" | "Draft";

export type CourseLevel = "Beginner" | "Intermediate" | "Advanced";

export type ProgrammingLanguage = "csharp" | "javascript" | "java" | "python";

export interface Course {
  programming_language?: ProgrammingLanguage;
  id: string | number;
  title: string;
  slug: string;
  description: string;
  level: CourseLevel;
  status: ContentStatus;
  chapters: number;
  lessons: number;
  updated: string;
  gradient: string;
}

export interface CourseDetail extends Course {
  questions: number;
  author: string;
  created: string;
  thumbnailUrl: string | null;
  chapterList: Array<{
    id: string;
    title: string;
    lessons: number;
    status: ContentStatus;
  }>;
}

export interface Lesson {
  id?: string;
  code: string;
  title: string;
  duration: string;
  status: ContentStatus;
  ai?: boolean;
  slug?: string;
  chapter?: string;
}

export interface Chapter {
  id: string | number;
  title: string;
  summary: string;
  lessons: Lesson[];
}

export type ResourceType =
  | "PDF"
  | "Video"
  | "Article"
  | "Code Sample"
  | "Slide Deck";

export interface LearningResource {
  id: number;
  title: string;
  course: string;
  lesson: string;
  type: ResourceType;
  size: string;
  updated: string;
  status: ContentStatus;
}
