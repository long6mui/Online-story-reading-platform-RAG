const fs = require("fs");
const path = require("path");
const { Op } = require("sequelize");
const sequelize = require("../src/config/database");
const { Type } = require("../src/models");
const { queueIndexJob } = require("../src/services/ai/indexQueue");
const { specifications } = require("./unicodeLibrary");
const { collectAudit } = require("./auditUnicode");

const backupDir = path.join(__dirname, "backups");

async function main() {
  await sequelize.authenticate();
  const report = await collectAudit();
  if (!process.argv.includes("--apply")) {
    console.log(`Found ${report.safe.length} safe changes and ${report.ambiguous.length} ambiguous fields.`);
    console.log("Run npm run db:repair-unicode -- --apply to apply safe changes.");
    return;
  }

  fs.mkdirSync(backupDir, { recursive: true });
  const backupPath = path.join(backupDir, `unicode-repair-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(backupPath, JSON.stringify(report, null, 2), "utf8");

  await sequelize.transaction(async (transaction) => {
    for (const change of report.safe) {
      const specification = specifications.find((item) => item.name === change.table);
      const record = await specification.model.findByPk(change.id, { transaction });
      if (!record || record[change.field] !== change.before) continue;

      if (change.table === "type") {
        const duplicate = await Type.findOne({
          where: {
            story_id: record.story_id,
            story_type: change.suggested,
            id: { [Op.ne]: record.id },
          },
          transaction,
        });
        if (duplicate) {
          await record.destroy({ force: true, transaction });
          await queueIndexJob("story", record.story_id, "upsert", transaction);
          continue;
        }
      }

      await record.update({ [change.field]: change.suggested }, { transaction });
      if (change.table === "story") await queueIndexJob("story", record.id, "upsert", transaction);
      if (change.table === "chapter") await queueIndexJob("chapter", record.id, "upsert", transaction);
      if (change.table === "type") await queueIndexJob("story", record.story_id, "upsert", transaction);
    }
  });

  console.log(`Applied ${report.safe.length} safe Unicode changes. Ambiguous fields were not modified.`);
  console.log(`Backup: ${backupPath}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  }).finally(() => sequelize.close());
}
