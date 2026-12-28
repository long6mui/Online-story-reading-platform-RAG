const { ReadingHistory, Chapter, Story } = require("../models");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/AppError");

exports.addReadingHistory = catchAsync(async (req, res, next) => {
  const chapterId = Number(req.body.chapterId);
  if (!Number.isInteger(chapterId) || chapterId < 1) return next(new AppError("Valid chapterId is required", 400));

  const chapter = await Chapter.findOne({ where: { id: chapterId, deleted_at: null } });
  if (!chapter) return next(new AppError("Chapter not found", 404));

  const [history, created] = await ReadingHistory.findOrCreate({
    where: { user_id: req.user.id, chapter_id: chapterId },
    defaults: { user_id: req.user.id, chapter_id: chapterId, deleted_at: null },
  });

  if (!created) await history.update({ created_at: new Date(), deleted_at: null }, { silent: false });
  res.status(created ? 201 : 200).json({ message: "Reading history saved", history });
});

exports.getReadingHistory = catchAsync(async (req, res) => {
  const history = await ReadingHistory.findAll({
    where: { user_id: req.user.id, deleted_at: null },
    order: [["created_at", "DESC"]],
    include: [{
      model: Chapter,
      as: "chapter",
      attributes: ["id", "chapternum", "chaptername"],
      where: { deleted_at: null },
      include: [{
        model: Story,
        as: "story",
        attributes: ["id", "storyname"],
        where: { deleted_at: null },
      }],
    }],
  });

  res.json(history.map((item) => ({
    chapterId: item.chapter.id,
    storyId: item.chapter.story.id,
    storyName: item.chapter.story.storyname,
    chapternum: item.chapter.chapternum,
    chapterName: item.chapter.chaptername,
    lastRead: item.created_at,
  })));
});

exports.getStoryReadingHistory = catchAsync(async (req, res, next) => {
  const storyId = Number(req.params.storyId);
  if (!Number.isInteger(storyId) || storyId < 1) return next(new AppError("Valid storyId is required", 400));

  const item = await ReadingHistory.findOne({
    where: { user_id: req.user.id, deleted_at: null },
    order: [["created_at", "DESC"], ["id", "DESC"]],
    include: [{
      model: Chapter,
      as: "chapter",
      attributes: ["id", "story_id", "chapternum", "chaptername"],
      where: { story_id: storyId, deleted_at: null },
      required: true,
    }],
  });

  res.json({
    item: item ? {
      chapterId: item.chapter.id,
      storyId: item.chapter.story_id,
      chapternum: item.chapter.chapternum,
      chapterName: item.chapter.chaptername,
      lastRead: item.created_at,
    } : null,
  });
});

exports.deleteReadingHistory = catchAsync(async (req, res, next) => {
  const chapterId = Number(req.params.chapterId);
  if (!Number.isInteger(chapterId) || chapterId < 1) return next(new AppError("Valid chapterId is required", 400));

  const deleted = await ReadingHistory.destroy({
    where: { user_id: req.user.id, chapter_id: chapterId },
  });
  if (!deleted) return next(new AppError("Reading history entry not found", 404));
  res.json({ message: "Reading history entry deleted" });
});
