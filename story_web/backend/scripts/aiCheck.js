const sequelize = require("../src/config/database");
const { AiIndexJob } = require("../src/models");
const qdrant = require("../src/services/ai/qdrantClient");
const ollama = require("../src/services/ai/ollamaClient");

async function main() {
  await sequelize.authenticate();
  const [pending, failed, qdrantResult, ollamaResult] = await Promise.all([
    AiIndexJob.count({ where: { status: "pending" } }),
    AiIndexJob.count({ where: { status: "failed" } }),
    qdrant.getCollectionInfo().then((value) => ({ value })).catch((error) => ({ error: error.message })),
    ollama.getStatus().then((value) => ({ value })).catch((error) => ({ error: error.message })),
  ]);
  const info = qdrantResult.value;
  const ollamaStatus = ollamaResult.value || {
    connected: false,
    chatModel: process.env.OLLAMA_CHAT_MODEL || "qwen3:8b",
    embeddingModel: process.env.OLLAMA_EMBEDDING_MODEL || "qwen3-embedding:0.6b",
    chatModelInstalled: false,
    embeddingModelInstalled: false,
  };
  console.log({
    ollamaConnected: ollamaStatus.connected,
    chatModel: ollamaStatus.chatModel,
    chatModelInstalled: ollamaStatus.chatModelInstalled,
    embeddingModel: ollamaStatus.embeddingModel,
    embeddingModelInstalled: ollamaStatus.embeddingModelInstalled,
    ollamaError: ollamaResult.error || null,
    qdrantCollection: qdrant.collection(),
    qdrantError: qdrantResult.error || null,
    points: info?.points_count || 0,
    pendingJobs: pending,
    failedJobs: failed,
  });
  if (ollamaResult.error || qdrantResult.error || !ollamaStatus.chatModelInstalled || !ollamaStatus.embeddingModelInstalled || failed) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => sequelize.close());
