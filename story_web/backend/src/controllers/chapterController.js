const { Story, Chapter } = require("../models");
const sequelize = require("../config/database");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/AppError");
const { validateChapter, cleanText } = require("../utils/validation");
const { canManageStory } = require("../utils/authorization");
const { queueIndexJob } = require("../services/ai/indexQueue");

const assertStoryOwner = async (storyId, user, transaction) => {
  const story = await Story.findOne({
    where: { id: storyId, deleted_at: null },
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });
  if (!story) {
    throw new AppError("Story not found", 404);
  }
  if (!canManageStory(user, story)) {
    throw new AppError("You can only manage chapters of your own stories", 403);
  }
  return story;
};

exports.getChaptersByStoryId = catchAsync(async (req, res) => {
  const chapters = await Chapter.findAll({
    where: { story_id: req.params.storyId, deleted_at: null },
    attributes: ["id", "story_id", "chaptername", "chapternum", "created_at", "updated_at"],
    order: [["chapternum", "ASC"]],
  });
  res.json(chapters);
});

exports.getChapterByNumber = catchAsync(async (req, res, next) => {
  const chapter = await Chapter.findOne({
    where: {
      story_id: req.params.storyId,
      chapternum: req.params.chapternum,
      deleted_at: null,
    },
  });
  if (!chapter) return next(new AppError("Chapter not found", 404));
  res.json(chapter);
});

exports.createChapter = catchAsync(async (req, res, next) => {
  const validationError = validateChapter(req.body, true);
  if (validationError) return next(new AppError(validationError, 400));

  let newChapter;
  await sequelize.transaction(async (transaction) => {
    const story = await assertStoryOwner(Number(req.body.story_id), req.user, transaction);

    const maxChapter = await Chapter.max("chapternum", {
      where: { story_id: story.id, deleted_at: null },
      transaction,
    });
    const nextChapterNum = (maxChapter || 0) + 1;
    const deletedChapter = await Chapter.findOne({
      where: { story_id: story.id, chapternum: nextChapterNum },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (deletedChapter?.deleted_at) {
      newChapter = await deletedChapter.update({
        chaptername: cleanText(req.body.chaptername),
        content: cleanText(req.body.content),
        deleted_at: null,
      }, { transaction });
    } else {
      newChapter = await Chapter.create({
        story_id: story.id,
        chapternum: nextChapterNum,
        chaptername: cleanText(req.body.chaptername),
        content: cleanText(req.body.content),
      }, { transaction });
    }
    await queueIndexJob("chapter", newChapter.id, "upsert", transaction);
  });
  if (newChapter) res.status(201).json(newChapter);
});

exports.updateChapter = catchAsync(async (req, res, next) => {
  const validationError = validateChapter(req.body);
  if (validationError) return next(new AppError(validationError, 400));
  await assertStoryOwner(Number(req.params.storyId), req.user);

  const chapter = await Chapter.findOne({
    where: { story_id: req.params.storyId, chapternum: req.params.chapternum, deleted_at: null },
  });
  if (!chapter) return next(new AppError("Chapter not found", 404));

  await sequelize.transaction(async (transaction) => {
    await chapter.update({
      chaptername: cleanText(req.body.chaptername),
      content: cleanText(req.body.content),
    }, { transaction });
    await queueIndexJob("chapter", chapter.id, "upsert", transaction);
  });
  res.json(chapter);
});

exports.deleteChapter = catchAsync(async (req, res, next) => {
  await assertStoryOwner(Number(req.params.storyId), req.user);
  const chapter = await Chapter.findOne({
    where: { story_id: req.params.storyId, chapternum: req.params.chapternum, deleted_at: null },
  });
  if (!chapter) return next(new AppError("Chapter not found", 404));
  await sequelize.transaction(async (transaction) => {
    await chapter.update({ deleted_at: new Date() }, { transaction });
    await queueIndexJob("chapter", chapter.id, "delete", transaction);
  });
  res.json({ message: "Chapter deleted successfully" });
});
