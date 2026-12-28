const { Story, Type, Status, User } = require("../models");
const sequelize = require("../config/database");
const { Op, QueryTypes } = require("sequelize");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/AppError");
const { SLUG_TO_TYPE } = require("../utils/constants");
const { validateStory, validateStatus, cleanText } = require("../utils/validation");
const { canManageStory } = require("../utils/authorization");
const { queueIndexJob } = require("../services/ai/indexQueue");
const { runCoverUpload, removeLocalCover } = require("../utils/storyCoverUpload");

const chapterCountExpression = sequelize.literal(
  "(SELECT COUNT(*) FROM chapter c WHERE c.story_id = Story.id AND c.deleted_at IS NULL)",
);
const latestChapterNumExpression = sequelize.literal(
  "(SELECT MAX(c.chapternum) FROM chapter c WHERE c.story_id = Story.id AND c.deleted_at IS NULL)",
);
const latestChapterNameExpression = sequelize.literal(
  "(SELECT c.chaptername FROM chapter c WHERE c.story_id = Story.id AND c.deleted_at IS NULL ORDER BY c.chapternum DESC LIMIT 1)",
);
const latestChapterAtExpression = sequelize.literal(
  "COALESCE((SELECT MAX(c.updated_at) FROM chapter c WHERE c.story_id = Story.id AND c.deleted_at IS NULL), Story.created_at)",
);
const latestPublishedChapterAtExpression = sequelize.literal(
  "(SELECT MAX(c.created_at) FROM chapter c WHERE c.story_id = Story.id AND c.deleted_at IS NULL)",
);
const storyListMetadata = [
  [chapterCountExpression, "chapterCount"],
  [latestChapterNumExpression, "latestChapterNum"],
  [latestChapterNameExpression, "latestChapterName"],
  [latestChapterAtExpression, "latestChapterAt"],
];

const rankingMetadata = [
  ...storyListMetadata,
  [latestPublishedChapterAtExpression, "latestPublishedChapterAt"],
];

const statusInclude = (status) => ({
  model: Status,
  as: "status",
  attributes: ["story_status"],
  where: status ? { story_status: status, deleted_at: null } : { deleted_at: null },
  required: Boolean(status),
});

const typeInclude = (category) => ({
  model: Type,
  as: "types",
  attributes: ["id", "story_type"],
  where: category ? { story_type: category, deleted_at: null } : { deleted_at: null },
  required: Boolean(category),
});

const uploaderInclude = {
  model: User,
  as: "uploader",
  attributes: ["id", "username"],
  where: { deleted_at: null },
  required: false,
};

const ensureOwner = (story, user, next) => {
  if (!canManageStory(user, story)) {
    next(new AppError("You can only manage your own stories", 403));
    return false;
  }
  return true;
};

const normalizeTypes = (types) => [...new Set(types.map(cleanText))];

const parsePagination = (query) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  return { page, limit, offset: (page - 1) * limit };
};

const sortOrders = {
  new: [[latestChapterAtExpression, "DESC"], ["id", "DESC"]],
  updated: [[latestChapterAtExpression, "DESC"], ["id", "DESC"]],
  hot: [
    ["num_views", "DESC"],
    ["num_likes", "DESC"],
    [latestChapterAtExpression, "DESC"],
    ["id", "DESC"],
  ],
  rating: [["rating", "DESC"], ["num_rates", "DESC"], ["num_views", "DESC"], ["id", "DESC"]],
};

const chapterRangeConditions = {
  "under-100": { [Op.lt]: 100 },
  "100-499": { [Op.between]: [100, 499] },
  "500-999": { [Op.between]: [500, 999] },
  "1000-plus": { [Op.gte]: 1000 },
};

