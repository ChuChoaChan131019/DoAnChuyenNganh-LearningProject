"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Brain,
  CheckCircle2,
  Code2,
  Loader2,
  Target,
  XCircle,
  Zap,
} from "lucide-react";
import { practiceApi } from "@/lib/api";
import type {
  PracticeChapter,
  PracticeOverview,
  PracticeQuestion,
} from "@/types/practice";
import { useTutorContext } from "@/contexts/tutor-context";

type PracticeMode = "quick" | "weak" | "course" | "ai";

type AnswerResult = {
  is_correct: boolean;
  explanation: string | null;
};

export default function PracticePage() {
  return (
    <Suspense fallback={<PracticeLoading />}>
      <PracticeContent />
    </Suspense>
  );
}

function PracticeContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const { setTutorContext } = useTutorContext();

  const autoStarted = useRef(false);
  const [overview, setOverview] = useState<PracticeOverview>({
    courses: [],
    chapters: [],
    weakChapters: [],
  });
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [mode, setMode] = useState<PracticeMode | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOptions, setSelectedOptions] = useState<string[]>([]);
  const [answerText, setAnswerText] = useState("");
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [score, setScore] = useState(0);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState("");
  const [aiSetChapterId, setAiSetChapterId] = useState<string | null>(null);

  const loadOverview = async () => {
    try {
      const nextOverview = await practiceApi.overview();
      setOverview(nextOverview);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Không thể tải thông tin luyện tập.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    practiceApi
      .overview()
      .then(setOverview)
      .catch((requestError: Error) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);

  const startPractice = useCallback(
    async (
      nextMode: PracticeMode,
      courseId?: string,
      prompt?: string,
      chapterId?: string,
      lessonId?: string,
      setId?: string,
    ) => {
      setStarting(true);
      setError("");
      setResult(null);
      setSelectedOptions([]);
      setAnswerText("");
      setScore(0);
      setAttemptId(null);

      try {
        let nextQuestions: PracticeQuestion[];
        if (nextMode === "ai") {
          if (setId) {
            const response = await practiceApi.aiSetQuestions(setId);
            nextQuestions = response.questions;
            courseId = response.set.course_id;
            setAiSetChapterId(response.set.chapter_id);
          } else {
            const response = await practiceApi.ai({
              courseId,
              chapterId,
              lessonId,
              count: lessonId ? 5 : 10,
              difficulty: "mixed",
              prompt,
            });
            nextQuestions = response.questions;
          }
        } else {
          const response = await practiceApi.questions(nextMode, courseId);
          nextQuestions = response.questions;
        }
        const attempt = nextQuestions.length
          ? await practiceApi.createAttempt({
              mode: nextMode,
              course_id: courseId ?? nextQuestions[0]?.course_id,
              total_questions: nextQuestions.length,
            })
          : null;
        setQuestions(nextQuestions);
        setCurrentIndex(0);
        setMode(nextMode);
        setAttemptId(attempt?.id ?? null);
        if (nextQuestions.length === 0)
          setError("Chưa có câu hỏi phù hợp cho bộ luyện tập này.");
      } catch (requestError) {
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Không thể tạo bộ luyện tập.",
        );
      } finally {
        setStarting(false);
      }
    },
    [],
  );

  const requestedLessonId =
    searchParams.get("mode") === "ai" ? searchParams.get("lesson_id") : null;
  const requestedSetId =
    searchParams.get("mode") === "ai" ? searchParams.get("set_id") : null;

  useEffect(() => {
    if ((!requestedLessonId && !requestedSetId) || autoStarted.current) return;
    autoStarted.current = true;
    void startPractice(
      "ai",
      undefined,
      undefined,
      undefined,
      requestedLessonId ?? undefined,
      requestedSetId ?? undefined,
    );
  }, [requestedLessonId, requestedSetId, startPractice]);

  const submitAnswer = async () => {
    const currentQuestion = questions[currentIndex];
    if (!currentQuestion || result || checking) return;

    setError("");
    setChecking(true);
    try {
      const answer = await practiceApi.check({
        question_id: currentQuestion.id,
        option_ids: selectedOptions,
        answer_text: answerText,
        attempt_id: attemptId ?? undefined,
      });
      setResult(answer);
      if (answer.is_correct) setScore((value) => value + 1);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Không thể kiểm tra câu trả lời.",
      );
    } finally {
      setChecking(false);
    }
  };

  const finishPractice = async () => {
    if (finishing) return;
    setFinishing(true);
    if (attemptId) {
      try {
        await practiceApi.completeAttempt(attemptId);
      } catch (requestError) {
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Không thể lưu kết quả luyện tập.",
        );
        setFinishing(false);
        return;
      }
    }
    if (requestedSetId && aiSetChapterId) {
      router.push(
        `/learner/practice/ai/chapters/${encodeURIComponent(aiSetChapterId)}`,
      );
      return;
    }
    await loadOverview();
    setMode(null);
    setQuestions([]);
    setAttemptId(null);
    setFinishing(false);
  };

  const nextQuestion = () => {
    setResult(null);
    setSelectedOptions([]);
    setAnswerText("");
    setCurrentIndex((value) => value + 1);
  };

  const currentQuestion = questions[currentIndex];
  useEffect(() => {
    if (!currentQuestion) {
      setTutorContext(null);
      return;
    }

    setTutorContext({
      mode: "practice",
      questionId: currentQuestion.id,
      questionText: [
        currentQuestion.content,
        ...currentQuestion.question_options.map((option) => option.option_text),
      ].join("\n").slice(0, 8000),
      ...(currentQuestion.lesson_id
        ? { lessonId: currentQuestion.lesson_id }
        : {}),
      ...(currentQuestion.chapter_id
        ? { chapterId: currentQuestion.chapter_id }
        : {}),
      courseId: currentQuestion.course_id,
    });

    return () => {
      setTutorContext(null);
    };
  }, [currentQuestion, setTutorContext]);
  if (mode && currentQuestion) {
    const isMultiple = currentQuestion.question_type === "multiple_choice";
    const isFillIn = currentQuestion.question_type === "fill_in_blank";
    const displayedScore = score;

    return (
      <div className="mx-auto max-w-[820px] space-y-5">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-[#145a68]">
              Phiên luyện tập
            </p>
            <h1 className="text-2xl font-bold text-[#0f3741]">
              {mode === "ai"
                ? "Luyện tập tự động"
                : mode === "weak"
                  ? "Chương cần ôn"
                  : mode === "course"
                    ? "Luyện tập theo khóa học"
                    : "Luyện tập nhanh"}
            </h1>
          </div>
          <span className="text-sm font-semibold text-slate-500">
            {currentIndex + 1} / {questions.length}
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full bg-[#f7444e] transition-all"
            style={{
              width: `${((currentIndex + 1) / questions.length) * 100}%`,
            }}
          />
        </div>
        <section className="rounded-2xl border border-[#dfe6df] bg-white p-6 shadow-sm">
          <div className="mb-6 flex items-center justify-between gap-3 text-xs text-slate-500">
            <span>
              {currentQuestion.courses?.title ?? "Khóa học"}
              {currentQuestion.chapters
                ? ` · ${currentQuestion.chapters.title}`
                : ""}
              {currentQuestion.lessons
                ? ` · ${currentQuestion.lessons.title}`
                : ""}
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 capitalize">
              {currentQuestion.difficulty}
            </span>
          </div>
          <h2 className="text-xl font-semibold leading-relaxed text-[#0f3741]">
            {currentQuestion.content}
          </h2>
          {isFillIn ? (
            <input
              value={answerText}
              onChange={(event) => setAnswerText(event.target.value)}
              className="mt-7 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#f7444e]"
              placeholder="Nhập câu trả lời"
              disabled={Boolean(result)}
            />
          ) : (
            <div className="mt-7 space-y-3">
              {currentQuestion.question_options.map((option) => {
                const selected = selectedOptions.includes(option.id);
                return (
                  <button
                    key={option.id}
                    onClick={() =>
                      setSelectedOptions(
                        isMultiple
                          ? selected
                            ? selectedOptions.filter((id) => id !== option.id)
                            : [...selectedOptions, option.id]
                          : [option.id],
                      )
                    }
                    disabled={Boolean(result)}
                    className={`flex w-full items-center rounded-xl border px-4 py-3 text-left text-sm transition ${selected ? "border-[#f7444e] bg-rose-50 text-[#0f3741]" : "border-slate-200 hover:border-slate-300"} ${result ? "cursor-default" : ""}`}
                  >
                    {option.option_text}
                  </button>
                );
              })}
            </div>
          )}
          {result && (
            <div
              className={`mt-6 rounded-xl p-4 text-sm ${result.is_correct ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}
            >
              <div className="flex items-center gap-2 font-semibold">
                {result.is_correct ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                {result.is_correct ? "Đúng" : "Not quite"}
              </div>
              {result.explanation && (
                <p className="mt-2 leading-relaxed">{result.explanation}</p>
              )}
            </div>
          )}
          <div className="mt-7 flex justify-end gap-3">
            <button
              onClick={() => {
                if (requestedSetId && aiSetChapterId) {
                  router.push(
                    `/learner/practice/ai/chapters/${encodeURIComponent(aiSetChapterId)}`,
                  );
                  return;
                }
                setMode(null);
                setQuestions([]);
                setAttemptId(null);
              }}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600"
            >
              Thoát
            </button>
            {result ? (
              <button
                onClick={
                  currentIndex + 1 < questions.length
                    ? nextQuestion
                    : finishPractice
                }
                disabled={finishing}
                className="rounded-xl bg-[#f7444e] px-5 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {currentIndex + 1 < questions.length
                  ? "Câu hỏi tiếp theo"
                  : finishing
                    ? "Đang lưu..."
                    : `Finish · ${displayedScore}/${questions.length}`}
              </button>
            ) : (
              <button
                onClick={submitAnswer}
                disabled={
                  checking || (!selectedOptions.length && !answerText.trim())
                }
                className="rounded-xl bg-[#f7444e] px-5 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {checking ? "Checking..." : "Check answer"}
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  if (requestedSetId) {
    return (
      <div className="mx-auto flex min-h-[320px] max-w-[760px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 text-center shadow-sm">
        {starting ? (
          <>
            <Loader2 className="h-8 w-8 animate-spin text-violet-600" />
            <h1 className="mt-4 text-xl font-bold text-[#0f3741]">
              Đang mở bộ câu hỏi AI
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Hệ thống đang tải đúng bộ luyện tập bạn đã chọn.
            </p>
          </>
        ) : (
          <>
            <XCircle className="h-8 w-8 text-rose-500" />
            <h1 className="mt-4 text-xl font-bold text-[#0f3741]">
              Không thể mở bộ câu hỏi
            </h1>
            <p className="mt-2 text-sm text-rose-700">
              {error || "Bộ câu hỏi chưa sẵn sàng."}
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => router.back()}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600"
              >
                Quay lại
              </button>
              <button
                type="button"
                onClick={() =>
                  void startPractice(
                    "ai",
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    requestedSetId,
                  )
                }
                className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white"
              >
                Thử lại
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1216px] space-y-[22px]">
      <header>
        <p className="mb-1 text-sm font-medium text-[#145a68]">Học tập</p>
        <h1 className="text-[32px] font-bold tracking-tight text-[#0f3741]">
          Luyện tập
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Luyện tập ngắn, tập trung, với phản hồi và giải thích ngay sau mỗi
          câu.
        </p>
      </header>
      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <span>{error}</span>
          {requestedLessonId && (
            <button
              type="button"
              onClick={() =>
                void startPractice(
                  "ai",
                  undefined,
                  undefined,
                  undefined,
                  requestedLessonId,
                )
              }
              disabled={starting}
              className="shrink-0 rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-50"
            >
              Thử lại
            </button>
          )}
        </div>
      )}
      <div className="grid grid-cols-1 gap-[22px] md:grid-cols-2 xl:grid-cols-4">
        <PracticeCard
          icon={<Zap className="h-5 w-5" />}
          title="Luyện tập nhanh"
          description="10 câu hỏi trộn từ tất cả khóa học bạn đang tham gia."
          onClick={() => startPractice("quick")}
          disabled={loading || starting}
        />
        <PracticeCard
          icon={<Brain className="h-5 w-5" />}
          title="Chương cần ôn"
          description="Tập trung vào các chương có độ chính xác thấp nhất trong 30 ngày qua."
          onClick={() => startPractice("weak")}
          disabled={loading || starting || overview.weakChapters.length === 0}
        />
        <AiPracticeCard
          icon={<Target className="h-5 w-5" />}
          title="Luyện tập tự động"
          description="Chọn chương khi nhập yêu cầu tạo câu hỏi mới."
          chapters={overview.chapters}
          courseNames={Object.fromEntries(
            overview.courses.map((course) => [course.id, course.title]),
          )}
          onStart={(prompt, chapterId) =>
            startPractice("ai", undefined, prompt, chapterId)
          }
          disabled={loading || starting}
        />
        <PracticeCard
          icon={<Code2 className="h-5 w-5" />}
          title="Phòng thực hành lập trình"
          description="Chọn bài đã xuất bản, viết mã và tiếp tục từ phần đã lưu."
          onClick={() => router.push("/learner/code-exercises")}
          disabled={false}
        />
      </div>
      <div className="grid grid-cols-1 gap-[22px] md:grid-cols-2">
        <section className="overflow-hidden rounded-2xl border border-[#dfe6df] bg-white shadow-sm">
          <div className="border-b border-[#dfe6df] px-[18px] py-[15px]">
            <h2 className="text-[15px] font-bold text-[#0f3741]">
              Luyện tập theo khóa học
            </h2>
          </div>
          <div className="space-y-2 p-[18px]">
            {overview.courses.map((course) => (
              <div
                key={course.id}
                className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-3"
              >
                <span className="text-sm font-medium text-[#145a68]">
                  {course.title}
                </span>
                <button
                  onClick={() => startPractice("course", course.id)}
                  disabled={starting}
                  className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Luyện tập
                </button>
              </div>
            ))}
            {!loading && overview.courses.length === 0 && (
              <p className="text-sm text-slate-500">
                Bạn chưa tham gia khóa học nào.
              </p>
            )}
          </div>
        </section>
        <section className="overflow-hidden rounded-2xl border border-[#dfe6df] bg-[#fbfdf9] shadow-sm">
          <div className="border-b border-[#dfe6df] px-[18px] py-[15px]">
            <h2 className="text-[15px] font-bold text-[#0f3741]">
              Chương cần ôn
            </h2>
            <p className="mt-0.5 text-[13px] text-slate-500">
              Độ chính xác trong 30 ngày qua
            </p>
          </div>
          <div className="space-y-3 p-[18px]">
            {overview.weakChapters.map((chapter) => (
              <div
                key={chapter.id}
                className="flex items-center justify-between"
              >
                <span className="text-sm font-medium text-[#145a68]">
                  {chapter.name}
                </span>
                <span className="text-sm font-bold text-[#0f3741]">
                  {chapter.accuracy}%
                </span>
              </div>
            ))}
            {!loading && overview.weakChapters.length === 0 && (
              <p className="text-sm text-slate-500">
                Làm quiz hoặc luyện tập với câu hỏi đã gắn chương để hệ thống
                nhận diện chương cần ôn.
              </p>
            )}
          </div>
          <button
            onClick={() => startPractice("weak")}
            disabled={starting || !overview.weakChapters.length}
            className="mx-[18px] mb-[18px] w-[calc(100%-36px)] rounded-xl border border-slate-300 py-2 text-sm font-semibold text-[#0f3741] disabled:opacity-50"
          >
            Luyện chương cần ôn
          </button>
        </section>
      </div>
      {starting && (
        <div className="flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />{" "}
          {requestedLessonId
            ? "AI đang tạo câu hỏi từ bài học này..."
            : "Đang tạo bộ câu hỏi..."}
        </div>
      )}
    </div>
  );
}

function PracticeLoading() {
  return (
    <div className="flex min-h-[240px] items-center justify-center gap-2 text-sm text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin" />
      Đang tải trang luyện tập...
    </div>
  );
}

function PracticeCard({
  icon,
  title,
  description,
  onClick,
  disabled,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  onClick: () => void;
  disabled: boolean;
}) {
  return (
    <section className="flex flex-col rounded-2xl border border-[#dfe6df] bg-white p-[18px] shadow-sm">
      <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-rose-50 text-[#f7444e]">
        {icon}
      </div>
      <h2 className="mb-1 text-[15px] font-bold text-[#0f3741]">{title}</h2>
      <p className="mb-4 flex-1 text-sm leading-relaxed text-slate-500">
        {description}
      </p>
      <button
        onClick={onClick}
        disabled={disabled}
        className="w-full rounded-xl bg-[#f7444e] py-2 text-sm font-semibold text-white transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Bắt đầu
      </button>
    </section>
  );
}

function AiPracticeCard({
  icon,
  title,
  description,
  chapters,
  courseNames,
  onStart,
  disabled,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  chapters: PracticeChapter[];
  courseNames: Record<string, string>;
  onStart: (prompt?: string, chapterId?: string) => void;
  disabled: boolean;
}) {
  const [prompt, setPrompt] = useState("");
  const [chapterId, setChapterId] = useState("");
  return (
    <section className="flex flex-col rounded-2xl border border-[#dfe6df] bg-white p-[18px] shadow-sm">
      <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-rose-50 text-[#f7444e]">
        {icon}
      </div>
      <h2 className="mb-1 text-[15px] font-bold text-[#0f3741]">{title}</h2>
      <p className="mb-4 flex-1 text-sm leading-relaxed text-slate-500">
        {description}
      </p>
      <input
        type="text"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="VD: Cho mình bài tập về mảng"
        className="mb-4 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#f7444e]"
        disabled={disabled}
      />
      <select
        value={chapterId}
        onChange={(event) => setChapterId(event.target.value)}
        disabled={disabled}
        className="mb-4 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#f7444e]"
        aria-label="Chương dùng để tạo bài luyện tập tự động"
      >
        <option value="">
          {prompt.trim()
            ? "Chọn chương để tạo câu hỏi..."
            : "Không chọn chương"}
        </option>
        {chapters.map((chapter) => (
          <option key={chapter.id} value={chapter.id}>
            {courseNames[chapter.course_id] ?? "Khóa học"} / {chapter.title}
          </option>
        ))}
      </select>
      <button
        onClick={() => onStart(prompt, chapterId || undefined)}
        disabled={disabled || Boolean(prompt.trim() && !chapterId)}
        className="w-full rounded-xl bg-[#f7444e] py-2 text-sm font-semibold text-white transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Bắt đầu
      </button>
    </section>
  );
}
