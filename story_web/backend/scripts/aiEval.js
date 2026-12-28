const sequelize = require("../src/config/database");
const { Story } = require("../src/models");
const { searchStoryKnowledge } = require("../src/services/ai/knowledge");
const ollama = require("../src/services/ai/ollamaClient");
const qdrant = require("../src/services/ai/qdrantClient");

async function main() {
  await sequelize.authenticate();
  await ollama.assertRequiredModels();
  await qdrant.getCollectionInfo();
  const stories = await Story.findAll({
    where: { deleted_at: null },
    attributes: ["id", "storyname", "author"],
    order: [["id", "ASC"]],
    limit: 10,
  });
  if (stories.length < 10) throw new Error("Need at least 10 active stories for AI evaluation");

  const rows = [];
  for (const story of stories) {
    const startedAt = Date.now();
    const results = await searchStoryKnowledge({
      query: `Tìm truyện ${story.storyname} của tác giả ${story.author}`,
      limit: 5,
    });
    rows.push({
      story: story.storyname,
      hit: results.some((result) => Number(result.source.storyId) === story.id),
      latencyMs: Date.now() - startedAt,
    });
  }
  const hits = rows.filter((row) => row.hit).length;
  const averageLatencyMs = Math.round(rows.reduce((sum, row) => sum + row.latencyMs, 0) / rows.length);
  console.table(rows);
  console.log({ recallAt5: `${hits}/${rows.length}`, averageLatencyMs });
  if (hits < 8) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => sequelize.close());