const listStories = async (req, res, categoryOverride) => {
  const { page, limit, offset } = parsePagination(req.query);
  const search = cleanText(req.query.search);
  const categorySlug = cleanText(categoryOverride || req.query.category);
  const category = categorySlug ? (SLUG_TO_TYPE[categorySlug] || categorySlug) : "";
  const status = cleanText(req.query.status);
  if (status && !validateStatus(status)) throw new AppError("Invalid story status", 400);
  const chapterRange = cleanText(req.query.chapterRange);
  if (chapterRange && !chapterRangeConditions[chapterRange]) {
    throw new AppError("Invalid chapter range", 400);
  }

  const where = { deleted_at: null };
  if (search) {
    where[Op.or] = [
      { storyname: { [Op.like]: `%${search}%` } },
      { author: { [Op.like]: `%${search}%` } },
    ];
  }
  if (chapterRange) {
    where[Op.and] = [
      sequelize.where(chapterCountExpression, chapterRangeConditions[chapterRange]),
    ];
  }

  const result = await Story.findAndCountAll({
    where,
    distinct: true,
    attributes: { include: storyListMetadata },
    include: [typeInclude(category), statusInclude(status)],
    order: sortOrders[req.query.sort] || sortOrders.updated,
    limit,
    offset,
  });

  res.json({
    items: result.rows,
    pagination: {
      page,
      limit,
      total: result.count,
      totalPages: Math.ceil(result.count / limit),
    },
  });
};

exports.getAllStories = catchAsync(async (req, res) => listStories(req, res));
exports.getStoriesByType = catchAsync(async (req, res) => listStories(req, res, req.params.category));

exports.getManagedStories = catchAsync(async (req, res) => {
  const where = { deleted_at: null };
  if (req.user.role === "author") where.uploader_id = req.user.id;
  const search = cleanText(req.query.search);
  if (search) {
    where[Op.or] = [
      { storyname: { [Op.like]: `%${search}%` } },
      { author: { [Op.like]: `%${search}%` } },
    ];
  }

  const stories = await Story.findAll({
    where,
    attributes: { include: storyListMetadata },
    include: [typeInclude(), statusInclude()],
    order: sortOrders.updated,
  });
  res.json(stories);
});

exports.getStoryById = catchAsync(async (req, res, next) => {
  const story = await Story.findOne({
    where: { id: req.params.id, deleted_at: null },
    attributes: { include: storyListMetadata },
    include: [typeInclude(), statusInclude(), uploaderInclude],
  });
  if (!story) return next(new AppError("Story not found", 404));
  res.json(story);
});

exports.getRelatedStories = catchAsync(async (req, res, next) => {
  const story = await Story.findOne({
    where: { id: req.params.id, deleted_at: null },
    attributes: ["id", "uploader_id"],
  });
  if (!story) return next(new AppError("Story not found", 404));
  if (!story.uploader_id) return res.json({ uploader: null, items: [] });

  const limit = Math.min(12, Math.max(1, Number.parseInt(req.query.limit, 10) || 6));
  const [uploader, items] = await Promise.all([
    User.findOne({
      where: { id: story.uploader_id, deleted_at: null },
      attributes: ["id", "username"],
    }),
    Story.findAll({
      where: {
        uploader_id: story.uploader_id,
        id: { [Op.ne]: story.id },
        deleted_at: null,
      },
      attributes: { include: storyListMetadata },
      include: [typeInclude(), statusInclude()],
      order: [[latestChapterAtExpression, "DESC"], ["num_views", "DESC"], ["id", "DESC"]],
      limit,
      distinct: true,
    }),
  ]);
  res.json({ uploader, items });
});

exports.createStory = catchAsync(async (req, res, next) => {
  const validationError = validateStory(req.body);
  if (validationError) return next(new AppError(validationError, 400));
  const requestedStatus = req.body.status || "Đang cập nhật";
  if (!validateStatus(requestedStatus)) return next(new AppError("Invalid story status", 400));

  const story = await sequelize.transaction(async (transaction) => {
    const created = await Story.create({
      uploader_id: req.user.id,
      storyname: cleanText(req.body.storyname),
      author: cleanText(req.body.author),
      image: cleanText(req.body.image) || null,
      content: cleanText(req.body.content),
    }, { transaction });

    await Type.bulkCreate(normalizeTypes(req.body.types).map((storyType) => ({
      story_id: created.id,
      story_type: storyType,
    })), { transaction });
    await Status.create({ story_id: created.id, story_status: requestedStatus }, { transaction });
    await queueIndexJob("story", created.id, "upsert", transaction);
    return created;
  });

  const result = await Story.findByPk(story.id, { include: [typeInclude(), statusInclude()] });
  res.status(201).json(result);
});

