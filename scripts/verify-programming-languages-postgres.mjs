// Synthetic PostgreSQL 17 cluster only. Never reads .env or a connection string.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import net from "node:net";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import pg from "pg";
const exec = promisify(execFile);
const bin = process.env.PG_BIN || "C:/Program Files/PostgreSQL/17/bin";
const useDocker =
  process.argv.includes("--docker") ||
  !existsSync(path.join(bin, "initdb.exe"));
const containerName = "learning-phase2-pg-" + randomUUID();
const directory = await mkdtemp(path.join(tmpdir(), "learning-phase2-pg-"));
const port = await new Promise((resolve) => {
  const server = net.createServer();
  server.listen(0, "127.0.0.1", () => {
    const port = server.address().port;
    server.close(() => resolve(port));
  });
});
const clients = [];
const results = [];
let started = false;
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const actor = uuid(1),
  learner = uuid(2),
  course = uuid(10),
  chapter = uuid(20),
  lesson = uuid(30);
const run = (file, args) =>
  exec(path.join(bin, file), args, {
    windowsHide: true,
    timeout: 30000,
    maxBuffer: 1024 * 1024,
  });
async function connect(role) {
  const c = new pg.Client({
    host: "127.0.0.1",
    port,
    user: "phase2_test_owner",
    database: "postgres",
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
  });
  await c.connect();
  clients.push(c);
  if (useDocker) {
    assert.equal(
      (await c.query("SELECT current_setting('cluster_name') name")).rows[0]
        .name,
      containerName,
      "Refuse any existing database",
    );
  } else {
    const location = await c.query(
      "SELECT current_setting('data_directory') AS directory",
    );
    assert.equal(
      path.resolve(location.rows[0].directory),
      path.resolve(directory),
      "Refuse any existing database",
    );
  }
  if (role) await c.query(`SET ROLE ${role}`);
  return c;
}
const sql = async (name) =>
  readFile(new URL("../database/migrations/" + name, import.meta.url), "utf8");
