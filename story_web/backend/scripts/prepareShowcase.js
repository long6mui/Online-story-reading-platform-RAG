const fs = require("fs");
const path = require("path");
const { Op } = require("sequelize");
const sequelize = require("../src/config/database");
const {
  User,
  Story,
  Status,
  Chapter,
  Ratings,
  Favorites,
} = require("../src/models");
const { recalculateStoryEngagement } = require("../src/utils/storyEngagement");
const { queueIndexJob } = require("../src/services/ai/indexQueue");

const completedIds = [1, 2];
const pausedIds = [3, 30, 41];
const chapter99Ids = [4, 5, 6];
const staggerIds = [54, 41, 33, 30, 2, 1];
const showcaseIds = [...new Set([...completedIds, ...pausedIds, ...chapter99Ids, ...staggerIds])];
const accountEmails = ["admin@gmail.com", "author1@gmail.com", "author2@gmail.com", "user@gmail.com"];

const ratings = {
  1: [5, 5, 5, 5],
  2: [5, 5, 4, 5],
  33: [5, 4, null, 5],
  30: [4, null, 5, 4],
  3: [null, null, null, 4],
};
const favorites = {
  1: [0, 1, 2, 3],
  2: [0, 1, 3],
  33: [1, 3],
  30: [2, 3],
  3: [3],
};
const views = { 1: 12000, 2: 10500, 30: 9000, 33: 7500, 41: 6000, 3: 4200 };

const rawRows = (model, options) => model.findAll({ ...options, raw: true });

async function collectBackup() {
  const latestChapters = [];
  for (const storyId of staggerIds) {
    const chapter = await Chapter.findOne({
      where: { story_id: storyId, deleted_at: null },
      order: [["chapternum", "DESC"]],
      raw: true,
    });
    if (chapter) latestChapters.push(chapter);
  }
  const hiddenChapters = await rawRows(Chapter, {
    where: { story_id: chapter99Ids, chapternum: 100 },
  });
  const chapters = [...new Map([...latestChapters, ...hiddenChapters].map((row) => [row.id, row])).values()];
  return {
    createdAt: new Date().toISOString(),
    storyIds: showcaseIds,
    stories: await rawRows(Story, { where: { id: showcaseIds } }),
    statuses: await rawRows(Status, { where: { story_id: showcaseIds } }),
    chapters,
    ratings: await rawRows(Ratings, { where: { story_id: showcaseIds } }),
    favorites: await rawRows(Favorites, { where: { story_id: showcaseIds } }),
  };
}

async function upsertRating(storyId, userId, value, transaction) {
  const [rating] = await Ratings.findOrCreate({
    where: { story_id: storyId, user_id: userId },
    defaults: { rating: value, deleted_at: null },
    transaction,
  });
  await rating.update({ rating: value, deleted_at: null }, { transaction });
}

async function upsertFavorite(storyId, userId, transaction) {
  const [favorite] = await Favorites.findOrCreate({
    where: { story_id: storyId, user_id: userId },
    defaults: { deleted_at: null },
    transaction,
  });
  await favorite.update({ deleted_at: null }, { transaction });
}

async function main() {
  await sequelize.authenticate();
  const users = await User.findAll({
    where: { email: accountEmails, deleted_at: null },
    order: [["email", "ASC"]],
  });
  const byEmail = new Map(users.map((user) => [user.email, user]));
  const orderedUsers = accountEmails.map((email) => byEmail.get(email));
  if (orderedUsers.some((user) => !user)) {
    throw new Error("Missing a main account. Run npm run db:bootstrap-main first.");
  }

  const backup = await collectBackup();
  const backupDir = path.join(__dirname, "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const backupPath = path.join(backupDir, `showcase-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(backupPath, JSON.stringify(backup, null, 2), "utf8");

  await sequelize.transaction(async (transaction) => {
    for (const [statusName, ids] of [["Hoàn thành", completedIds], ["Tạm ngưng", pausedIds]]) {
      for (const storyId of ids) {
        const story = await Story.findOne({ where: { id: storyId, deleted_at: null }, transaction });
        if (!story) continue;
        const [status] = await Status.findOrCreate({
          where: { story_id: storyId },
          defaults: { story_status: statusName, deleted_at: null },
          transaction,
        });
        await status.update({ story_status: statusName, deleted_at: null }, { transaction });
        await queueIndexJob("story", storyId, "upsert", transaction);
      }
    }

    for (const storyId of chapter99Ids) {
      const chapter = await Chapter.findOne({
        where: { story_id: storyId, chapternum: 100 },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!chapter) continue;
      await chapter.update({ deleted_at: new Date() }, { transaction });
      await queueIndexJob("chapter", chapter.id, "delete", transaction);
    }

    for (let index = 0; index < staggerIds.length; index += 1) {
      const chapter = await Chapter.findOne({
        where: { story_id: staggerIds[index], deleted_at: null },
        order: [["chapternum", "DESC"]],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!chapter) continue;
      const updatedAt = new Date(Date.now() - index * 60 * 60 * 1000);
      await chapter.update({ updated_at: updatedAt }, { transaction, silent: true });
      await queueIndexJob("chapter", chapter.id, "upsert", transaction);
    }

    for (const [storyIdText, viewCount] of Object.entries(views)) {
      await Story.update({ num_views: viewCount }, { where: { id: Number(storyIdText), deleted_at: null }, transaction });
    }
    for (const [storyIdText, values] of Object.entries(ratings)) {
      const storyId = Number(storyIdText);
      for (let index = 0; index < values.length; index += 1) {
        if (values[index] !== null) await upsertRating(storyId, orderedUsers[index].id, values[index], transaction);
      }
    }
    for (const [storyIdText, userIndexes] of Object.entries(favorites)) {
      for (const userIndex of userIndexes) {
        await upsertFavorite(Number(storyIdText), orderedUsers[userIndex].id, transaction);
      }
    }
    for (const storyId of showcaseIds) {
      await recalculateStoryEngagement(storyId, transaction);
    }
  });

  console.log(`Showcase ready. Backup: ${backupPath}`);
  console.log("Completed: 1, 2 | Paused: 3, 30, 41 | 99 chapters: 4, 5, 6");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
