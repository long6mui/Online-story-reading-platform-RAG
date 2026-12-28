const test = require("node:test");
const assert = require("node:assert/strict");
const safeUser = require("../src/utils/userResponse");
const { canManageStory } = require("../src/utils/authorization");
const { validateRegistration, validateStory, validateRole, validateStatus, validateComment, validatePassword } = require("../src/utils/validation");
const { requireRole } = require("../src/middlewares/authMiddleware");
const { repairValue, suspiciousScore } = require("../scripts/repairUtf8");
const app = require("../src/app");

test("safeUser never exposes password", () => {
  const result = safeUser({ id: 1, username: "A", email: "a@b.com", role: "user", password: "hash" });
  assert.equal(result.password, undefined);
});

test("story ownership policy supports admin and owner only", () => {
  const story = { uploader_id: 2 };
  assert.equal(canManageStory({ id: 99, role: "admin" }, story), true);
  assert.equal(canManageStory({ id: 2, role: "author" }, story), true);
  assert.equal(canManageStory({ id: 3, role: "author" }, story), false);
});

test("core validation rejects invalid input", () => {
  assert.ok(validateRegistration({ username: "", email: "bad", password: "1" }));
  assert.ok(validateStory({ storyname: "", author: "", content: "", types: [] }));
  assert.equal(validateRole("owner"), false);
  assert.equal(validateRole("author"), true);
  assert.equal(validateStatus("Hoàn thành"), true);
  assert.ok(validateStatus("Draft") === false);
  assert.ok(validateComment("<script>alert(1)</script>"));
  assert.ok(validatePassword("short"));
});

test("UTF-8 repair fixes mojibake and leaves valid Vietnamese unchanged", () => {
  assert.equal(repairValue("TiĂªn Hiá»‡p"), "Tiên Hiệp");
  assert.equal(repairValue("Kiếm Lai"), "Kiếm Lai");
  assert.ok(suspiciousScore(repairValue("TiĂªn Hiá»‡p")) < suspiciousScore("TiĂªn Hiá»‡p"));
});

test("role middleware returns 403 for an unauthorized role", () => {
  let receivedError;
  requireRole("admin")({ user: { role: "user" } }, {}, (error) => { receivedError = error; });
  assert.equal(receivedError.statusCode, 403);
});

test("guest write requests are rejected with 401", async () => {
  const server = app.listen(0);
  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/api/stories`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
