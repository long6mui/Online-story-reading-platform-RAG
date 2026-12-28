const path = require("path");
const sequelize = require("../src/config/database");
const { User, StoryImportJob } = require("../src/models");
const { inspectBook } = require("../src/services/imports/epubParser");
const { repairFilename } = require("../src/utils/textNormalization");

const argument = (name) => process.argv.find((item) => item.startsWith(`--${name}=`))?.split("=").slice(1).join("=");

async function main() {
  const file = process.argv[2];
  const ownerEmail = argument("owner");
  if (!file || !ownerEmail) throw new Error("Usage: npm run epub:import -- <file.epub|txt|7z> --owner=<email>");
  await sequelize.authenticate();
  const owner = await User.findOne({ where: { email: ownerEmail, deleted_at: null } });
  if (!owner || !["admin", "author"].includes(owner.role)) throw new Error("Owner must be an active admin or author");
  const absolute = path.resolve(file);
  const inspected = await inspectBook(absolute);
  const job = await StoryImportJob.create({
    user_id: owner.id,
    mode: "create",
    status: "pending",
    phase: "waiting",
    source_format: inspected.sourceFormat,
    original_name: repairFilename(path.basename(absolute)),
    file_path: absolute,
    preview: inspected.preview,
    total_chapters: inspected.preview.chapterCount,
    parsed_chapters: inspected.preview.chapterCount,
    warnings: inspected.skipped.slice(0, 100),
    options: {
      storyname: inspected.metadata.title,
      author: inspected.metadata.author,
      content: inspected.metadata.description,
      types: ["Khác"],
      status: "Hoàn thành",
      ownerId: owner.id,
    },
  });
  console.log(`Queued import job ${job.id}. Run npm run import:worker.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => sequelize.close());
