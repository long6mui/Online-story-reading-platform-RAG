const sequelize = require("../src/config/database");
const qdrant = require("../src/services/ai/qdrantClient");
const { queueFullRebuild } = require("../src/services/ai/indexQueue");
const { processPendingJobs } = require("../src/services/ai/indexer");
const ollama = require("../src/services/ai/ollamaClient");

async function main() {
  await sequelize.authenticate();
  await ollama.assertRequiredModels();
  await qdrant.setupCollection();
  if (process.argv.includes("--rebuild")) {
    const queued = await queueFullRebuild();
    console.log("Queued:", queued);
  }
  const result = await processPendingJobs({ continueOnError: true });
  console.log("Index result:", result);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => sequelize.close());
