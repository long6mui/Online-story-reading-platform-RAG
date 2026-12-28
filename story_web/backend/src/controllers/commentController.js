const { Comment, Story, User } = require("../models");
const { Op } = require("sequelize");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/AppError");
const { validateComment, cleanText } = require("../utils/validation");

const userInclude = {
  model: User,
  as: "user",
  attributes: ["id", "username", "useravatar"],
};

const pagination = (query) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  return { page, limit, offset: (page - 1) * limit };
};

const response = (result, page, limit) => ({
  items: result.rows,
  pagination: { page, limit, total: result.count, totalPages: Math.ceil(result.count / limit) },
});

exports.getStoryComments = catchAsync(async (req, res, next) => {
  const story = await Story.findOne({ where: { id: req.params.id, deleted_at: null } });
  if (!story) return next(new AppError("Story not found", 404));
  const { page, limit, offset } = pagination(req.query);
  const result = await Comment.findAndCountAll({
    where: { story_id: story.id, deleted_at: null },
    include: [userInclude],
    order: [["created_at", "DESC"]],
    limit,
    offset,
  });
  res.json(response(result, page, limit));
});

exports.createComment = catchAsync(async (req, res, next) => {
  const validationError = validateComment(req.body.content);
  if (validationError) return next(new AppError(validationError, 400));
  const story = await Story.findOne({ where: { id: req.params.id, deleted_at: null } });
  if (!story) return next(new AppError("Story not found", 404));
  const created = await Comment.create({
    story_id: story.id,
    user_id: req.user.id,
    content: cleanText(req.body.content),
  });
  const comment = await Comment.findByPk(created.id, { include: [userInclude] });
  res.status(201).json(comment);
});

exports.deleteComment = catchAsync(async (req, res, next) => {
  const comment = await Comment.findOne({ where: { id: req.params.commentId, deleted_at: null } });
  if (!comment) return next(new AppError("Comment not found", 404));
  if (req.user.role !== "admin" && comment.user_id !== req.user.id) {
    return next(new AppError("You can only delete your own comments", 403));
  }
  await comment.update({ deleted_at: new Date() });
  res.json({ message: "Comment deleted" });
});

exports.getManagedComments = catchAsync(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const search = cleanText(req.query.search);
  const where = { deleted_at: null };
  if (search) where.content = { [Op.like]: `%${search}%` };
  const result = await Comment.findAndCountAll({
    where,
    include: [
      userInclude,
      { model: Story, as: "story", attributes: ["id", "storyname"], where: { deleted_at: null } },
    ],
    order: [["created_at", "DESC"]],
    limit,
    offset,
  });
  res.json(response(result, page, limit));
});
