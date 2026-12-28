const { Ratings, Favorites, Story } = require("../models");

exports.recalculateStoryEngagement = async (storyId, transaction) => {
  const [ratingCount, ratingSum, favoriteCount] = await Promise.all([
    Ratings.count({ where: { story_id: storyId, deleted_at: null }, transaction }),
    Ratings.sum("rating", { where: { story_id: storyId, deleted_at: null }, transaction }),
    Favorites.count({ where: { story_id: storyId, deleted_at: null }, transaction }),
  ]);

  const rating = ratingCount ? Number((Number(ratingSum) / ratingCount).toFixed(2)) : 0;
  await Story.update(
    { rating, num_rates: ratingCount, num_likes: favoriteCount },
    { where: { id: storyId }, transaction },
  );

  return { rating, num_rates: ratingCount, num_likes: favoriteCount };
};
