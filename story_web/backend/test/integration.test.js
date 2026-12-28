const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const AdmZip = require("adm-zip");

const enabled = process.env.RUN_DB_TESTS === "true";
const safeTestDatabase = String(process.env.DB_NAME || "").endsWith("_test");

test("database integration: product workflows and authorization", { skip: !enabled }, async () => {
  assert.ok(safeTestDatabase, "DB_NAME must end with _test before integration tests can reset it");
  process.env.JWT_SECRET = process.env.JWT_SECRET || "integration-test-secret";
  process.env.OLLAMA_URL = "http://127.0.0.1:1";

  const sequelize = require("../src/config/database");
  const { User, Story, Comment, AiIndexJob, StoryImportJob, AiChatMessage } = require("../src/models");
  const { claimNextJob, processImportJob, rollbackImportJob } = require("../src/services/imports/importWorker");
  const app = require("../src/app");
  await sequelize.sync({ force: true });
  const server = app.listen(0);
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  const api = async (path, options = {}) => {
    const response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const data = await response.json();
    return { response, data };
  };
  const auth = (token) => ({ Authorization: `Bearer ${token}` });
  const password = "Test1234";
  const epubPath = path.join(os.tmpdir(), `integration-${Date.now()}.epub`);
  const epub = new AdmZip();
  epub.addFile("META-INF/container.xml", Buffer.from("<container><rootfiles><rootfile full-path=\"OEBPS/content.opf\"/></rootfiles></container>"));
  epub.addFile("OEBPS/content.opf", Buffer.from(`<package><metadata><title>Imported Story</title><creator>EPUB Author</creator></metadata><manifest>
    <item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="c2.xhtml" media-type="application/xhtml+xml"/>
    </manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>`));
  epub.addFile("OEBPS/c1.xhtml", Buffer.from("<html><body><h1>Chương 1</h1><p>Một</p></body></html>"));
  epub.addFile("OEBPS/c2.xhtml", Buffer.from("<html><body><h1>Chương 2</h1><p>Hai</p></body></html>"));
  epub.writeZip(epubPath);

  try {
    for (const email of ["admin@test.local", "author.a@test.local", "author.b@test.local", "user@test.local"]) {
      const result = await api("/auth/register", { method: "POST", body: { username: email, email, password } });
      assert.equal(result.response.status, 201);
    }
    await User.update({ role: "admin" }, { where: { email: "admin@test.local" } });
    await User.update({ role: "author" }, { where: { email: ["author.a@test.local", "author.b@test.local"] } });

    const login = async (email, loginPassword = password) => (await api("/auth/login", { method: "POST", body: { email, password: loginPassword } })).data;
    const admin = await login("admin@test.local");
    const authorA = await login("author.a@test.local");
    const authorB = await login("author.b@test.local");
    const user = await login("user@test.local");
    assert.equal(authorA.user.password, undefined);

    const created = await api("/stories", {
      method: "POST",
      headers: auth(authorA.token),
      body: { storyname: "Integration Story", author: "A", content: "Content", types: ["Test"], status: "Đang cập nhật" },
    });
    assert.equal(created.response.status, 201);
    const storyId = created.data.id;
    assert.equal(await AiIndexJob.count({ where: { entity_type: "story", entity_id: storyId, status: "pending" } }), 1);

    const categories = await api("/categories");
    assert.equal(categories.response.status, 200);
    assert.deepEqual(categories.data.items.find((item) => item.slug === "test"), {
      name: "Test",
      slug: "test",
      storyCount: 1,
    });
    const categoryStories = await api("/stories?category=test");
    assert.equal(categoryStories.data.pagination.total, 1);

    const deniedCover = new FormData();
    deniedCover.append("cover", new Blob(["not-reached"], { type: "image/png" }), "cover.png");
    const deniedCoverResponse = await fetch(`${baseUrl}/stories/${storyId}/cover`, {
      method: "POST",
      headers: auth(authorB.token),
      body: deniedCover,
    });
    assert.equal(deniedCoverResponse.status, 403);

    const invalidCover = new FormData();
    invalidCover.append("cover", new Blob(["plain text"], { type: "text/plain" }), "cover.txt");
    const invalidCoverResponse = await fetch(`${baseUrl}/stories/${storyId}/cover`, {
      method: "POST",
      headers: auth(authorA.token),
      body: invalidCover,
    });
    assert.equal(invalidCoverResponse.status, 400);

    const validCover = new FormData();
    validCover.append("cover", new Blob(["test image"], { type: "image/png" }), "cover.png");
    const validCoverResponse = await fetch(`${baseUrl}/stories/${storyId}/cover`, {
      method: "POST",
      headers: auth(authorA.token),
      body: validCover,
    });
    assert.equal(validCoverResponse.status, 200);
    const validCoverData = await validCoverResponse.json();
    assert.match(validCoverData.story.image, /^\/uploads\/story-covers\/.+\.png$/);
    const staticCoverResponse = await fetch(`http://127.0.0.1:${server.address().port}${validCoverData.story.image}`);
    assert.equal(staticCoverResponse.status, 200);
    fs.unlinkSync(path.join(__dirname, "..", "src", validCoverData.story.image.replace(/^\//, "")));

    const guestAi = await api("/ai/sessions", { method: "POST", body: {} });
    assert.equal(guestAi.response.status, 401);
    const userSession = await api("/ai/sessions", { method: "POST", headers: auth(user.token), body: {} });
    assert.equal(userSession.response.status, 201);
    const requestId = "integration-ai-request";
    const aiStreamResponse = await fetch(`${baseUrl}/ai/sessions/${userSession.data.id}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...auth(user.token) },
      body: JSON.stringify({ content: "Gợi ý truyện", requestId }),
    });
    assert.equal(aiStreamResponse.status, 200);
    assert.match(await aiStreamResponse.text(), /OLLAMA_UNAVAILABLE/);
    const aiRetryResponse = await fetch(`${baseUrl}/ai/sessions/${userSession.data.id}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...auth(user.token) },
      body: JSON.stringify({ content: "Gợi ý truyện", requestId }),
    });
    assert.equal(aiRetryResponse.status, 200);
    await aiRetryResponse.text();
    assert.equal(await AiChatMessage.count({
      where: { session_id: userSession.data.id, request_id: requestId, role: "user" },
    }), 1);
    const otherSession = await api(`/ai/sessions/${userSession.data.id}/messages`, { headers: auth(authorA.token) });
    assert.equal(otherSession.response.status, 404);
    const deniedRebuild = await api("/ai/admin/index/rebuild", { method: "POST", headers: auth(user.token) });
    assert.equal(deniedRebuild.response.status, 403);
    const rebuild = await api("/ai/admin/index/rebuild", { method: "POST", headers: auth(admin.token) });
    assert.equal(rebuild.response.status, 202);

    const deniedStatus = await api(`/stories/${storyId}/status`, { method: "PUT", headers: auth(authorB.token), body: { status: "Hoàn thành" } });
    assert.equal(deniedStatus.response.status, 403);
    const status = await api(`/stories/${storyId}/status`, { method: "PUT", headers: auth(authorA.token), body: { status: "Hoàn thành" } });
    assert.equal(status.data.status, "Hoàn thành");

    const listing = await api("/stories?page=1&limit=1&status=Ho%C3%A0n%20th%C3%A0nh&sort=hot");
    assert.equal(listing.data.items.length, 1);
    assert.equal(listing.data.pagination.total, 1);
    assert.equal(listing.data.items[0].latestChapterNum, null);

    const chapterOne = await api("/chapters", {
      method: "POST",
      headers: auth(authorA.token),
      body: { story_id: storyId, chaptername: "Chapter one", content: "First" },
    });
    const chapterTwo = await api("/chapters", {
      method: "POST",
      headers: auth(authorA.token),
      body: { story_id: storyId, chaptername: "Chapter two", content: "Second" },
    });
    assert.equal(chapterOne.response.status, 201);
    assert.equal(chapterTwo.data.chapternum, 2);
    await api(`/chapters/story/${storyId}/chapter/2`, { method: "DELETE", headers: auth(authorA.token) });
    const restored = await api("/chapters", {
      method: "POST",
      headers: auth(authorA.token),
      body: { story_id: storyId, chaptername: "Restored chapter two", content: "Restored" },
    });
    assert.equal(restored.response.status, 201);
    assert.equal(restored.data.id, chapterTwo.data.id);
    assert.equal(restored.data.chapternum, 2);

    await api("/history", {
      method: "POST",
      headers: auth(user.token),
      body: { chapterId: restored.data.id },
    });
    const storyHistory = await api(`/history/story/${storyId}`, { headers: auth(user.token) });
    assert.equal(storyHistory.data.item.chapternum, 2);

    const relatedStory = await api("/stories", {
      method: "POST",
      headers: auth(authorA.token),
      body: { storyname: "Related Story", author: "A", content: "Content", types: ["Test"], status: "Đang cập nhật" },
    });
    const unrelatedStory = await api("/stories", {
      method: "POST",
      headers: auth(authorB.token),
      body: { storyname: "Unrelated Story", author: "B", content: "Content", types: ["Test"], status: "Đang cập nhật" },
    });
    const related = await api(`/stories/${storyId}/related?limit=6`);
    assert.equal(related.data.uploader.id, authorA.user.id);
    assert.equal(related.data.items.some((item) => item.id === relatedStory.data.id), true);
    assert.equal(related.data.items.some((item) => item.id === unrelatedStory.data.id), false);

    await api(`/stories/${storyId}/read`, { method: "POST" });
    await api(`/stories/${storyId}/read`, { method: "POST" });
    const rankings = await api("/stories/rankings?limit=10");
    assert.equal(rankings.response.status, 200);
    assert.equal(rankings.data.weeklyReads.find((item) => item.id === storyId).metricValue, 2);
    assert.equal(rankings.data.newlyPublished.some((item) => item.id === storyId), true);

    const importJob = await StoryImportJob.create({
      user_id: authorA.user.id,
      mode: "append",
      status: "preview",
      original_name: "test.epub",
      file_path: "test.epub",
      preview: { chapterCount: 1 },
      total_chapters: 1,
    });
    const deniedImport = await api(`/imports/${importJob.id}/start`, {
      method: "POST",
      headers: auth(authorB.token),
      body: { mode: "append", storyId, status: "Hoàn thành" },
    });
    assert.equal(deniedImport.response.status, 404);

    const createImport = await StoryImportJob.create({
      user_id: authorA.user.id,
      mode: "create",
      status: "pending",
      original_name: "integration.epub",
      file_path: epubPath,
      preview: { chapterCount: 2 },
      total_chapters: 2,
      options: { ownerId: authorA.user.id, types: ["Test"], status: "Hoàn thành" },
    });
    await processImportJob(createImport);
    await createImport.reload();
    assert.equal(createImport.status, "completed");
    assert.equal(createImport.processed_chapters, 2);
    const importedStoryId = createImport.story_id;
    const importedChapterList = await api(`/chapters/story/${importedStoryId}`);
    assert.equal(importedChapterList.data.length, 2);
    assert.equal(importedChapterList.data[0].content, undefined);

    const appendImport = await StoryImportJob.create({
      user_id: authorA.user.id,
      story_id: importedStoryId,
      mode: "append",
      status: "pending",
      original_name: "integration.epub",
      file_path: epubPath,
      preview: { chapterCount: 2 },
      total_chapters: 2,
      options: { ownerId: authorA.user.id, status: "Hoàn thành" },
    });
    await processImportJob(appendImport);
    await appendImport.reload();
    assert.equal(appendImport.processed_chapters, 0);
    assert.equal(appendImport.skipped_chapters, 2);

    const leaseJob = await StoryImportJob.create({
      user_id: authorA.user.id,
      mode: "append",
      status: "pending",
      original_name: "lease.epub",
      file_path: epubPath,
      preview: { chapterCount: 2 },
      total_chapters: 2,
    });
    const claims = await Promise.all([claimNextJob("integration-worker-a"), claimNextJob("integration-worker-b")]);
    assert.equal(claims.filter(Boolean).length, 1);
    assert.equal(claims.find(Boolean).id, leaseJob.id);
    await leaseJob.update({ status: "cancelled", worker_id: null });

    await rollbackImportJob(createImport);
    assert.ok((await Story.findByPk(importedStoryId)).deleted_at instanceof Date);

    const underHundred = await api("/stories?chapterRange=under-100");
    assert.equal(underHundred.data.items.some((item) => item.id === storyId), true);

    await api(`/stories/${storyId}/view`, { method: "POST" });
    await api(`/stories/${storyId}/view`, { method: "POST" });
    assert.equal((await Story.findByPk(storyId)).num_views, 2);

    const guestComment = await api(`/stories/${storyId}/comments`, { method: "POST", body: { content: "Guest" } });
    assert.equal(guestComment.response.status, 401);
    const rejectedHtml = await api(`/stories/${storyId}/comments`, { method: "POST", headers: auth(user.token), body: { content: "<b>HTML</b>" } });
    assert.equal(rejectedHtml.response.status, 400);
    const comment = await api(`/stories/${storyId}/comments`, { method: "POST", headers: auth(user.token), body: { content: "Plain text only" } });
    assert.equal(comment.response.status, 201);
    assert.equal(comment.data.user.password, undefined);
    const deniedDelete = await api(`/comments/${comment.data.id}`, { method: "DELETE", headers: auth(authorB.token) });
    assert.equal(deniedDelete.response.status, 403);
    const managed = await api("/comments/manage", { headers: auth(admin.token) });
    assert.equal(managed.data.items.length, 1);
    await api(`/comments/${comment.data.id}`, { method: "DELETE", headers: auth(admin.token) });
    assert.equal((await Comment.findByPk(comment.data.id)).deleted_at instanceof Date, true);

    const target = await User.findOne({ where: { email: "user@test.local" } });
    const reset = await api(`/users/${target.id}/reset-password`, { method: "POST", headers: auth(admin.token) });
    assert.equal(reset.response.status, 200);
    assert.equal(typeof reset.data.temporaryPassword, "string");
    assert.equal(reset.data.password, undefined);
    const temporaryLogin = await login("user@test.local", reset.data.temporaryPassword);
    assert.equal(temporaryLogin.user.mustChangePassword, true);
    const blocked = await api(`/stories/${storyId}/favorite`, { method: "POST", headers: auth(temporaryLogin.token) });
    assert.equal(blocked.data.code, "PASSWORD_CHANGE_REQUIRED");
    const changed = await api("/users/me/password", {
      method: "PUT",
      headers: auth(temporaryLogin.token),
      body: { currentPassword: reset.data.temporaryPassword, newPassword: "Changed123!" },
    });
    assert.equal(changed.data.user.mustChangePassword, false);

    await assert.rejects(sequelize.transaction(async (transaction) => {
      await Story.create({ uploader_id: authorA.user.id, storyname: "Rollback", author: "A", content: "C" }, { transaction });
      throw new Error("force rollback");
    }));
    assert.equal(await Story.count({ where: { storyname: "Rollback" } }), 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (fs.existsSync(epubPath)) fs.unlinkSync(epubPath);
    await sequelize.close();
  }
});