exports.updateStory = catchAsync(async (req, res, next) => {
  const story = await Story.findOne({ where: { id: req.params.id, deleted_at: null } });
  if (!story) return next(new AppError("Story not found", 404));
  if (!ensureOwner(story, req.user, next)) return;

  const validationError = validateStory(req.body, true);
  if (validationError) return next(new AppError(validationError, 400));
  const allowed = {};
  for (const field of ["storyname", "author", "image", "content"]) {
    if (req.body[field] !== undefined) allowed[field] = cleanText(req.body[field]) || null;
  }
  if (!Object.keys(allowed).length && req.body.types === undefined) {
    return next(new AppError("No valid story fields supplied", 400));
  }

  await sequelize.transaction(async (transaction) => {
    if (Object.keys(allowed).length) await story.update(allowed, { transaction });
    if (req.body.types !== undefined) {
      await Type.destroy({ where: { story_id: story.id }, transaction });
      await Type.bulkCreate(normalizeTypes(req.body.types).map((storyType) => ({
        story_id: story.id,
        story_type: storyType,
      })), { transaction });
    }
    await queueIndexJob("story", story.id, "upsert", transaction);
  });

  const result = await Story.findByPk(story.id, { include: [typeInclude(), statusInclude()] });
  res.json({ message: "Story updated successfully", story: result });
});

exports.updateStatus = catchAsync(async (req, res, next) => {
  if (!validateStatus(req.body.status)) return next(new AppError("Invalid story status", 400));
  const story = await Story.findOne({ where: { id: req.params.id, deleted_at: null } });
  if (!story) return next(new AppError("Story not found", 404));
  if (!ensureOwner(story, req.user, next)) return;

  await sequelize.transaction(async (transaction) => {
    const [status] = await Status.findOrCreate({
      where: { story_id: story.id },
      defaults: { story_status: req.body.status, deleted_at: null },
      transaction,
    });
    await status.update({ story_status: req.body.status, deleted_at: null }, { transaction });
    await queueIndexJob("story", story.id, "upsert", transaction);
  });
  res.json({ message: "Story status updated", status: req.body.status });
});

exports.uploadCover = catchAsync(async (req, res, next) => {
  const story = await Story.findOne({ where: { id: req.params.id, deleted_at: null } });
  if (!story) return next(new AppError("Story not found", 404));
  if (!ensureOwner(story, req.user, next)) return;

  try {
    await runCoverUpload(req, res);
  } catch (error) {
    return next(new AppError(error.message, 400));
  }
  if (!req.file) return next(new AppError("Cover image is required", 400));

  const previousImage = story.image;
  const image = `/uploads/story-covers/${req.file.filename}`;
  try {
    await story.update({ image });
    await queueIndexJob("story", story.id, "upsert");
    await removeLocalCover(previousImage);
  } catch (error) {
    await removeLocalCover(image);
    throw error;
  }
  res.json({ message: "Story cover updated", story });
});

exports.recordView = catchAsync(async (req, res, next) => {
  const story = await Story.findOne({ where: { id: req.params.id, deleted_at: null } });
  if (!story) return next(new AppError("Story not found", 404));
  await story.increment("num_views");
  await story.reload();
  res.json({ num_views: story.num_views });
});

exports.recordRead = catchAsync(async (req, res, next) => {
  const story = await Story.findOne({ where: { id: req.params.id, deleted_at: null } });
  if (!story) return next(new AppError("Story not found", 404));

  const metricDate = new Date().toISOString().slice(0, 10);
  await sequelize.query(`
    INSERT INTO story_daily_metric (story_id, metric_date, read_count, created_at, updated_at)
    VALUES (:storyId, :metricDate, 1, NOW(), NOW())
    ON DUPLICATE KEY UPDATE read_count = read_count + 1, updated_at = NOW()
  `, { replacements: { storyId: story.id, metricDate } });
  res.status(202).json({ recorded: true, metricDate });
});

