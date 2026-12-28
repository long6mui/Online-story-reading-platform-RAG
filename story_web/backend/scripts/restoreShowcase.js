const fs = require("fs");
const path = require("path");
const sequelize = require("../src/config/database");
const { Story, Status, Chapter, Ratings, Favorites } = require("../src/models");
const { queueIndexJob } = require("../src/services/ai/indexQueue");

const restoreRows = async (model, rows, transaction) => {
  for (const row of rows || []) {
    const instance = await model.findByPk(row.id, { transaction });
    if (instance) await instance.update(row, { transaction, silent: true });
    else await model.create(row, { transaction, silent: true });
  }
};

async function main() {
  const input = process.argv[2];
  if (!input) throw new Error("Usage: npm run db:restore-showcase -- <backup.json>");
  const backupPath = path.resolve(process.cwd(), input);
  if (!fs.existsSync(backupPath)) throw new Error(`Backup not found: ${backupPath}`);
  const backup = JSON.parse(fs.readFileSync(backupPath, "utf8"));
  if (!Array.isArray(backup.storyIds)) throw new Error("Invalid showcase backup");

  await sequelize.authenticate();
  await sequelize.transaction(async (transaction) => {
    await Ratings.destroy({ where: { story_id: backup.storyIds }, transaction });
    await Favorites.destroy({ where: { story_id: backup.storyIds }, transaction });
    await restoreRows(Story, backup.stories, transaction);
    await restoreRows(Status, backup.statuses, transaction);
    await restoreRows(Chapter, backup.chapters, transaction);
    await restoreRows(Ratings, backup.ratings, transaction);
    await restoreRows(Favorites, backup.favorites, transaction);
    for (const story of backup.stories || []) await queueIndexJob("story", story.id, "upsert", transaction);
    for (const chapter of backup.chapters || []) {
      await queueIndexJob("chapter", chapter.id, chapter.deleted_at ? "delete" : "upsert", transaction);
    }
  });
  console.log(`Showcase restored from ${backupPath}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
