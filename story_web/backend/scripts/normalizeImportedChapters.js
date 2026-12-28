const fs = require("fs");
const path = require("path");
const { Op } = require("sequelize");
const sequelize = require("../src/config/database");
const { Chapter } = require("../src/models");
const { queueIndexJob } = require("../src/services/ai/indexQueue");
const {
  canonicalizeChapterHtml,
  isSafeCanonicalChange,
} = require("../src/utils/chapterContent");

const APPLY = process.argv.includes("--apply");
const BATCH_SIZE = 100;
const backupDir = path.join(__dirname, "backups");

const timestamp = () => new Date().toISOString().replace(/[:.]/g, "-");

async function scanImportedChapters(onSafeChange) {
  let lastId = 0;
  let scanned = 0;
  let safeChanges = 0;
  let skippedUnsafe = 0;
  const samples = [];

  while (true) {
    const chapters = await Chapter.findAll({
      where: {
        id: { [Op.gt]: lastId },
        import_job_id: { [Op.ne]: null },
      },
      attributes: ["id", "story_id", "chaptername", "chapternum", "content", "import_job_id"],
      order: [["id", "ASC"]],
      limit: BATCH_SIZE,
    });
    if (!chapters.length) break;

    const safeBatch = [];
    for (const chapter of chapters) {
      scanned += 1;
      lastId = chapter.id;
      const options = { chapterName: chapter.chaptername, chapterNum: chapter.chapternum };
      const canonical = canonicalizeChapterHtml(chapter.content, options);
      if (canonical === chapter.content) continue;
      if (!isSafeCanonicalChange(chapter.content, canonical, options)) {
        skippedUnsafe += 1;
        continue;
      }
      safeChanges += 1;
      safeBatch.push({ chapter, canonical });
      if (samples.length < 10) {
        samples.push({
          id: chapter.id,
          storyId: chapter.story_id,
          chapterNum: chapter.chapternum,
          beforeLength: chapter.content.length,
          afterLength: canonical.length,
        });
      }
    }

    if (safeBatch.length) await onSafeChange(safeBatch);
    process.stdout.write(`\rScanned ${scanned} imported chapters; safe changes ${safeChanges}; skipped ${skippedUnsafe}`);
  }
  process.stdout.write("\n");
  return { scanned, safeChanges, skippedUnsafe, samples };
}

async function main() {
  await sequelize.authenticate();
  let backupPath = null;
  let backupStream = null;

  if (APPLY) {
    fs.mkdirSync(backupDir, { recursive: true });
    backupPath = path.join(backupDir, `imported-chapters-normalize-${timestamp()}.jsonl`);
    backupStream = fs.createWriteStream(backupPath, { encoding: "utf8", flags: "wx" });
    backupStream.write(`${JSON.stringify({ createdAt: new Date().toISOString(), type: "imported-chapter-content-backup" })}\n`);
  }

  const report = await scanImportedChapters(async (safeBatch) => {
    if (!APPLY) return;
    for (const { chapter } of safeBatch) {
      backupStream.write(`${JSON.stringify({
        id: chapter.id,
        story_id: chapter.story_id,
        chaptername: chapter.chaptername,
        chapternum: chapter.chapternum,
        import_job_id: chapter.import_job_id,
        content: chapter.content,
      })}\n`);
    }
    await new Promise((resolve, reject) => backupStream.write("", (error) => (error ? reject(error) : resolve())));

    await sequelize.transaction(async (transaction) => {
      for (const { chapter, canonical } of safeBatch) {
        const [updated] = await Chapter.update(
          { content: canonical },
          { where: { id: chapter.id, content: chapter.content }, transaction },
        );
        if (updated) await queueIndexJob("chapter", chapter.id, "upsert", transaction);
      }
    });
  });

  if (backupStream) {
    await new Promise((resolve, reject) => backupStream.end((error) => (error ? reject(error) : resolve())));
  }

  console.log(JSON.stringify(report, null, 2));
  if (!APPLY) {
    console.log("Dry run only. Run npm run db:normalize-imported-chapters -- --apply to back up and apply safe changes.");
  } else {
    console.log(`Applied safe imported-chapter normalization. Backup: ${backupPath}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
