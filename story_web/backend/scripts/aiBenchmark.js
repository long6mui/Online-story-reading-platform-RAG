const sequelize = require("../src/config/database");
const { Story } = require("../src/models");
const { searchStoryKnowledge } = require("../src/services/ai/knowledge");
const ollama = require("../src/services/ai/ollamaClient");

async function main() {
  await sequelize.authenticate();
  await ollama.assertRequiredModels();
  const story = await Story.findOne({ where: { deleted_at: null }, order: [["id", "ASC"]] });
  if (!story) throw new Error("No active story is available for benchmark");

  const query = `Giới thiệu ngắn truyện ${story.storyname}`;
  const retrievalStarted = Date.now();
  const sources = await searchStoryKnowledge({ query, storyId: story.id, limit: 5 });
  const retrievalMs = Date.now() - retrievalStarted;
  let firstTokenAt = null;
  const generationStarted = Date.now();
  const response = await ollama.chatStream([
    { role: "system", content: "Trả lời ngắn gọn bằng tiếng Việt dựa trên dữ liệu, không bịa." },
    { role: "system", content: sources.map((item) => String(item.text || "").slice(0, 1000)).join("\n") },
    { role: "user", content: query },
  ], {
    onDelta: () => {
      if (!firstTokenAt) firstTokenAt = Date.now();
    },
  });

  console.log({
    story: story.storyname,
    sources: sources.length,
    retrievalMs,
    firstTokenMs: firstTokenAt ? firstTokenAt - generationStarted : null,
    generationMs: Date.now() - generationStarted,
    promptTokens: response.prompt_eval_count || 0,
    completionTokens: response.eval_count || 0,
  });
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => sequelize.close());