const rankingStoryInclude = [typeInclude(), statusInclude()];

const serializeRanking = (story, metricValue, metricLabel) => ({
  ...story.toJSON(),
  metricValue: Number(metricValue || 0),
  metricLabel,
});

exports.getRankings = catchAsync(async (req, res) => {
  const limit = Math.min(20, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const common = {
    where: { deleted_at: null },
    attributes: { include: rankingMetadata },
    include: rankingStoryInclude,
    distinct: true,
    limit,
  };

  const [newlyPublished, favorites, rating, weeklyRows] = await Promise.all([
    Story.findAll({
      ...common,
      where: {
        deleted_at: null,
        [Op.and]: [sequelize.where(latestPublishedChapterAtExpression, { [Op.ne]: null })],
      },
      order: [[latestPublishedChapterAtExpression, "DESC"], ["id", "DESC"]],
    }),
    Story.findAll({
      ...common,
      order: [["num_likes", "DESC"], ["num_views", "DESC"], ["id", "DESC"]],
    }),
    Story.findAll({
      ...common,
      order: [["rating", "DESC"], ["num_rates", "DESC"], ["num_views", "DESC"], ["id", "DESC"]],
    }),
    sequelize.query(`
      SELECT sdm.story_id AS storyId, SUM(sdm.read_count) AS readCount
      FROM story_daily_metric sdm
      INNER JOIN story s ON s.id = sdm.story_id AND s.deleted_at IS NULL
      WHERE sdm.metric_date >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
        AND sdm.metric_date <= CURDATE()
      GROUP BY sdm.story_id
      ORDER BY readCount DESC, sdm.story_id DESC
      LIMIT :limit
    `, {
      replacements: { limit },
      type: QueryTypes.SELECT,
    }),
  ]);

  const weeklyIds = weeklyRows.map((row) => Number(row.storyId));
  const weeklyStories = weeklyIds.length
    ? await Story.findAll({
      where: { id: { [Op.in]: weeklyIds }, deleted_at: null },
      attributes: { include: rankingMetadata },
      include: rankingStoryInclude,
    })
    : [];
  const weeklyById = new Map(weeklyStories.map((story) => [story.id, story]));

  res.json({
    newlyPublished: newlyPublished.map((story) => serializeRanking(
      story,
      story.get("latestPublishedChapterAt") ? new Date(story.get("latestPublishedChapterAt")).getTime() : 0,
      "Chương mới",
    )),
    weeklyReads: weeklyRows
      .map((row) => weeklyById.get(Number(row.storyId)))
      .filter(Boolean)
      .map((story) => serializeRanking(
        story,
        weeklyRows.find((row) => Number(row.storyId) === story.id)?.readCount,
        "lượt đọc",
      )),
    favorites: favorites.map((story) => serializeRanking(story, story.num_likes, "lượt yêu thích")),
    rating: rating.map((story) => serializeRanking(story, story.rating, "điểm")),
  });
});

exports.deleteStory = catchAsync(async (req, res, next) => {
  const story = await Story.findOne({ where: { id: req.params.id, deleted_at: null } });
  if (!story) return next(new AppError("Story not found", 404));
  if (!ensureOwner(story, req.user, next)) return;
  await sequelize.transaction(async (transaction) => {
    await story.destroy({ transaction });
    await queueIndexJob("story", story.id, "delete", transaction);
  });
  res.json({ message: "Story deleted successfully" });
});

exports.searchStories = catchAsync(async (req, res, next) => {
  const keyword = cleanText(req.query.tukhoa);
  if (!keyword) return next(new AppError("Search keyword is required", 400));
  const stories = await Story.findAll({
    where: {
      deleted_at: null,
      [Op.or]: [
        { storyname: { [Op.like]: `%${keyword}%` } },
        { author: { [Op.like]: `%${keyword}%` } },
      ],
    },
    attributes: ["id", "storyname", "author"],
    limit: 50,
  });
  res.json(stories);
});
