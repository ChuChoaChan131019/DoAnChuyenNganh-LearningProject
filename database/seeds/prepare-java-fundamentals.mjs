// Generates a reviewable draft-only script. Never connects to a database or reads .env.
import {writeFile} from 'node:fs/promises';
import {course} from './java-fundamentals.dataset.mjs';
const quote=value=>"'"+String(value).replaceAll("'","''")+"'";
const id=(group,n)=>`${group}000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
let questionCount=0,optionCount=0,lessonCount=0;
const parts=[`-- Generated Java starter course: ALL content remains draft. No existing rows are updated.
-- Review, backup and approval required before any Production import. Never run as a migration.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $java_seed$
DECLARE actor_id uuid;
BEGIN
 IF to_regprocedure('private.phase2_language_row_guard()') IS NULL OR EXISTS (
   SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('private.phase2_language_row_guard()')
     AND position('Java is draft-only' IN prosrc)>0) THEN
   RAISE EXCEPTION 'Apply the reviewed Java readiness migration first'; END IF;
 IF EXISTS(SELECT 1 FROM public.courses WHERE id=${quote(id('31',1))} OR slug=${quote(course.slug)}) THEN
   RAISE EXCEPTION 'Java starter course already exists; refusing to overwrite or duplicate it'; END IF;
 SELECT id INTO actor_id FROM public.profiles WHERE role='content_manager' ORDER BY id LIMIT 1;
 IF actor_id IS NULL THEN RAISE EXCEPTION 'A Content Manager is required to own the Java draft'; END IF;
 INSERT INTO public.courses(id,title,slug,description,level,status,created_by,programming_language)
 VALUES(${quote(id('31',1))},${quote(course.title)},${quote(course.slug)},${quote(course.description)},'beginner','draft',actor_id,'java');`];
for(const [ci,ch] of course.chapters.entries()){
  const chapter=id('32',ci+1),questions=[];
  parts.push(`INSERT INTO public.chapters(id,course_id,title,order_index,status) VALUES(${quote(chapter)},${quote(id('31',1))},${quote(ch.title)},${ci+1},'draft');`);
  for(const [li,l] of ch.lessons.entries()){
    const lesson=id('33',++lessonCount);
    if(!l.code.includes('public class Main')||!l.content.includes('```java'))throw new Error('Invalid Java lesson');
    parts.push(`INSERT INTO public.lessons(id,chapter_id,title,content,code_example,estimated_duration_minutes,order_index,status,is_ai_generated,created_by,updated_by)
VALUES(${quote(lesson)},${quote(chapter)},${quote(l.title)},${quote(l.content)},${quote(l.code)},${l.duration},${li+1},'draft',false,actor_id,actor_id);`);
    for(const q of l.questions){
      if(q.options.filter(o=>o.correct).length!==1)throw new Error('Invalid question');
      const question=id('34',++questionCount);questions.push(question);
      parts.push(`INSERT INTO public.questions(id,course_id,chapter_id,lesson_id,question_type,difficulty,content,explanation,status,is_ai_generated)
VALUES(${quote(question)},${quote(id('31',1))},${quote(chapter)},${quote(lesson)},'single_choice','easy',${quote(q.content)},${quote(q.explanation)},'draft',false);`);
      q.options.forEach((o,i)=>parts.push(`INSERT INTO public.question_options(id,question_id,option_text,is_correct,order_index) VALUES(${quote(id('35',++optionCount))},${quote(question)},${quote(o.text)},${o.correct},${i});`));
    }
    if(li===ch.lessons.length-1){
      const e=ch.exercise;
      const payload={lesson_id:lesson,language:'java',title:e.title,difficulty:'easy',objective:e.description,description:e.description,input_format:'Đầu vào theo mô tả, có thể gồm nhiều dòng.',output_format:'In kết quả và xuống dòng.',starter_code:'public class Main {\n    public static void main(String[] args) {\n        // Viết lời giải tại đây\n    }\n}',hint_1:'Xác định dữ liệu đầu vào và kiểu dữ liệu phù hợp.',hint_2:'Dùng cấu trúc dữ liệu và vòng lặp đã học trong chương.',hint_3:'Kiểm tra trường hợp biên, số âm hoặc đầu vào rỗng theo đề.',solution_code:e.solution,solution_explanation:'Đọc đúng định dạng, xử lý theo kiến thức chương và in kết quả; mã tham khảo được giữ ở backend.',test_cases:e.tests.map(([input,expected_output,is_public])=>({input,expected_output,is_public}))};
      parts.push(`PERFORM public.save_code_exercise_draft(actor_id,${quote(JSON.stringify(payload))}::jsonb,NULL,0);`);
    }
  }
  const quiz=id('36',ci+1);
  parts.push(`INSERT INTO public.quizzes(id,course_id,chapter_id,title,duration_minutes,pass_percentage,is_active,quiz_type)
VALUES(${quote(quiz)},${quote(id('31',1))},${quote(chapter)},${quote('Ôn tập Java: '+ch.title)},20,60,false,'exam');`);
  questions.forEach((q,i)=>parts.push(`INSERT INTO public.quiz_questions(quiz_id,question_id,score_weight) VALUES(${quote(quiz)},${quote(q)},1);`));
}
parts.push('END;\n$java_seed$;\nCOMMIT;\n');
const sql=parts.join('\n');
if(process.argv.includes('--sql')){
  const target=new URL('./java-fundamentals.draft.sql',import.meta.url);
  await writeFile(target,sql,'utf8');
  console.log('Prepared database/seeds/java-fundamentals.draft.sql; NOT executed.');
}
export {sql};
console.log(JSON.stringify({course:1,chapters:course.chapters.length,lessons:lessonCount,questions:questionCount,quizzes:course.chapters.length,code_exercises:course.chapters.length,status:'draft',database_connections:0}));
