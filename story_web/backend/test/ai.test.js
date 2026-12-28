const test = require("node:test");
const assert = require("node:assert/strict");
const { chunkText, stripHtml, stablePointId } = require("../src/services/ai/text");
const { scoreRecommendation, sourceFromPayload } = require("../src/services/ai/knowledge");
const { embedQuery, queryInstruction, buildChatBody, buildEmbedBody } = require("../src/services/ai/ollamaClient");
const { recommendationPattern, buildEvidence } = require("../src/services/ai/chatAgent");
const ollama = require("../src/services/ai/ollamaClient");
const { warmupChatModel } = require("../src/services/ai/warmup");

test("AI chunking strips HTML, overlaps content and stays deterministic", () => {
  const input = `<p>${Array.from({ length: 900 }, (_, index) => `từ-${index}`).join(" ")}</p>`;
  const chunks = chunkText(input, 100, 20);
  assert.ok(chunks.length > 2);
  assert.equal(chunks.some((chunk) => chunk.includes("<p>")), false);
  assert.equal(stablePointId("chapter", 1, 0), stablePointId("chapter", 1, 0));
  assert.notEqual(stablePointId("chapter", 1, 0), stablePointId("chapter", 1, 1));
  assert.equal(stripHtml("<strong>An toàn</strong>"), "An toàn");
});

test("recommendation score rewards semantic and personal preference signals", () => {
  const generic = scoreRecommendation({ semanticScore: 0.5, rating: 4, numViews: 100 });
  const personalized = scoreRecommendation({
    semanticScore: 0.5,
    rating: 4,
    numViews: 100,
    typeMatches: 2,
    favorite: true,
    userRating: 5,
  });
  assert.ok(personalized > generic);
});

test("AI source links only point to real story routes", () => {
  assert.deepEqual(sourceFromPayload({
    sourceType: "chapter",
    storyId: 2,
    storyName: "S",
    chapterId: 8,
    chapterNum: 3,
    chapterName: "C",
  }), {
    sourceType: "chapter",
    storyId: 2,
    storyName: "S",
    chapterId: 8,
    chapterNum: 3,
    chapterName: "C",
    url: "/story/2/chapter/3",
  });
});

test("Ollama adapter uses retrieval instructions and fails safely when offline", async () => {
  const previous = process.env.OLLAMA_URL;
  process.env.OLLAMA_URL = "http://127.0.0.1:1";
  assert.match(queryInstruction(), /truy xuất/);
  await assert.rejects(embedQuery("test"), (error) => error.code === "OLLAMA_UNAVAILABLE");
  if (previous === undefined) delete process.env.OLLAMA_URL;
  else process.env.OLLAMA_URL = previous;
});

test("retrieval-first agent recognizes recommendations and formats evidence", () => {
  assert.equal(recommendationPattern.test("Gợi ý truyện tiên hiệp đã hoàn thành"), true);
  assert.match(buildEvidence([{
    storyName: "Kiếm Lai",
    author: "Tác giả",
    types: ["Tiên Hiệp"],
    status: "Hoàn thành",
    rating: 5,
    reasonScore: 0.9,
  }], true), /Kiếm Lai/);
});

test("Ollama adapter builds local chat and embedding requests", () => {
  const chatBody = buildChatBody([{ role: "user", content: "test" }], [], true);
  assert.equal(chatBody.model, "qwen3:8b");
  assert.equal(chatBody.think, false);
  assert.equal(chatBody.stream, true);
  assert.equal(chatBody.options.num_ctx, 4096);
  assert.equal(chatBody.options.num_predict, 500);
  const embedBody = buildEmbedBody(["document"], "30m");
  assert.equal(embedBody.model, "qwen3-embedding:0.6b");
  assert.equal(embedBody.dimensions, 1024);
  assert.equal(embedBody.keep_alive, "30m");
});

test("AI warmup shares one in-flight model load", async () => {
  const originalAssert = ollama.assertRequiredModels;
  const originalWarm = ollama.warmChatModel;
  let loads = 0;
  ollama.assertRequiredModels = async () => ({ connected: true });
  ollama.warmChatModel = async () => {
    loads += 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
  };
  try {
    const [first, second] = await Promise.all([
      warmupChatModel({ force: true }),
      warmupChatModel({ force: true }),
    ]);
    assert.equal(loads, 1);
    assert.equal(first.ready, true);
    assert.equal(second.ready, true);
  } finally {
    ollama.assertRequiredModels = originalAssert;
    ollama.warmChatModel = originalWarm;
  }
});
