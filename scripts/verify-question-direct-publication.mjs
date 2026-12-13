import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href
    : "playwright"
);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH,
});
const base = process.env.AUTHORING_UI_URL || "http://localhost:3000";
try {
  for (const mode of ["saved", "new", "retry"]) {
    const context = await browser.newContext();
    await context.addCookies([
      { name: "auth_token", value: "fixture-only", url: base },
      { name: "auth_role", value: "content_manager", url: base },
    ]);
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const writes = [];
    let version = 1;
    let submitAttempts = 0;
    const question = {
      id: "saved-question",
      version,
      course_id: "course",
      chapter_id: "chapter",
      lesson_id: "lesson",
      content: "Biến lưu gì?",
      explanation: "Biến lưu giá trị.",
      question_type: "single_choice",
      difficulty: "easy",
      status: "draft",
      options: [
        { id: "a", option_text: "Giá trị", is_correct: true, order_index: 0 },
        {
          id: "b",
          option_text: "Biên dịch",
          is_correct: false,
          order_index: 1,
        },
      ],
    };
    const alerts = [];
    page.on("dialog", async (dialog) => {
      alerts.push(dialog.message());
      await dialog.accept();
    });
    await page.route("**/api/v1/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const reply = (data, status = 200) =>
        route.fulfill({
          status,
          contentType: "application/json",
          headers: { "access-control-allow-origin": "*" },
          body: JSON.stringify(
            status >= 400
              ? { error: { message: data, code: "TEST_UNAVAILABLE" } }
              : { data },
          ),
        });
      if (request.method() === "OPTIONS")
        return route.fulfill({
          status: 204,
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-headers": "*",
            "access-control-allow-methods": "*",
          },
        });
      if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) {
        writes.push({
          path,
          method: request.method(),
          body: request.postDataJSON(),
        });
        assert.ok(
          !path.endsWith("/submit-review"),
          "Publication must not require separate submission",
        );
        if (path.endsWith("/status")) {
          assert.equal(request.postDataJSON().expected_version, version);
          assert.equal(request.postDataJSON().status, "approved");
          assert.equal(request.method(), "PATCH");
          submitAttempts++;
          if (mode === "retry" && submitAttempts === 1)
            return reply("Công bố tạm thời thất bại", 503);
          return reply({
            id: question.id,
            version: ++version,
            status: "approved",
            review_pending: false,
          });
        }
        version++;
        return reply({ ...question, version });
      }
      if (path.endsWith("/history")) return reply([]);
      if (path.endsWith("/review-count")) return reply({ count: 0 });
      if (path.endsWith("/courses"))
        return reply([{ id: "course", title: "Khóa C#" }]);
      if (path.endsWith("/chapters"))
        return reply([{ id: "chapter", title: "Chương 1" }]);
      if (path.endsWith("/lessons"))
        return reply([{ id: "lesson", title: "Bài 1" }]);
      if (path.endsWith("/questions/saved-question"))
        return reply({ ...question, version });
      return reply([]);
    });
    await page.goto(
      `${base}/content-manager/questions/editor${mode === "saved" ? "?id=saved-question" : ""}`,
    );
    const button = page.getByRole("button", { name: "Công bố", exact: true });
    await button.waitFor();
    if (mode !== "saved") {
      const selects = page.locator("select");
      await selects.nth(0).selectOption("course");
      await selects.nth(1).selectOption("chapter");
      await selects.nth(2).selectOption("lesson");
      await page
        .getByPlaceholder("Nhập nội dung câu hỏi...")
        .fill(question.content);
      await page.locator("textarea").nth(1).fill(question.explanation);
      await page.getByPlaceholder("Option A content...").fill("Giá trị");
      await page.getByPlaceholder("Option B content...").fill("Biên dịch");
      await page
        .getByRole("button", { name: "Mark", exact: true })
        .first()
        .click();
    }
    await button.click();
    if (mode === "retry") {
      await page
        .getByRole("button", { name: "Công bố", exact: true })
        .waitFor({ state: "visible" });
      await button.click();
    }
    await page.waitForURL("**/questions/review");
    assert.equal(writes[0].method, mode === "saved" ? "PUT" : "POST");
    assert.ok(writes[1].path.endsWith("/status"));
    if (mode === "retry") {
      assert.equal(
        writes.filter(
          (w) => w.method === "POST" && w.path.endsWith("/questions"),
        ).length,
        1,
      );
      assert.equal(writes.length, 4);
      assert.equal(writes[2].path, "/api/v1/questions/saved-question");
    } else assert.equal(writes.length, 2);
    assert.ok(alerts.some((message) => message.includes("Đã công bố")));
    console.log(
      `PASS ${mode}: save before direct publication, correct version, no separate submission or duplicate creation`,
    );
    await context.close();
  }
} finally {
  await browser.close();
}
