// After backend build: node --env-file=backend/.env scripts/verify-ai-learner-practice.mjs
// Reads one existing published lesson and generates three questions; never saves them.
import { ConfigService } from "@nestjs/config";
import { AiService } from "../backend/dist/modules/ai/ai.service.js";
import { SupabaseService } from "../backend/dist/config/supabase.service.js";
const config = new ConfigService(process.env);
const db = new SupabaseService(config).getAdminClient();
const { data, error } = await db
  .from("lessons")
  .select("title,content,code_example")
  .eq("status", "published")
  .limit(30);
if (error) throw new Error("Cannot read published lesson context");
const lesson = data.find(
  (row) => row.content?.replace(/<[^>]*>/g, "").trim().length > 100,
);
if (!lesson) throw new Error("No suitable published lesson found");
const context = `${lesson.title}\n${lesson.content}\n${lesson.code_example || ""}`;
const start = Date.now();
try {
  const questions = await new AiService(config, {}).generatePracticeQuestions(
    "Tạo câu hỏi ngắn bằng tiếng Việt.",
    3,
    context,
    "easy",
  );
  console.log(
    JSON.stringify({
      success: true,
      elapsed_ms: Date.now() - start,
      count: questions.length,
      valid: questions.every(
        (q) => q.difficulty === "easy" && q.options.some((o) => o.is_correct),
      ),
      database_writes: 0,
    }),
  );
} catch (error) {
  console.error(
    JSON.stringify({
      success: false,
      error:
        typeof error.getResponse === "function"
          ? error.getResponse()
          : error.name,
    }),
  );
  process.exitCode = 1;
}
