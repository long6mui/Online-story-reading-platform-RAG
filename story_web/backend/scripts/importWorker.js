const os = require("os");
const crypto = require("crypto");
const sequelize = require("../src/config/database");
const { claimNextJob, processClaimedJob } = require("../src/services/imports/importWorker");

let stopping = false;
process.on("SIGINT", () => { stopping = true; });
process.on("SIGTERM", () => { stopping = true; });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  await sequelize.authenticate();
  const workerId = `${os.hostname()}-${process.pid}-${crypto.randomUUID()}`;
  console.log(`Book import worker started: ${workerId}`);
  while (!stopping) {
    const job = await claimNextJob(workerId);
    if (!job) {
      await sleep(2000);
      continue;
    }
    console.log(`Processing import job ${job.id}: ${job.original_name}`);
    await processClaimedJob(job).catch((error) => console.error(`Import job ${job.id} failed:`, error.message));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => sequelize.close());
