const sequelize = require("../src/config/database");
const { processNextJob } = require("../src/services/ai/indexer");
const ollama = require("../src/services/ai/ollamaClient");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  await sequelize.authenticate();
  await ollama.assertRequiredModels();
  console.log("AI index worker started.");
  while (true) {
    try {
      const result = await processNextJob();
      if (!result) await sleep(3000);
      else console.log(`Completed AI job ${result.job.id}`);
    } catch (error) {
      console.error("AI job failed:", error.message);
      await sleep(3000);
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
