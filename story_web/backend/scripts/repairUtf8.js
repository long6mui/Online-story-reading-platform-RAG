const fs = require("fs");
const path = require("path");
const sequelize = require("../src/config/database");
const { Story, Chapter, Type, Comment, User } = require("../src/models");
const { queueIndexJob } = require("../src/services/ai/indexQueue");
const { repairMojibake: repairValue, suspiciousScore } = require("../src/utils/textNormalization");

const backupDir = path.join(__dirname, "backups");

const specifications = [
  { model: Story, name: "story", fields: ["storyname", "author", "content"] },
  { model: Chapter, name: "chapter", fields: ["chaptername", "content"] },
  { model: Type, name: "type", fields: ["story_type"] },
  { model: Comment, name: "comment", fields: ["content"] },
  { model: User, name: "user", fields: ["username"] },
];

async function main() {
  await sequelize.authenticate();
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  const changes = [];

  for (const specification of specifications) {
    const records = await specification.model.findAll({ paranoid: false });
    for (const record of records) {
      const fields = {};
      for (const field of specification.fields) {
        const current = record[field];
        if (typeof current !== "string" || !suspiciousScore(current)) continue;
        const repaired = repairValue(current);
        if (repaired !== current && !repaired.includes("\uFFFD")) fields[field] = repaired;
      }
      if (Object.keys(fields).length) {
        changes.push({
          table: specification.name,
          id: record.id,
          storyId: specification.name === "type" ? record.story_id : undefined,
          before: Object.fromEntries(Object.keys(fields).map((field) => [field, record[field]])),
          after: fields,
        });
      }
    }
  }

  const backupPath = path.join(backupDir, `utf8-repair-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(backupPath, JSON.stringify({ createdAt: new Date().toISOString(), changes }, null, 2), "utf8");
  console.log(`UTF-8 repair backup saved: ${backupPath}`);

  await sequelize.transaction(async (transaction) => {
    for (const change of changes) {
      let removedDuplicate = false;
      if (change.table === "type") {
        const current = await Type.findByPk(change.id, { transaction });
        const duplicate = await Type.findOne({
          where: { story_id: current.story_id, story_type: change.after.story_type },
          transaction,
        });
        if (duplicate && duplicate.id !== current.id) {
          await current.destroy({ force: true, transaction });
          removedDuplicate = true;
        }
      }
      if (!removedDuplicate) {
        const specification = specifications.find((item) => item.name === change.table);
        await specification.model.update(change.after, { where: { id: change.id }, transaction });
      }
      if (change.table === "story") await queueIndexJob("story", change.id, "upsert", transaction);
      if (change.table === "chapter") await queueIndexJob("chapter", change.id, "upsert", transaction);
      if (change.table === "type") await queueIndexJob("story", change.storyId, "upsert", transaction);
    }
  });

  console.log(`UTF-8 repair completed. Updated ${changes.length} records.`);
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => sequelize.close());
}

module.exports = { repairValue, suspiciousScore };