async function rejected(c, query, args, code) {
  await assert.rejects(
    c.query(query, args),
    (e) => !code || [].concat(code).includes(e.code),
  );
}
const payload = (lesson_id = lesson) => ({
  lesson_id,
  title: "Synthetic sum",
  difficulty: "easy",
  objective: "Sum",
  description: "Fixture",
  input_format: "Two lines",
  output_format: "Sum",
  starter_code: "// fixture",
  hint_1: "Read",
  hint_2: "Parse",
  hint_3: "Add",
  solution_code: "Console.WriteLine(3);",
  solution_explanation: "Add",
  test_cases: [
    { input: "1\n2\n", expected_output: "3", is_public: true },
    { input: "2\n1\n", expected_output: "3", is_public: false },
  ],
});
async function save(c, body, id = null, version = 0) {
  return (
    await c.query(
      "SELECT public.save_code_exercise_draft($1,$2::jsonb,$3,$4) AS result",
      [actor, JSON.stringify(body), id, version],
    )
  ).rows[0].result;
}
async function check(name, fn) {
  await fn();
  results.push(name);
  console.log("PASS " + name);
}
try {
  if (useDocker) {
    await exec(
      "docker.exe",
      [
        "run",
        "--rm",
        "-d",
        "--name",
        containerName,
        "-p",
        `127.0.0.1:${port}:5432`,
        "-e",
        "POSTGRES_USER=phase2_test_owner",
        "-e",
        "POSTGRES_HOST_AUTH_METHOD=trust",
        "--tmpfs",
        "/var/lib/postgresql/data:rw,size=256m",
        "postgres:17",
        "-c",
        `cluster_name=${containerName}`,
      ],
      { windowsHide: true, timeout: 30000 },
    );
    started = true;
    let ready = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        await exec(
          "docker.exe",
          ["exec", containerName, "pg_isready", "-h", "127.0.0.1", "-U", "phase2_test_owner"],
          { windowsHide: true, timeout: 3000 },
        );
        ready = true;
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    assert.ok(ready, "Isolated PostgreSQL did not start");
  } else {
    await run("initdb.exe", [
      "-D",
      directory,
      "--auth=trust",
      "--no-locale",
      "--encoding=UTF8",
      "--username=phase2_test_owner",
    ]);
    await run("pg_ctl.exe", [
      "-D",
      directory,
      "-l",
      path.join(directory, "server.log"),
      "-o",
      `-h 127.0.0.1 -p ${port}`,
      "-w",
      "start",
    ]);
    started = true;
  }
  const admin = await connect();
  await admin.query(
    await readFile(
      new URL(
        "../backend/test/fixtures/programming-languages.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  for (const f of [
    "20261103135132_code_exercises.sql",
    "20261106160000_code_exercise_progress.sql",
    "20261122090000_code_exercise_submissions.sql",
    "20261125120000_allow_managers_to_publish_code_exercises.sql",
    "20261126065322_content_catalog_pagination.sql",
    "20261115093000_ai_question_history.sql",
    "20261213090000_code_exercise_language.sql",
  ])
    await admin.query(await sql(f));
  await admin.query(`
  CREATE TABLE public.code_submissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    exercise_id uuid NOT NULL
      REFERENCES public.code_exercises(id) ON DELETE RESTRICT,

    revision_id uuid NOT NULL
      REFERENCES public.code_exercise_revisions(id) ON DELETE RESTRICT,

    user_id uuid NOT NULL
      REFERENCES public.profiles(id) ON DELETE RESTRICT,

    submitted_code text NOT NULL,

    status text NOT NULL CHECK (
      status IN (
        'passed',
        'wrong_answer',
        'compile_error',
        'runtime_error',
        'time_limit',
        'runner_unavailable'
      )
    ),

    passed_cases integer NOT NULL DEFAULT 0
      CHECK (passed_cases >= 0),

    total_cases integer NOT NULL DEFAULT 0,

    result_details jsonb NOT NULL DEFAULT '[]'::jsonb,

    submitted_at timestamptz NOT NULL DEFAULT now(),

    CHECK (total_cases >= passed_cases)
  )
`);
  const records = [];
  for (let i = 0; i < 16; i++) records.push(await save(admin, payload()));
  const first = records[0];
  await admin.query("SELECT public.publish_code_exercise_draft($1,$2,$3,$4)", [
    actor,
    first.id,
    first.revision_id,
    first.edit_version,
  ]);
  await admin.query(
    "SELECT public.submit_code_exercise($1,$2,$3,$4,2,2,$5::jsonb)",
    [learner, first.id, first.revision_id, "Console.WriteLine(3);", "[]"],
  );
  // Synthetic mixed baseline: 16 C# (13 published, 3 draft) plus one published JavaScript.
  for (const index of Array.from({length:12},(_,i)=>i+4)) {
    const x=records[index];
    await admin.query('SELECT public.publish_code_exercise_draft($1,$2,$3,$4)',[actor,x.id,x.revision_id,x.edit_version]);
  }
  await admin.query('UPDATE code_exercises SET archived_at=now() WHERE id=$1',[records[15].id]);
  const javascript=await save(admin,{...payload(),language:'javascript',title:'Synthetic JavaScript',solution_code:'console.log(3)'});
  await admin.query('SELECT public.publish_code_exercise_draft($1,$2,$3,$4)',[actor,javascript.id,javascript.revision_id,javascript.edit_version]);
  await admin.query('SELECT public.submit_code_exercise($1,$2,$3,$4,2,2,$5::jsonb)',[learner,javascript.id,javascript.revision_id,'console.log(3)','[]']);
  const tables = (
    await admin.query(
      "SELECT schemaname,tablename FROM pg_tables WHERE schemaname IN ('public','private') ORDER BY schemaname,tablename",
    )
  ).rows;
  const capture = async () => {
    const output = {};
    for (const t of tables) {
      const name = `${t.schemaname}.${t.tablename}`;
      const rows = (
        await admin.query(
          `SELECT to_jsonb(t)-'programming_language' AS row FROM ${name} t ORDER BY (to_jsonb(t)-'programming_language')::text`,
        )
      ).rows;
      output[name] = rows;
    }
    return output;
  };
  const twoStateFirst = !process.argv.includes("--two-state-after");
  const twoState = await sql(
    "20261211090000_two_state_question_publication.sql",
  );
  await admin.query(
    "INSERT INTO questions(id,course_id,chapter_id,lesson_id,content,status,submitted_for_review_at) VALUES($1,$2,$3,$4,'Synthetic rejected history','rejected',now())",
    [uuid(306), uuid(11), uuid(21), uuid(31)],
  );
  if (twoStateFirst)
    await check(
      "two-state migration is applied explicitly before the language baseline",
      async () => {
        await admin.query(twoState);
        assert.deepEqual(
          (
            await admin.query(
              "SELECT status,submitted_for_review_at FROM questions WHERE id=$1",
              [uuid(306)],
            )
          ).rows[0],
          { status: "draft", submitted_for_review_at: null },
        );
      },
    );
  const baseline = await capture();
  const originalRpcs = (
    await admin.query(
      "SELECT oid::regprocedure::text AS signature,oid,proacl::text,prosecdef,proconfig,prorettype,proretset FROM pg_proc WHERE pronamespace='public'::regnamespace ORDER BY oid",
    )
  ).rows;
  await admin.query(
    "DO $$ DECLARE t record; BEGIN FOR t IN SELECT schemaname,tablename FROM pg_tables WHERE schemaname IN ('public','private') LOOP EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',t.schemaname,t.tablename); END LOOP; END $$",
  );
  await admin.query(
    "GRANT USAGE ON SCHEMA public,private TO service_role; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public,private TO service_role",
  );
  const migration = await sql(
    "20261213151926_programming_language_metadata.sql",
  );
  await check(
    "ambiguous RPC BEGIN matching fails closed and all migration changes roll back",
    async () => {
      const original = (
        await admin.query(
          "SELECT pg_get_functiondef(oid) definition,prosrc FROM pg_proc WHERE oid='public.save_code_exercise_draft(uuid,jsonb,uuid,integer)'::regprocedure",
        )
      ).rows[0];
      await admin.query(
        original.definition.replace(
          original.prosrc,
          "/*\nBEGIN\n*/\n" + original.prosrc,
        ),
      );
      await rejected(admin, migration, [], "P0001");
      await admin.query("ROLLBACK");
      assert.deepEqual(await capture(), baseline);
      assert.equal(
        (
          await admin.query(
            "SELECT count(*)::int n FROM information_schema.columns WHERE table_schema='public' AND table_name='courses' AND column_name='programming_language'",
          )
        ).rows[0].n,
        0,
      );
      await admin.query(original.definition);
    },
  );
  await check(
    "partial deployment with NULL course language is rejected atomically",
    async () => {
      await admin.query(
        "ALTER TABLE courses ADD programming_language text; UPDATE courses SET programming_language='csharp'",
      );
      await admin.query(
        "UPDATE courses SET programming_language=NULL WHERE id=$1",
        [uuid(10)],
      );
      await rejected(admin, migration, [], "P0001");
      await admin.query("ROLLBACK");
      assert.deepEqual(await capture(), baseline);
      await admin.query("ALTER TABLE courses DROP COLUMN programming_language");
    },
  );
  await check(
    "partial deployment with wrong column type is rejected atomically",
    async () => {
      await admin.query("ALTER TABLE courses ADD programming_language integer");
      await rejected(admin, migration, [], "42804");
      await admin.query("ROLLBACK");
      await admin.query("ALTER TABLE courses DROP COLUMN programming_language");
    },
  );
  await check(
    "backfill rejects cross-table trigger side effects and rolls back history writes",
    async () => {
      await admin.query(
        "CREATE TABLE private.fixture_audit(id integer); CREATE FUNCTION private.fixture_audit_revision() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO private.fixture_audit VALUES(1); RETURN NEW; END $$; CREATE TRIGGER fixture_audit_revision BEFORE UPDATE ON code_exercise_revisions FOR EACH ROW EXECUTE FUNCTION private.fixture_audit_revision()",
      );
      await rejected(admin, migration, [], "P0001");
      await admin.query("ROLLBACK");
      assert.equal(
        (await admin.query("SELECT count(*)::int n FROM private.fixture_audit"))
          .rows[0].n,
        0,
      );
      assert.deepEqual(await capture(), baseline);
      await admin.query(
        "DROP TRIGGER fixture_audit_revision ON code_exercise_revisions; DROP FUNCTION private.fixture_audit_revision(); DROP TABLE private.fixture_audit",
      );
    },
  );
  await check(
    "unexpected timestamp trigger aborts backfill and rolls the migration back",
    async () => {
      await admin.query(
        "CREATE FUNCTION private.fixture_touch_revision() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=OLD.updated_at+interval '1 second'; RETURN NEW; END $$; CREATE TRIGGER fixture_touch_revision BEFORE UPDATE ON code_exercise_revisions FOR EACH ROW EXECUTE FUNCTION private.fixture_touch_revision()",
      );
      await rejected(admin, migration, [], "P0001");
      await admin.query("ROLLBACK");
      assert.deepEqual(await capture(), baseline);
      assert.equal(
        (
          await admin.query(
            "SELECT count(*)::int n FROM information_schema.columns WHERE table_schema='public' AND table_name='courses' AND column_name='programming_language'",
          )
        ).rows[0].n,
        0,
      );
      await admin.query(
        "DROP TRIGGER fixture_touch_revision ON code_exercise_revisions; DROP FUNCTION private.fixture_touch_revision()",
      );
    },
  );
  await check(
    "migration preserves all fixture rows, including orphan quiz user and five cross-course Quick details",
    async () => {
      await admin.query(migration);
      assert.deepEqual(await capture(), baseline);
    },
  );
  await check(
    "backfill keeps sixteen Csharp and one JavaScript revision in three Csharp courses",
    async () => {
      assert.equal(
        (
          await admin.query(
            "SELECT count(*)::int n FROM courses WHERE programming_language='csharp'",
          )
        ).rows[0].n,
        3,
      );
      assert.equal(
        (
          await admin.query(
            "SELECT count(*)::int n FROM code_exercise_revisions WHERE programming_language='csharp'",
          )
        ).rows[0].n,
        16,
      );
    },
  );
  await check(
    "legacy RPC OIDs, ACLs, security and return contracts are preserved",
    async () => {
      for (const old of originalRpcs) {
        const now = (
          await admin.query(
            "SELECT oid::regprocedure::text AS signature,oid,proacl::text,prosecdef,proconfig,prorettype,proretset FROM pg_proc WHERE oid=$1",
            [old.oid],
          )
        ).rows[0];
        assert.deepEqual(now, old);
      }
    },
  );
  const service = await connect("service_role");
  await check('JavaScript baseline history, snapshot and language-filtered pagination survive',async()=>{
    const js=(await service.query('SELECT programming_language FROM code_exercise_revisions WHERE id=$1',[javascript.revision_id])).rows[0];
    assert.equal(js.programming_language,'javascript');
    assert.equal((await service.query('SELECT count(*)::int n FROM code_exercise_progress WHERE exercise_id=$1',[javascript.id])).rows[0].n,1);
    assert.equal((await service.query('SELECT count(*)::int n FROM code_exercise_submissions WHERE exercise_id=$1',[javascript.id])).rows[0].n,1);
    const page=await service.query("SELECT * FROM list_learner_code_exercises_languages($1,p_language=>'javascript',p_limit=>1)",[learner]);
    assert.equal(page.rows.length,1);assert.equal(page.rows[0].id,javascript.id);assert.equal(page.rows[0].language,'javascript');
    const old=(await service.query('SELECT * FROM list_learner_code_exercises($1,p_limit=>51)',[learner])).rows;
    const current=(await service.query('SELECT * FROM list_learner_code_exercises_languages($1,p_limit=>51)',[learner])).rows.map(({language,course_programming_language,...row})=>row);
    assert.deepEqual(current,old);
  });
  await check('unused draft changes Csharp/JavaScript atomically; old edit version is rejected',async()=>{
    let draft=await save(service,payload());
    const changed=await save(service,{...payload(),language:'javascript'},draft.id,draft.edit_version);
    assert.equal(changed.edit_version,draft.edit_version+1);
    assert.equal((await service.query('SELECT programming_language FROM code_exercise_revisions WHERE id=$1',[draft.revision_id])).rows[0].programming_language,'javascript');
    await rejected(service,'SELECT save_code_exercise_draft($1,$2,$3,$4)',[actor,JSON.stringify(payload()),draft.id,draft.edit_version],'PT409');
    await rejected(service,"UPDATE code_exercises SET language='csharp' WHERE id=$1",[draft.id],'23514');
    await service.query('BEGIN');
    await service.query("UPDATE code_exercises SET language='csharp' WHERE id=$1",[draft.id]);
    await service.query("UPDATE code_exercise_revisions SET programming_language='csharp',edit_version=edit_version+1 WHERE id=$1",[draft.revision_id]);
    await service.query('COMMIT');
    await rejected(service,"UPDATE code_exercises SET language='csharp' WHERE id=$1",[javascript.id],'23514');
  });
  await check('atomic copy preserves execution snapshot, hints, solution and hidden cases; roles checked',async()=>{
    const copy=(await service.query('SELECT copy_code_exercise_draft($1,$2) result',[actor,javascript.id])).rows[0].result;
    assert.equal(copy.language,'javascript');assert.notEqual(copy.id,javascript.id);
    const revision=(await service.query('SELECT programming_language,solution_code,hint_1 FROM code_exercise_revisions WHERE id=$1',[copy.revision_id])).rows[0];
    assert.equal(revision.programming_language,'javascript');assert.equal(revision.solution_code,'console.log(3)');assert.equal(revision.hint_1,'Read');
    assert.equal((await service.query('SELECT count(*)::int n FROM code_test_cases WHERE revision_id=$1',[copy.revision_id])).rows[0].n,2);
    await rejected(service,'SELECT copy_code_exercise_draft($1,$2)',[learner,javascript.id],'42501');
    for(const lang of ['csharp','java']) await rejected(service,'UPDATE code_exercise_revisions SET programming_language=$1,edit_version=edit_version+1 WHERE id=$2',[lang,javascript.revision_id],'23514');
  });

  await check(
    "course NULL/invalid and revision NULL/forged languages rejected",
    async () => {
      for (const value of [null, "python", ""])
        await rejected(
          service,
          "INSERT INTO courses(title,slug,programming_language) VALUES($1,$2,$3)",
          ["Bad", "bad-" + String(value), value],
        );
      await rejected(
        service,
        "UPDATE code_exercise_revisions SET programming_language=$1 WHERE id=$2",
        ["java", first.revision_id],
        "23514",
      );
      await rejected(
        service,
        "INSERT INTO code_exercise_revisions(exercise_id,revision_no,title,programming_language) VALUES($1,2,$2,NULL)",
        [first.id, "Invalid"],
        "23502",
      );
      await rejected(
        service,
        "INSERT INTO code_exercise_revisions(exercise_id,revision_no,title,programming_language) VALUES($1,2,$2,$3)",
        [first.id, "Invalid", "java"],
        "23514",
      );
    },
  );
  await check(
    "content and history both prevent changing a course language",
    async () => {
      for (const c of [uuid(10), uuid(12)])
        await rejected(
          service,
          "UPDATE courses SET programming_language='java',status='draft' WHERE id=$1",
          [c],
          "23514",
        );
    },
  );
  const javaCourse = uuid(80),
    javaChapter = uuid(81),
    javaLesson = uuid(82);
  await service.query(
    "INSERT INTO courses(id,title,slug,programming_language) VALUES($1,'Java fixture','java-fixture','java')",
    [javaCourse],
  );
  await service.query(
    "INSERT INTO chapters(id,course_id,title) VALUES($1,$2,'Fixture')",
    [javaChapter, javaCourse],
  );
  await service.query(
    "INSERT INTO lessons(id,chapter_id,title) VALUES($1,$2,'Fixture')",
    [javaLesson, javaChapter],
  );
  let javaDraft;
  await check(
    "Java draft derives language; forged RPC payload is rejected",
    async () => {
      javaDraft = await save(service, {
        ...payload(javaLesson),
        programming_language: "java",
      });
      assert.equal(
        (
          await service.query(
            "SELECT programming_language FROM code_exercise_revisions WHERE id=$1",
            [javaDraft.revision_id],
          )
        ).rows[0].programming_language,
        "java",
      );
      await rejected(
        service,
        "SELECT public.save_code_exercise_draft($1,$2::jsonb,NULL,0)",
        [
          actor,
          JSON.stringify({
            ...payload(javaLesson),
            programming_language: "csharp",
          }),
        ],
        "23514",
      );
    },
  );
  await check(
    "cross-language chapter, lesson, question and exercise moves rejected",
    async () => {
      await rejected(
        service,
        "UPDATE chapters SET course_id=$1 WHERE id=$2",
        [javaCourse, chapter],
        "23514",
      );
      await rejected(
        service,
        "UPDATE lessons SET chapter_id=$1 WHERE id=$2",
        [javaChapter, lesson],
        "23514",
      );
      await rejected(
        service,
        "UPDATE questions SET course_id=$1,chapter_id=$2,lesson_id=$3 WHERE id=$4",
        [javaCourse, javaChapter, javaLesson, uuid(301)],
        "23514",
      );
      await rejected(
        service,
        "UPDATE code_exercises SET lesson_id=$1 WHERE id=$2",
        [javaLesson, records[1].id],
        "23514",
      );
    },
  );
  await check(
    "published Csharp exercise still cannot move to same-language lesson",
    async () => {
      await rejected(
        service,
        "UPDATE code_exercises SET lesson_id=$1 WHERE id=$2",
        [uuid(31), first.id],
        "23514",
      );
    },
  );
  await check(
    "all Java publication paths and legacy learner RPCs are blocked",
    async () => {
      for (const [table, id] of [
        ["courses", javaCourse],
        ["chapters", javaChapter],
        ["lessons", javaLesson],
        ["code_exercise_revisions", javaDraft.revision_id],
      ])
        await rejected(
          service,
          `UPDATE ${table} SET status='published' WHERE id=$1`,
          [id],
          "23514",
        );
      await rejected(
        service,
        "SELECT public.publish_code_exercise_draft($1,$2,$3,$4)",
        [actor, javaDraft.id, javaDraft.revision_id, javaDraft.edit_version],
        "22023",
      );
      await rejected(
        service,
        "SELECT public.save_learner_code_progress($1,$2,$3,0)",
        [learner, javaDraft.id, "class Main {}"],
        "22023",
      );
      await rejected(
        service,
        "SELECT public.open_code_exercise_hint($1,$2,1)",
        [learner, javaDraft.id],
        "22023",
      );
      await rejected(
        service,
        "SELECT public.record_code_exercise_run($1,$2)",
        [learner, javaDraft.id],
        "22023",
      );
      await rejected(
        service,
        "SELECT public.submit_code_exercise($1,$2,$3,$4,2,2,$5::jsonb)",
        [learner, javaDraft.id, javaDraft.revision_id, "class Main {}", "[]"],
        "22023",
      );
    },
  );
  await check(
    "language filter precedes catalog pagination and old Csharp stats remain global",
    async () => {
      const r = (
        await service.query(
          "SELECT public.content_catalog_page_languages('courses',$1,$2::jsonb,1,1) result",
          [actor, JSON.stringify({ programming_language: "java" })],
        )
      ).rows[0].result;
      assert.equal(r.total, 1);
      assert.equal(r.items.length, 1);
      assert.equal(r.items[0].programming_language, "java");
      const learnerCatalog = (
        await service.query(
          "SELECT public.content_catalog_page_languages('courses',$1,$2::jsonb,1,10) result",
          [learner, JSON.stringify({ programming_language: "java" })],
        )
      ).rows[0].result;
      assert.equal(learnerCatalog.total, 0);
    },
  );
  await check(
    "Csharp run, save, ordered hints and submit remain functional",
    async () => {
      await service.query(
        "SELECT public.record_code_exercise_run_for_revision($1,$2,$3)",
        [learner, first.id, first.revision_id],
      );
      const v = (
        await service.query(
          "SELECT save_version FROM code_exercise_progress WHERE learner_id=$1 AND exercise_id=$2",
          [learner, first.id],
        )
      ).rows[0].save_version;
      await service.query(
        "SELECT public.save_learner_code_progress($1,$2,$3,$4)",
        [learner, first.id, "Console.WriteLine(3);", v],
      );
      await service.query("SELECT public.open_code_exercise_hint($1,$2,1)", [
        learner,
        first.id,
      ]);
      await service.query(
        "SELECT public.submit_code_exercise($1,$2,$3,$4,2,2,$5::jsonb)",
        [learner, first.id, first.revision_id, "Console.WriteLine(3);", "[]"],
      );
    },
  );
  await check(
    "NULL versions and revision IDs rejected by RPC entry guards",
    async () => {
      await rejected(
        service,
        "SELECT public.publish_code_exercise_draft($1,$2,NULL,NULL)",
        [actor, first.id],
        "22023",
      );
      await rejected(
        service,
        "SELECT public.submit_code_exercise($1,$2,NULL,$3,2,2,$4::jsonb)",
        [learner, first.id, "code", "[]"],
        "22023",
      );
      await rejected(
        service,
        "SELECT public.save_code_exercise_draft($1,$2::jsonb,NULL,NULL)",
        [actor, JSON.stringify(payload())],
        "22023",
      );
    },
  );
  const a = await connect("service_role"),
    b = await connect("service_role");
  await check(
    "unrelated exercise writes proceed concurrently on two connections",
    async () => {
      await a.query("BEGIN");
      await a.query(
        "UPDATE code_exercise_revisions SET title=title WHERE id=$1",
        [records[1].revision_id],
      );
      await b.query("BEGIN");
      await b.query(
        "UPDATE code_exercise_revisions SET title=title WHERE id=$1",
        [records[2].revision_id],
      );
      await b.query("COMMIT");
      await a.query("COMMIT");
    },
  );
  await check(
    "Java cannot enter progress/submission through direct service-role writes",
    async () => {
      await rejected(
        service,
        "INSERT INTO code_exercise_progress(learner_id,exercise_id) VALUES($1,$2)",
        [learner, javaDraft.id],
        "23514",
      );
      await rejected(
        service,
        "INSERT INTO code_exercise_submissions(learner_id,exercise_id,revision_id,submitted_code,total_cases,passed_cases,all_passed) VALUES($1,$2,$3,$4,1,1,true)",
        [learner, javaDraft.id, javaDraft.revision_id, "class Main {}"],
        "23514",
      );
    },
  );
  await check(
    "all six Csharp catalogs retain original responses except additive language metadata",
    async () => {
      const strip = (value) =>
        Array.isArray(value)
          ? value.map(strip)
          : value && typeof value === "object"
            ? Object.fromEntries(
                Object.entries(value)
                  .filter(([key]) => key !== "programming_language")
                  .map(([key, v]) => [key, strip(v)]),
              )
            : value;
      for (const kind of [
        "courses",
        "lessons",
        "questions",
        "quizzes",
        "code",
        "review",
      ]) {
        const old = (
          await service.query("SELECT content_catalog_page($1,$2) result", [
            kind,
            actor,
          ])
        ).rows[0].result;
        const next = (
          await service.query(
            "SELECT content_catalog_page_languages($1,$2) result",
            [kind, actor],
          )
        ).rows[0].result;
        assert.deepEqual(strip(next), strip(old), kind);
      }
    },
  );
  await check(
    "Java question/quiz drafts allowed but approval and cross-language links rejected",
    async () => {
      await service.query(
        "INSERT INTO questions(id,course_id,chapter_id,lesson_id,content,status) VALUES($1,$2,$3,$4,'Fixture','draft')",
        [uuid(85), javaCourse, javaChapter, javaLesson],
      );
      await service.query(
        "INSERT INTO quizzes(id,course_id,chapter_id,title,is_active) VALUES($1,$2,$3,'Fixture',false)",
        [uuid(86), javaCourse, javaChapter],
      );
      await service.query(
        "INSERT INTO quiz_questions(quiz_id,question_id) VALUES($1,$2)",
        [uuid(86), uuid(85)],
      );
      await rejected(
        service,
        "UPDATE questions SET status='approved' WHERE id=$1",
        [uuid(85)],
        "23514",
      );
      await rejected(
        service,
        "UPDATE quizzes SET is_active=true WHERE id=$1",
        [uuid(86)],
        "23514",
      );
      await rejected(
        service,
        "INSERT INTO quiz_questions(quiz_id,question_id) VALUES($1,$2)",
        [uuid(40), uuid(85)],
        "23514",
      );
    },
  );
  await check(
    "NULL pagination/language and restricted actor RPC access rejected",
    async () => {
      await rejected(
        service,
        "SELECT * FROM list_learner_code_exercises($1,p_limit=>NULL)",
        [learner],
        "22023",
      );
      assert.equal(
        (
          await service.query(
            "SELECT code_exercise_published_revision($1) id",
            [javaDraft.id],
          )
        ).rows[0].id,
        null,
      );
      await rejected(
        service,
        "SELECT content_catalog_page_languages('courses',$1,'{}'::jsonb,NULL,10)",
        [actor],
        "22023",
      );
      await rejected(
        service,
        "SELECT content_catalog_page_languages('courses',$1,'{\"programming_language\":null}'::jsonb)",
        [actor],
        "22023",
      );
      await rejected(
        service,
        "SELECT record_code_exercise_run_for_revision($1,$2,$3)",
        [actor, first.id, first.revision_id],
        "42501",
      );
      assert.equal(
        (
          await service.query(
            "SELECT content_catalog_page_languages('courses',$1) result",
            [uuid(3)],
          )
        ).rows[0].result.total,
        4,
      );
    },
  );
  assert.notEqual(
    (await a.query("SELECT pg_backend_pid() id")).rows[0].id,
    (await b.query("SELECT pg_backend_pid() id")).rows[0].id,
  );

  await check('two connections: language edits exclude save, copy and publish; stale validation rejected',async()=>{
    const draft=await save(service,payload());
    await a.query('BEGIN');
    const changed=await save(a,{...payload(),language:'javascript'},draft.id,draft.edit_version);
    for(const [query,args] of [
      ['SELECT save_code_exercise_draft($1,$2,$3,$4)',[actor,JSON.stringify(payload()),draft.id,draft.edit_version]],
      ['SELECT copy_code_exercise_draft($1,$2)',[actor,draft.id]],
      ['SELECT publish_code_exercise_draft($1,$2,$3,$4)',[actor,draft.id,draft.revision_id,draft.edit_version]],
    ]) {await b.query('BEGIN');await rejected(b,query,args,'40001');await b.query('ROLLBACK');}
    await a.query('COMMIT');
    await rejected(b,'SELECT publish_code_exercise_draft($1,$2,$3,$4)',[actor,draft.id,draft.revision_id,draft.edit_version],'PT409');
    await b.query('BEGIN');
    const copy=(await b.query('SELECT copy_code_exercise_draft($1,$2) result',[actor,draft.id])).rows[0].result;
    assert.equal(copy.language,'javascript');
    await a.query('BEGIN');
    await rejected(a,'SELECT save_code_exercise_draft($1,$2,$3,$4)',[actor,JSON.stringify(payload()),draft.id,changed.edit_version],'40001');
    await a.query('ROLLBACK');await b.query('COMMIT');
    await b.query('BEGIN');
    await b.query('SELECT publish_code_exercise_draft($1,$2,$3,$4)',[actor,draft.id,draft.revision_id,changed.edit_version]);
    await a.query('BEGIN');
    await rejected(a,'SELECT copy_code_exercise_draft($1,$2)',[actor,draft.id],'40001');
    await a.query('ROLLBACK');await b.query('COMMIT');
    await rejected(service,'SELECT save_code_exercise_draft($1,$2,$3,$4)',[actor,JSON.stringify({...payload(),language:'csharp'}),draft.id,0],['23514','PT409']);
    await rejected(service,"UPDATE code_exercise_revisions SET status='draft' WHERE id=$1",[draft.revision_id],'23514');
  });
  await check('draft with any learner history is immutable, including a stale repeatable-read snapshot',async()=>{
    const draft=await save(service,payload());
    await a.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await a.query('SELECT id FROM code_exercises WHERE id=$1',[draft.id]);
    await b.query('BEGIN');
    await b.query("INSERT INTO code_submissions(exercise_id,revision_id,user_id,submitted_code,status,total_cases,passed_cases) VALUES($1,$2,$3,'synthetic','passed',2,2)",[draft.id,draft.revision_id,learner]);
    await a.query('SAVEPOINT before_conflict');
    await rejected(a,'SELECT save_code_exercise_draft($1,$2,$3,$4)',[actor,JSON.stringify({...payload(),language:'javascript'}),draft.id,draft.edit_version],'40001');
    await a.query('ROLLBACK TO SAVEPOINT before_conflict');await b.query('COMMIT');
    await rejected(a,"UPDATE code_exercises SET language='javascript' WHERE id=$1",[draft.id],'40001');
    await a.query('ROLLBACK');
    await rejected(service,"UPDATE code_exercises SET language='javascript' WHERE id=$1",[draft.id],'23514');
    await rejected(service,"UPDATE code_exercise_revisions SET programming_language='javascript',edit_version=edit_version+1 WHERE id=$1",[draft.revision_id],'23514');
  });
  const emptyCourse = uuid(90);
  await service.query(
    "INSERT INTO courses(id,title,slug) VALUES($1,'Empty','empty')",
    [emptyCourse],
  );
  await check(
    "two PostgreSQL connections: inserting content races safely with language change",
    async () => {
      await a.query("BEGIN");
      await a.query(
        "INSERT INTO chapters(id,course_id,title) VALUES($1,$2,'Race')",
        [uuid(91), emptyCourse],
      );
      await b.query("BEGIN");
      await rejected(
        b,
        "UPDATE courses SET programming_language='java' WHERE id=$1",
        [emptyCourse],
        "40001",
      );
      await b.query("ROLLBACK");
      await a.query("COMMIT");
      await rejected(
        b,
        "UPDATE courses SET programming_language='java' WHERE id=$1",
        [emptyCourse],
        "23514",
      );
    },
  );
  const emptyTwo = uuid(92);
  await service.query(
    "INSERT INTO courses(id,title,slug) VALUES($1,'Empty two','empty-two')",
    [emptyTwo],
  );
  await check(
    "two PostgreSQL connections: language change wins before content insert",
    async () => {
      await a.query("BEGIN");
      await a.query(
        "UPDATE courses SET programming_language='java' WHERE id=$1",
        [emptyTwo],
      );
      await b.query("BEGIN");
      await rejected(
        b,
        "INSERT INTO chapters(id,course_id,title) VALUES($1,$2,'Race')",
        [uuid(93), emptyTwo],
        "40001",
      );
      await b.query("ROLLBACK");
      await a.query("COMMIT");
      await b.query(
        "INSERT INTO chapters(id,course_id,title) VALUES($1,$2,'After retry')",
        [uuid(93), emptyTwo],
      );
    },
  );
  const newer = await save(service, payload(), first.id, 0);
  await check(
    "same-language draft moves preserve revision language and old rules",
    async () => {
      await service.query(
        "UPDATE code_exercises SET lesson_id=$1 WHERE id=$2",
        [uuid(31), records[1].id],
      );
      assert.equal(
        (
          await service.query(
            "SELECT programming_language FROM code_exercise_revisions WHERE id=$1",
            [records[1].revision_id],
          )
        ).rows[0].programming_language,
        "csharp",
      );
      await service.query(
        "UPDATE code_exercises SET lesson_id=$1 WHERE id=$2",
        [lesson, records[1].id],
      );
    },
  );
  await check(
    "stale REPEATABLE READ snapshots cannot derive an old course language",
    async () => {
      await service.query(
        "INSERT INTO courses(id,title,slug) VALUES($1,'RR fixture','rr-fixture')",
        [uuid(94)],
      );
      await a.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
      await a.query("SELECT programming_language FROM courses WHERE id=$1", [
        uuid(94),
      ]);
      await b.query(
        "UPDATE courses SET programming_language='java' WHERE id=$1",
        [uuid(94)],
      );
      await rejected(
        a,
        "INSERT INTO chapters(id,course_id,title) VALUES($1,$2,'Stale')",
        [uuid(95), uuid(94)],
        "40001",
      );
      await a.query("ROLLBACK");
    },
  );
  await check(
    "two connections: publication excludes Run, Save and Hint on the same exercise",
    async () => {
      await a.query("BEGIN");
      await a.query("SELECT public.publish_code_exercise_draft($1,$2,$3,$4)", [
        actor,
        first.id,
        newer.revision_id,
        newer.edit_version,
      ]);
      for (const [query, args] of [
        [
          "SELECT public.record_code_exercise_run_for_revision($1,$2,$3)",
          [learner, first.id, first.revision_id],
        ],
        [
          "SELECT public.save_learner_code_progress($1,$2,$3,0)",
          [learner, first.id, "code"],
        ],
        ["SELECT public.open_code_exercise_hint($1,$2,1)", [learner, first.id]],
      ]) {
        await b.query("BEGIN");
        await rejected(b, query, args, "40001");
        await b.query("ROLLBACK");
      }
      await a.query("ROLLBACK");
    },
  );
  await check(
    "two connections: publication conflicts with submission, stale result cannot be recorded",
    async () => {
      await a.query("BEGIN");
      await a.query("SELECT public.publish_code_exercise_draft($1,$2,$3,$4)", [
        actor,
        first.id,
        newer.revision_id,
        newer.edit_version,
      ]);
      await b.query("BEGIN");
      await rejected(
        b,
        "SELECT public.submit_code_exercise($1,$2,$3,$4,2,2,$5::jsonb)",
        [learner, first.id, first.revision_id, "old", "[]"],
        "40001",
      );
      await b.query("ROLLBACK");
      await a.query("COMMIT");
      await rejected(
        b,
        "SELECT public.submit_code_exercise($1,$2,$3,$4,2,2,$5::jsonb)",
        [learner, first.id, first.revision_id, "old", "[]"],
        "PT409",
      );
      await rejected(
        b,
        "SELECT public.record_code_exercise_run_for_revision($1,$2,$3)",
        [learner, first.id, first.revision_id],
        "PT409",
      );
    },
  );
  // Additional tests for legacy code_submissions.

  const insertLegacySubmission = `
    INSERT INTO public.code_submissions (
      exercise_id,
      revision_id,
      user_id,
      submitted_code,
      status,
      total_cases,
      passed_cases
    )
    VALUES ($1, $2, $3, $4, 'passed', 2, 2)
    RETURNING id, exercise_id, revision_id, status
  `;

  await check(
    "legacy code_submissions accepts valid Csharp submission",
    async () => {
      const result = await service.query(insertLegacySubmission, [
        first.id,
        newer.revision_id,
        learner,
        "Console.WriteLine(3);",
      ]);

      assert.equal(result.rowCount, 1);
      assert.equal(result.rows[0].exercise_id, first.id);
      assert.equal(result.rows[0].revision_id, newer.revision_id);
      assert.equal(result.rows[0].status, "passed");
    },
  );

  await check("legacy code_submissions rejects Java submission", async () => {
    await assert.rejects(
      service.query(insertLegacySubmission, [
        javaDraft.id,
        javaDraft.revision_id,
        learner,
        "class Main {}",
      ]),
      {
        code: "23514",
        message: "Java learner writes are unavailable in phase 2",
      },
    );
  });

  await check(
    "legacy code_submissions rejects revision from another exercise",
    async () => {
      await assert.rejects(
        service.query(insertLegacySubmission, [
          first.id,
          records[1].revision_id,
          learner,
          "Console.WriteLine(3);",
        ]),
        {
          code: "23514",
          message: "Submission revision does not belong to exercise",
        },
      );
    },
  );

  await check(
    "legacy code_submissions preserves valid historical Csharp revisions",
    async () => {
      const revision = await service.query(
        `SELECT status
         FROM public.code_exercise_revisions
         WHERE id = $1`,
        [first.revision_id],
      );

      assert.equal(revision.rows[0].status, "superseded");

      const result = await service.query(insertLegacySubmission, [
        first.id,
        first.revision_id,
        learner,
        "Console.WriteLine(3);",
      ]);

      assert.equal(result.rowCount, 1);
      assert.equal(result.rows[0].revision_id, first.revision_id);
    },
  );

  await check(
    "anon/authenticated cannot call helpers or access hidden test tables",
    async () => {
      for (const role of ["anon", "authenticated"]) {
        const c = await connect(role);
        await rejected(
          c,
          "SELECT * FROM public.code_test_cases LIMIT 1",
          [],
          "42501",
        );
        await rejected(
          c,
          "SELECT private.phase2_parent_language('courses',$1)",
          [javaCourse],
          "42501",
        );
        await rejected(
          c,
          "SELECT public.submit_code_exercise($1,$2,$3,$4,2,2,$5::jsonb)",
          [learner, first.id, newer.revision_id, "code", "[]"],
          "42501",
        );
      }
    },
  );
  await check(
    "migration can be reapplied without overwriting Java metadata or history",
    async () => {
      const before = await capture();
      await admin.query(migration);
      assert.deepEqual(await capture(), before);
      assert.equal(
        (
          await admin.query(
            "SELECT programming_language FROM courses WHERE id=$1",
            [javaCourse],
          )
        ).rows[0].programming_language,
        "java",
      );
    },
  );
  await check(
    "same-language chapter move cannot invalidate existing question placement",
    async () => {
      await rejected(
        service,
        "UPDATE chapters SET course_id=$1 WHERE id=$2",
        [uuid(10), uuid(21)],
        "23514",
      );
    },
  );
  await check(
    "same-language lesson move cannot invalidate question or discussion placement",
    async () => {
      await rejected(
        service,
        "UPDATE lessons SET chapter_id=$1 WHERE id=$2",
        [uuid(20), uuid(31)],
        "23514",
      );
    },
  );
  await check(
    "same-language quiz/question reparenting and cross-course links cannot invalidate placement",
    async () => {
      await service.query(
        "INSERT INTO quizzes(id,course_id,chapter_id,title,is_active) VALUES($1,$2,$3,'Relation fixture',false)",
        [uuid(880), uuid(11), uuid(21)],
      );
      await service.query(
        "INSERT INTO quiz_questions(quiz_id,question_id) VALUES($1,$2)",
        [uuid(880), uuid(301)],
      );
      await rejected(
        service,
        "UPDATE questions SET course_id=$1,chapter_id=$2,lesson_id=$3 WHERE id=$4",
        [uuid(10), uuid(20), uuid(30), uuid(301)],
        "23514",
      );
      await rejected(
        service,
        "UPDATE quizzes SET course_id=$1,chapter_id=$2 WHERE id=$3",
        [uuid(10), uuid(20), uuid(880)],
        "23514",
      );
      await rejected(
        service,
        "INSERT INTO quiz_questions(quiz_id,question_id) VALUES($1,$2)",
        [uuid(40), uuid(301)],
        "23514",
      );
    },
  );
  await check(
    "discussion placement blocks lesson moves independently of questions",
    async () => {
      await service.query(
        "INSERT INTO lessons(id,chapter_id,title,status) VALUES($1,$2,'Discussion fixture','draft')",
        [uuid(881), uuid(20)],
      );
      await service.query(
        "INSERT INTO discussion_posts(id,chapter_id,lesson_id) VALUES($1,$2,$3)",
        [uuid(882), uuid(20), uuid(881)],
      );
      await rejected(
        service,
        "UPDATE lessons SET chapter_id=$1 WHERE id=$2",
        [uuid(21), uuid(881)],
        "23514",
      );
    },
  );
  await check(
    "two connections: parent moves exclude concurrent dependent inserts in either direction",
    async () => {
      await service.query(
        "INSERT INTO chapters(id,course_id,title) VALUES($1,$2,'Empty move fixture')",
        [uuid(883), uuid(10)],
      );
      await a.query("BEGIN");
      await a.query("UPDATE chapters SET course_id=$1 WHERE id=$2", [
        uuid(11),
        uuid(883),
      ]);
      await b.query("BEGIN");
      await rejected(
        b,
        "INSERT INTO questions(id,course_id,chapter_id,content,status) VALUES($1,$2,$3,'Race','draft')",
        [uuid(884), uuid(10), uuid(883)],
        "40001",
      );
      await b.query("ROLLBACK");
      await a.query("ROLLBACK");
      await b.query("BEGIN");
      await b.query(
        "INSERT INTO questions(id,course_id,chapter_id,content,status) VALUES($1,$2,$3,'Race','draft')",
        [uuid(884), uuid(10), uuid(883)],
      );
      const parentMovePid = (await a.query("SELECT pg_backend_pid() pid"))
        .rows[0].pid;
      await a.query("BEGIN");
      const pendingMove = a
        .query("UPDATE chapters SET course_id=$1 WHERE id=$2", [
          uuid(11),
          uuid(883),
        ])
        .then(
          () => ({ code: "ok" }),
          (error) => ({ code: error.code }),
        );
      let waiting = false;
      for (let attempt = 0; attempt < 200; attempt++) {
        if (
          (
            await admin.query(
              "SELECT wait_event_type FROM pg_stat_activity WHERE pid=$1",
              [parentMovePid],
            )
          ).rows[0]?.wait_event_type === "Lock"
        ) {
          waiting = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      assert.ok(
        waiting,
        "Parent move must wait for the independent child writer",
      );
      await b.query("COMMIT");
      assert.equal((await pendingMove).code, "23514");
      await a.query("ROLLBACK");
      await rejected(
        a,
        "UPDATE chapters SET course_id=$1 WHERE id=$2",
        [uuid(11), uuid(883)],
        "23514",
      );
    },
  );
  await check(
    "assigning the same parent in a draft save does not exclude unrelated writers",
    async () => {
      await a.query("BEGIN");
      await a.query("UPDATE questions SET content=content WHERE id=$1", [
        uuid(301),
      ]);
      await b.query("BEGIN");
      await save(b, payload(), records[3].id, records[3].edit_version);
      await b.query("ROLLBACK");
      await a.query("ROLLBACK");
    },
  );
  await check(
    "course gate returns 40001 for Practice, AI, Discussion, Materials and Quiz Attempt writes",
    async () => {
      await a.query("BEGIN");
      await a.query("UPDATE courses SET title=title WHERE id=$1", [uuid(10)]);
      for (const [query, args] of [
        [
          "INSERT INTO practice_attempts(id,user_id,course_id,mode) VALUES($1,$2,$3,$4)",
          [uuid(890), learner, uuid(10), "quick"],
        ],
        [
          "INSERT INTO ai_tutor_conversations(id,course_id) VALUES($1,$2)",
          [uuid(891), uuid(10)],
        ],
        [
          "INSERT INTO discussion_posts(id,chapter_id,lesson_id) VALUES($1,$2,$3)",
          [uuid(892), uuid(20), uuid(30)],
        ],
        [
          "INSERT INTO materials(id,lesson_id) VALUES($1,$2)",
          [uuid(893), uuid(30)],
        ],
        [
          "INSERT INTO quiz_attempts(id,quiz_id,user_id) VALUES($1,$2,$3)",
          [uuid(894), uuid(40), learner],
        ],
      ]) {
        await b.query("BEGIN");
        await rejected(b, query, args, "40001");
        await b.query("ROLLBACK");
      }
      await a.query("ROLLBACK");
    },
  );
  await check(
    "new functions deny PUBLIC/anon/authenticated EXECUTE despite default ACLs",
    async () => {
      const functions = (
        await admin.query(
          "SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='private' AND p.proname LIKE 'phase2_%') OR (n.nspname='public' AND p.proname IN ('content_catalog_page_languages','record_code_exercise_run_for_revision'))",
        )
      ).rows;
      for (const { oid } of functions)
        for (const role of ["anon", "authenticated"])
          assert.equal(
            (
              await admin.query(
                "SELECT has_function_privilege($1,$2::oid,'EXECUTE') allowed",
                [role, oid],
              )
            ).rows[0].allowed,
            false,
          );
      assert.equal(
        (
          await admin.query(
            "SELECT count(*)::int n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','private') AND c.relkind IN ('r','p') AND NOT c.relrowsecurity",
          )
        ).rows[0].n,
        0,
      );
    },
  );
  await check(
    "two raw DML transactions expose 40P01 on inverted row order; both roll back",
    async () => {
      const ids = [records[1].revision_id, records[2].revision_id];
      const before = (
        await service.query(
          "SELECT id,title FROM code_exercise_revisions WHERE id=ANY($1::uuid[]) ORDER BY id",
          [ids],
        )
      ).rows;
      await a.query("BEGIN");
      await b.query("BEGIN");
      await a.query(
        "UPDATE code_exercise_revisions SET title=title WHERE id=$1",
        [ids[0]],
      );
      await b.query(
        "UPDATE code_exercise_revisions SET title=title WHERE id=$1",
        [ids[1]],
      );
      const execute = async (c, id) => {
        try {
          await c.query(
            "UPDATE code_exercise_revisions SET title=title WHERE id=$1",
            [id],
          );
          return "ok";
        } catch (error) {
          await c.query("ROLLBACK");
          return error.code;
        }
      };
      const outcome = await Promise.all([
        execute(a, ids[1]),
        execute(b, ids[0]),
      ]);
      await a.query("ROLLBACK");
      await b.query("ROLLBACK");
      assert.deepEqual(outcome.sort(), ["40P01", "ok"]);
      assert.deepEqual(
        (
          await service.query(
            "SELECT id,title FROM code_exercise_revisions WHERE id=ANY($1::uuid[]) ORDER BY id",
            [ids],
          )
        ).rows,
        before,
      );
    },
  );
  if (!twoStateFirst)
    await check(
      "two-state migration after language metadata preserves language and historical exceptions",
      async () => {
        await admin.query(twoState);
        assert.equal(
          (
            await admin.query("SELECT status FROM questions WHERE id=$1", [
              uuid(306),
            ])
          ).rows[0].status,
          "draft",
        );
        assert.equal(
          (
            await admin.query(
              "SELECT programming_language FROM courses WHERE id=$1",
              [javaCourse],
            )
          ).rows[0].programming_language,
          "java",
        );
      },
    );
  await check(
    "two-state Csharp approval writes history; Java approval rolls back entirely",
    async () => {
      const approved = (
        await service.query(
          "SELECT * FROM transition_shared_question_with_history($1,$2,'approve',1)",
          [actor, uuid(306)],
        )
      ).rows[0];
      assert.equal(approved.status, "approved");
      await rejected(
        service,
        "SELECT * FROM transition_shared_question_with_history($1,$2,'approve',1)",
        [actor, uuid(85)],
        "23514",
      );
      assert.equal(
        (
          await service.query(
            "SELECT count(*)::int n FROM question_history WHERE question_id=$1",
            [uuid(85)],
          )
        ).rows[0].n,
        0,
      );
      assert.equal(
        (
          await service.query("SELECT status FROM questions WHERE id=$1", [
            uuid(85),
          ])
        ).rows[0].status,
        "draft",
      );
    },
  );
  await check(
    "all production preflight SELECTs run read-only with valid XML paths and unchanged fixture rows",
    async () => {
      const before = await capture();
      const checks = await admin.query(
        await readFile(
          new URL(
            "../database/checks/phase2-programming-language-preflight.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );
      assert.equal(
        checks.find((result) =>
          result.fields.some((field) => field.name === "read_only"),
        ).rows[0].read_only,
        "on",
      );
      const contracts = checks.find((result) =>
        result.fields.some(
          (field) => field.name === "expected_argument_names_present",
        ),
      );
      assert.ok(
        contracts.rows.every(
          (row) => row.present && row.expected_argument_names_present,
        ),
      );
      assert.equal(checks.at(-2).rows[0].n, "1");
      assert.deepEqual(await capture(), before);
    },
  );
  await check(
    "postflight SELECTs validate all language invariants and new RPC ACLs",
    async () => {
      const checks = await admin.query(
        await readFile(
          new URL(
            "../database/checks/phase2-programming-language-postflight.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );
      const invariant = checks.find((result) =>
        result.fields.some((field) => field.name === "violations"),
      );
      assert.ok(invariant.rows.every((row) => row.violations === "0"));
      const acl = checks.find((result) =>
        result.fields.some((field) => field.name === "public_execute"),
      );
      assert.ok(
        acl.rows.every(
          (row) =>
            !row.public_execute &&
            !row.anon_execute &&
            !row.authenticated_execute &&
            row.service_role_execute &&
            !row.prosecdef,
        ),
      );
    },
  );
  if (process.argv.includes('--java-ready')) {
    await check('Java activation preserves data, RPC OIDs, ACLs and Csharp/JavaScript snapshots',async()=>{
      const previous=await capture();
      const metadata=(await admin.query("SELECT oid,proacl::text,prosecdef,proconfig FROM pg_proc WHERE oid IN ('private.phase2_language_row_guard()'::regprocedure,'private.phase2_rpc_entry(text,uuid,uuid,integer)'::regprocedure,'public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text)'::regprocedure) ORDER BY oid")).rows;
      await admin.query(await sql('20261214045309_enable_java_learning.sql'));
      assert.deepEqual(await capture(),previous);
      const next=(await admin.query('SELECT oid,proacl::text,prosecdef,proconfig FROM pg_proc WHERE oid=ANY($1::oid[]) ORDER BY oid',[metadata.map(row=>row.oid)])).rows;
      assert.deepEqual(next,metadata);
    });
    await check('Java course/lesson/question/quiz publication becomes available with language boundaries retained',async()=>{
      await service.query("UPDATE courses SET status='published' WHERE id=$1",[javaCourse]);
      await service.query("UPDATE chapters SET status='published' WHERE id=$1",[javaChapter]);
      await service.query("UPDATE lessons SET status='published' WHERE id=$1",[javaLesson]);
      await service.query("INSERT INTO questions(id,course_id,chapter_id,lesson_id,content,status) VALUES($1,$2,$3,$4,'Java JVM fixture','approved')",[uuid(650),javaCourse,javaChapter,javaLesson]);
      await service.query("INSERT INTO quizzes(id,course_id,chapter_id,title,is_active) VALUES($1,$2,$3,'Java quiz',true)",[uuid(651),javaCourse,javaChapter]);
      await service.query('INSERT INTO quiz_questions(quiz_id,question_id) VALUES($1,$2)',[uuid(651),uuid(650)]);
      await rejected(service,'INSERT INTO quiz_questions(quiz_id,question_id) VALUES($1,$2)',[uuid(651),uuid(301)],'23514');
      await rejected(service,"UPDATE code_exercises SET language='csharp' WHERE id=$1",[javaDraft.id],'23514');
      const page=(await service.query("SELECT content_catalog_page_languages('courses',$1,'{\"programming_language\":\"java\"}') result",[learner])).rows[0].result;
      assert.equal(page.items.length,1);assert.equal(page.items[0].id,javaCourse);
    });
    await check('real Java Runner grades public/hidden cases; publish, Save, Run, Hint, Submit complete the same revision',async()=>{
      const source='import java.util.Scanner; public class Main { public static void main(String[] args) { var s=new Scanner(System.in); System.out.println(s.nextLong()+s.nextLong()); } }';
      javaDraft=await save(service,{...payload(javaLesson),solution_code:source},javaDraft.id,javaDraft.edit_version);
      const {JavaRunnerService}=await import('../backend/dist/modules/code-exercises/java-runner.service.js');
      const runner=new JavaRunnerService();
      for(const test of payload().test_cases) {
        const run=await runner.run(source,test.input);
        assert.equal(run.status,'success');assert.equal(run.stdout.trim(),test.expected_output);
      }
      await service.query('SELECT publish_code_exercise_draft($1,$2,$3,$4)',[actor,javaDraft.id,javaDraft.revision_id,javaDraft.edit_version]);
      const page=(await service.query("SELECT * FROM list_learner_code_exercises_languages($1,p_language=>'java',p_limit=>1)",[learner])).rows;
      assert.equal(page.length,1);assert.equal(page[0].language,'java');
      await service.query('SELECT save_learner_code_progress($1,$2,$3,0)',[learner,javaDraft.id,source]);
      await service.query('SELECT record_code_exercise_run_for_revision($1,$2,$3)',[learner,javaDraft.id,javaDraft.revision_id]);
      await service.query('SELECT open_code_exercise_hint($1,$2,1)',[learner,javaDraft.id]);
      await service.query('SELECT submit_code_exercise($1,$2,$3,$4,2,2,$5::jsonb)',[learner,javaDraft.id,javaDraft.revision_id,source,'[]']);
      const p=(await service.query('SELECT completed_revision_id,run_count,highest_hint_level FROM code_exercise_progress WHERE learner_id=$1 AND exercise_id=$2',[learner,javaDraft.id])).rows[0];
      assert.equal(p.completed_revision_id,javaDraft.revision_id);assert.equal(p.highest_hint_level,1);assert.equal(p.run_count,1);
      await rejected(service,"UPDATE code_exercises SET language='javascript' WHERE id=$1",[javaDraft.id],'23514');
      await rejected(service,"UPDATE code_exercise_revisions SET programming_language='csharp',edit_version=edit_version+1 WHERE id=$1",[javaDraft.revision_id],'23514');
      await service.query('INSERT INTO learner_lesson_progress(learner_id,lesson_id,completed_at) VALUES($1,$2,now())',[learner,javaLesson]);
      assert.equal((await service.query('SELECT count(*)::int n FROM code_exercise_submissions WHERE exercise_id=$1',[javascript.id])).rows[0].n,1);
    });
    await check('Java starter course imports only drafts and refuses duplicate imports; all code examples run',async()=>{
      const {sql:seed}=await import('../database/seeds/prepare-java-fundamentals.mjs');
      await admin.query(seed);
      const seeded=(await service.query("SELECT id FROM courses WHERE slug='lap-trinh-java-co-ban'")).rows[0].id;
      const lessons=(await service.query('SELECT l.* FROM lessons l JOIN chapters ch ON ch.id=l.chapter_id WHERE ch.course_id=$1',[seeded])).rows;
      assert.equal(lessons.length,12);assert.ok(lessons.every(l=>l.status==='draft'));
      const {JavaRunnerService}=await import('../backend/dist/modules/code-exercises/java-runner.service.js');
      const runner=new JavaRunnerService();
      for(const lesson of lessons) assert.equal((await runner.run(lesson.code_example)).status,'success',lesson.title);
      const exercises=(await service.query('SELECT r.id,r.solution_code FROM code_exercise_revisions r JOIN code_exercises e ON e.id=r.exercise_id JOIN lessons l ON l.id=e.lesson_id JOIN chapters ch ON ch.id=l.chapter_id WHERE ch.course_id=$1',[seeded])).rows;
      assert.equal(exercises.length,4);
      for(const exercise of exercises) for(const test of (await service.query('SELECT input_text,expected_output FROM code_test_cases WHERE revision_id=$1',[exercise.id])).rows){
        const result=await runner.run(exercise.solution_code,test.input_text);assert.equal(result.status,'success');assert.equal(result.stdout.trim(),test.expected_output);
      }
      await rejected(admin,seed,[],'P0001');await admin.query('ROLLBACK');
    });
  }
  await check("Python migration preserves existing rows and RPC identities", async () => {
    const before = await capture();
    const signatures = [
      "private.phase2_language_row_guard()",
      "private.phase2_prepare_draft_payload(jsonb,uuid,integer)",
      "public.save_code_exercise_draft(uuid,jsonb,uuid,integer)",
      "public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text)",
      "public.content_catalog_page_languages(text,uuid,jsonb,integer,integer)",
    ];
    const identities = await admin.query(
      "SELECT p.oid::text oid, p.proacl::text acl FROM pg_proc p WHERE p.oid=ANY($1::regprocedure[]) ORDER BY p.oid",
      [signatures],
    );
    await admin.query(await sql("20261214100000_python_practice.sql"));
    assert.deepEqual(await capture(), before);
    const after = await admin.query(
      "SELECT p.oid::text oid, p.proacl::text acl FROM pg_proc p WHERE p.oid=ANY($1::regprocedure[]) ORDER BY p.oid",
      [signatures],
    );
    assert.deepEqual(after.rows, identities.rows);
  });
  await check("Python course drafts publish and appear in learner and catalog filters", async () => {
    const pythonCourse = uuid(980), pythonChapter = uuid(981), pythonLesson = uuid(982);
    await service.query(
      "INSERT INTO courses(id,title,slug,programming_language) VALUES($1,'Python fixture','python-fixture','python')",
      [pythonCourse],
    );
    await service.query(
      "INSERT INTO chapters(id,course_id,title) VALUES($1,$2,'Python chapter')",
      [pythonChapter, pythonCourse],
    );
    await service.query(
      "INSERT INTO lessons(id,chapter_id,title) VALUES($1,$2,'Python lesson')",
      [pythonLesson, pythonChapter],
    );
    await rejected(service,
      "SELECT public.save_code_exercise_draft($1,$2::jsonb,NULL,0)",
      [actor, JSON.stringify({ ...payload(pythonLesson), language: "csharp" })],
      "23514",
    );
    const draft = await save(service, {
      ...payload(pythonLesson),
      solution_code: "print(3)",
    });
    assert.equal((await service.query("SELECT programming_language FROM code_exercise_revisions WHERE id=$1", [draft.revision_id])).rows[0].programming_language, "python");
    await service.query("UPDATE courses SET status='published' WHERE id=$1", [pythonCourse]);
    await service.query("UPDATE chapters SET status='published' WHERE id=$1", [pythonChapter]);
    await service.query("UPDATE lessons SET status='published' WHERE id=$1", [pythonLesson]);
    await service.query(
      "SELECT public.publish_code_exercise_draft($1,$2,$3,$4)",
      [actor, draft.id, draft.revision_id, draft.edit_version],
    );
    const learnerRows = await service.query(
      "SELECT id,language,course_programming_language FROM public.list_learner_code_exercises_languages($1,p_language => 'python')",
      [learner],
    );
    assert.ok(learnerRows.rows.some((row) => row.id === draft.id && row.language === "python" && row.course_programming_language === "python"));
    const catalog = await service.query(
      "SELECT public.content_catalog_page_languages('courses',$1,$2::jsonb,1,10) result",
      [actor, JSON.stringify({ programming_language: "python" })],
    );
    assert.ok(catalog.rows[0].result.items.some((item) => item.id === pythonCourse));
    if (!process.argv.includes('--java-ready')) {
      await rejected(service,
        "SELECT public.publish_code_exercise_draft($1,$2,$3,$4)",
        [actor, javaDraft.id, javaDraft.revision_id, javaDraft.edit_version],
        "22023",
      );
    }
  });
  if (!process.argv.includes('--java-ready')) {
    await check("Java activation after Python preserves both language lists and existing rows", async () => {
      const before = await capture();
      await admin.query(await sql("20261214045309_enable_java_learning.sql"));
      assert.deepEqual(await capture(), before);
      const pythonRows = await service.query(
        "SELECT id FROM public.list_learner_code_exercises_languages($1,p_language => 'python')",
        [learner],
      );
      assert.ok(pythonRows.rows.length > 0);
      await service.query("UPDATE courses SET status='published' WHERE id=$1", [javaCourse]);
      await service.query("UPDATE chapters SET status='published' WHERE id=$1", [javaChapter]);
      await service.query("UPDATE lessons SET status='published' WHERE id=$1", [javaLesson]);
    });
  }
  const report = {
    java_ready: process.argv.includes('--java-ready'),
    engine: (await admin.query("SELECT version() AS version")).rows[0].version,
    isolated: true,
    production_connections: 0,
    two_state_order: twoStateFirst ? "before" : "after",
    known_risks: [
      "Raw multi-statement DML with inverted row order can still deadlock (40P01); try-advisory locks are not a universal deadlock guarantee.",
    ],
    baseline_counts: Object.fromEntries(
      Object.entries(baseline).map(([table, rows]) => [table, rows.length]),
    ),
    passed: results.length,
    checks: results,
  };
  console.log(JSON.stringify(report, null, 2));
  await mkdir(new URL("../.gstack/", import.meta.url), { recursive: true });
  await writeFile(
    new URL(process.argv.includes('--java-ready') ? "../.gstack/java-postgres-results.json" : "../.gstack/phase2-postgres-results.json", import.meta.url),
    JSON.stringify(report, null, 2),
  );
  await writeFile(
    new URL(
      `../.gstack/phase2-postgres-${twoStateFirst ? "before" : "after"}-results.json`,
      import.meta.url,
    ),
    JSON.stringify(report, null, 2),
  );
} finally {
  for (const c of clients) await c.end().catch(() => {});
  if (started) {
    if (useDocker)
      await exec("docker.exe", ["rm", "-f", containerName], {
        windowsHide: true,
        timeout: 15000,
      });
    else
      await run("pg_ctl.exe", [
        "-D",
        directory,
        "-m",
        "immediate",
        "-w",
        "stop",
      ]);
  }
}
