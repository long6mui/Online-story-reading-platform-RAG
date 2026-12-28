const { Ratings, Story } = require("../models");
const sequelize = require("../config/database");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/AppError");
const { recalculateStoryEngagement } = require("../utils/storyEngagement");

exports.getMyRating = catchAsync(async (req, res, next) => {
  const story = await Story.findOne({ where: { id: req.params.id, deleted_at: null } });
  if (!story) return next(new AppError("Story not found", 404));
  const rating = await Ratings.findOne({
    where: { user_id: req.user.id, story_id: story.id, deleted_at: null },
  });
  res.json({ userRating: rating ? rating.rating : null });
});

exports.upsertRating = catchAsync(async (req, res, next) => {
  const value = Number(req.body.rating);
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    return next(new AppError("Rating must be an integer from 1 to 5", 400));
  }

  const result = await sequelize.transaction(async (transaction) => {
    const story = await Story.findOne({
      where: { id: req.params.id, deleted_at: null },
      transaction,
    });
    if (!story) throw new AppError("Story not found", 404);

    const [rating, created] = await Ratings.findOrCreate({
      where: { user_id: req.user.id, story_id: story.id },
      defaults: { user_id: req.user.id, story_id: story.id, rating: value, deleted_at: null },
      transaction,
    });
    if (!created) await rating.update({ rating: value, deleted_at: null }, { transaction });
    const aggregates = await recalculateStoryEngagement(story.id, transaction);
    return { created, aggregates };
  });

  res.status(result.created ? 201 : 200).json({
    message: "Rating saved",
    userRating: value,
    ...result.aggregates,
  });
});
