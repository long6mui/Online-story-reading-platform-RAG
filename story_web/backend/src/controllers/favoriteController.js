const { Favorites, Story } = require("../models");
const sequelize = require("../config/database");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/AppError");
const { recalculateStoryEngagement } = require("../utils/storyEngagement");

const validStoryId = (value) => Number.isInteger(Number(value)) && Number(value) > 0;

exports.getEngagement = catchAsync(async (req, res, next) => {
  if (!validStoryId(req.params.id)) return next(new AppError("Valid story id is required", 400));
  const story = await Story.findOne({ where: { id: req.params.id, deleted_at: null } });
  if (!story) return next(new AppError("Story not found", 404));

  const favorite = await Favorites.findOne({
    where: { user_id: req.user.id, story_id: story.id, deleted_at: null },
  });
  res.json({
    isFavorite: Boolean(favorite),
    rating: story.rating,
    num_rates: story.num_rates,
    num_likes: story.num_likes,
  });
});

exports.addFavorite = catchAsync(async (req, res, next) => {
  if (!validStoryId(req.params.id)) return next(new AppError("Valid story id is required", 400));

  const result = await sequelize.transaction(async (transaction) => {
    const story = await Story.findOne({
      where: { id: req.params.id, deleted_at: null },
      transaction,
    });
    if (!story) throw new AppError("Story not found", 404);

    const [favorite, created] = await Favorites.findOrCreate({
      where: { user_id: req.user.id, story_id: story.id },
      defaults: { user_id: req.user.id, story_id: story.id, deleted_at: null },
      transaction,
    });
    const restored = !created && Boolean(favorite.deleted_at);
    if (restored) await favorite.update({ deleted_at: null }, { transaction });
    const aggregates = await recalculateStoryEngagement(story.id, transaction);
    return { created: created || restored, aggregates };
  });

  res.status(result.created ? 201 : 200).json({
    message: "Story added to favorites",
    isFavorite: true,
    ...result.aggregates,
  });
});

exports.removeFavorite = catchAsync(async (req, res, next) => {
  if (!validStoryId(req.params.id)) return next(new AppError("Valid story id is required", 400));

  const aggregates = await sequelize.transaction(async (transaction) => {
    const deleted = await Favorites.destroy({
      where: { user_id: req.user.id, story_id: req.params.id, deleted_at: null },
      transaction,
    });
    if (!deleted) throw new AppError("Favorite not found", 404);
    return recalculateStoryEngagement(req.params.id, transaction);
  });

  res.json({ message: "Story removed from favorites", isFavorite: false, ...aggregates });
});

exports.getMyFavorites = catchAsync(async (req, res) => {
  const favorites = await Favorites.findAll({
    where: { user_id: req.user.id, deleted_at: null },
    include: [{
      model: Story,
      as: "story",
      where: { deleted_at: null },
      attributes: ["id", "storyname", "author", "image", "rating", "num_rates", "num_likes"],
    }],
    order: [["created_at", "DESC"]],
  });
  res.json(favorites.map((favorite) => favorite.story));
});
