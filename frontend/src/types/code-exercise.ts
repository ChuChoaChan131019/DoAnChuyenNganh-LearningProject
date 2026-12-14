import type { CodeLanguage } from "@/lib/code-language";

export type CodeDifficulty = "easy" | "medium" | "hard";
export type CodeProgressStatus = "not_started" | "in_progress" | "completed";

export type CodeExerciseLocation = {
  id: string;
  title: string;
};

export type CodeExerciseListItem = {
  id: string;
  title: string;
  language?: CodeLanguage;
  difficulty: CodeDifficulty;
  course: CodeExerciseLocation & { slug: string };
  chapter: CodeExerciseLocation;
  lesson: CodeExerciseLocation;
  published_revision_id: string;
  progress_status: CodeProgressStatus;
  requires_resubmission: boolean;
  last_saved_at: string | null;
};

export type CodeExerciseListResponse = {
  items: CodeExerciseListItem[];
  next_cursor: string | null;
};

export type CodeExerciseFilters = {
  search?: string;
  language?: CodeLanguage;
  course_id?: string;
  chapter_id?: string;
  lesson_id?: string;
  difficulty?: CodeDifficulty;
  progress_status?: CodeProgressStatus;
  limit?: number;
  cursor?: string;
};

export type PublicCodeExample = {
  id: string;
  input: string;
  expected_output: string;
  order_index: number;
};

export type LearnerCodeExerciseDetail = {
  id: string;
  language?: CodeLanguage;
  title: string;
  objective: string | null;
  description: string;
  difficulty: CodeDifficulty;
  input_format: string | null;
  output_format: string | null;
  starter_code: string;
  published_revision: { id: string; revision_no: number };
  course: CodeExerciseLocation & { slug: string };
  chapter: CodeExerciseLocation;
  lesson: CodeExerciseLocation;
  public_examples: PublicCodeExample[];
  progress: {
    has_saved_code: boolean;
    saved_code: string;
    save_version: number;
    status: CodeProgressStatus;
    last_seen_revision_id: string | null;
    requires_resubmission: boolean;
    updated_at: string | null;
    run_count: number;
    highest_hint_level: number;
  };
  hints: { total: number; opened: OpenedCodeHint[] };
  last_submission: CodeSubmissionSummary | null;
};

export type OpenedCodeHint = { level: number; hint: string };

export type CodeSubmissionSummary = {
  id: string;
  revision_id: string;
  total_cases: number;
  passed_cases: number;
  all_passed: boolean;
  submitted_at: string;
};

export type OpenCodeHintResponse = {
  exercise_id: string;
  level: number;
  hint: string;
  highest_hint_level: number;
};

export type SubmitCodeResponse = CodeGradeResponse & {
  submission: {
    submission_id: string;
    submitted_at: string;
    status: "in_progress" | "completed";
  };
};

export type SaveLearnerCodeResponse = {
  exercise_id: string;
  save_version: number;
  updated_at: string;
};

export type CodeRunStatus =
  | "success"
  | "compile_error"
  | "runtime_error"
  | "time_limit"
  | "resource_limit"
  | "output_limit";

export type CodeRunResponse = {
  status: CodeRunStatus;
  stdout: string;
  stderr: string;
  exit_code: number | null;
  elapsed_ms: number;
};

export type CodeGradeMode = "public" | "all";

export type CodeGradeStatus =
  | "passed"
  | "wrong_answer"
  | "compile_error"
  | "runtime_error"
  | "time_limit"
  | "resource_limit"
  | "output_limit"
  | "not_run";

export type CodeGradeCase = {
  index: number;
  is_public: boolean;
  status: CodeGradeStatus;
  message: string;

  // Test ẩn không có các trường bên dưới.
  input?: string;
  expected_output?: string;
  actual_output?: string;
  stderr?: string;
};

export type CodeGradeResponse = {
  exercise_id: string;
  revision_id: string;
  mode: CodeGradeMode;
  total_cases: number;
  passed_cases: number;
  all_passed: boolean;
  cases: CodeGradeCase[];
};
