const { User, Story, Chapter, ReadingHistory, Favorites, Ratings, Comment } = require("../models");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/AppError");
const safeUser = require("../utils/userResponse");
const { cleanText, validateRole, validatePassword } = require("../utils/validation");

const uploadDir = path.join(__dirname, "..", "uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
      const suffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      cb(null, suffix + path.extname(file.originalname).toLowerCase());
    },
  }),
  fileFilter: (req, file, cb) => {
    const allowedExtensions = /jpeg|jpg|png/;
    const valid = allowedExtensions.test(path.extname(file.originalname).toLowerCase())
      && allowedExtensions.test(file.mimetype);
    cb(valid ? null : new Error("Only jpeg, jpg and png images are accepted"), valid);
  },
  limits: { fileSize: 5 * 1024 * 1024 },
}).single("avatar");

const runUpload = (req, res) => new Promise((resolve, reject) => {
  upload(req, res, (error) => (error ? reject(error) : resolve()));
});

exports.getMe = catchAsync(async (req, res) => {
  res.json(safeUser(req.user));
});

exports.updateMe = catchAsync(async (req, res, next) => {
  try {
    await runUpload(req, res);
  } catch (error) {
    return next(new AppError(error.message, 400));
  }

  const username = cleanText(req.body.username);
  if (!username || username.length > 100) return next(new AppError("Invalid username", 400));

  await req.user.update({
    username,
    useravatar: req.file ? `/uploads/${req.file.filename}` : req.user.useravatar,
  });
  res.json({ message: "Account updated successfully", user: safeUser(req.user) });
});

exports.getStats = catchAsync(async (req, res) => {
  const [storyCount, chapterCount, userCount, authorCount, readingCount, favoriteCount, ratingCount, commentCount, topFavorites, topRated] = await Promise.all([
    Story.count({ where: { deleted_at: null } }),
    Chapter.count({ where: { deleted_at: null } }),
    User.count({ where: { deleted_at: null } }),
    User.count({ where: { deleted_at: null, role: "author" } }),
    ReadingHistory.count({ where: { deleted_at: null } }),
    Favorites.count({ where: { deleted_at: null } }),
    Ratings.count({ where: { deleted_at: null } }),
    Comment.count({ where: { deleted_at: null } }),
    Story.findAll({
      where: { deleted_at: null },
      attributes: ["id", "storyname", "num_likes"],
      order: [["num_likes", "DESC"]],
      limit: 5,
    }),
    Story.findAll({
      where: { deleted_at: null },
      attributes: ["id", "storyname", "rating", "num_rates"],
      order: [["rating", "DESC"], ["num_rates", "DESC"]],
      limit: 5,
    }),
  ]);
  res.json({
    storyCount,
    chapterCount,
    userCount,
    authorCount,
    readingCount,
    favoriteCount,
    ratingCount,
    commentCount,
    topFavorites,
    topRated,
  });
});

exports.getAllUsers = catchAsync(async (req, res) => {
  const users = await User.findAll({
    where: { deleted_at: null },
    attributes: ["id", "username", "email", "role", "useravatar", "must_change_password"],
    order: [["id", "ASC"]],
  });
  res.json(users);
});

exports.updateUserRole = catchAsync(async (req, res, next) => {
  const user = await User.findOne({ where: { id: req.params.userId, deleted_at: null } });
  if (!user) return next(new AppError("User not found", 404));
  if (!validateRole(req.body.role)) return next(new AppError("Invalid role", 400));
  if (user.role === "admin") return next(new AppError("Admin role cannot be changed here", 400));

  await user.update({ role: req.body.role });
  res.json(safeUser(user));
});

exports.deleteUser = catchAsync(async (req, res, next) => {
  const user = await User.findOne({ where: { id: req.params.userId, deleted_at: null } });
  if (!user) return next(new AppError("User not found", 404));
  if (user.role === "admin" || user.id === req.user.id) {
    return next(new AppError("Admin accounts cannot be deleted here", 400));
  }

  await user.destroy();
  res.json({ message: "User deleted successfully" });
});

exports.changePassword = catchAsync(async (req, res, next) => {
  const validationError = validatePassword(req.body.newPassword);
  if (validationError) return next(new AppError(validationError, 400));
  if (typeof req.body.currentPassword !== "string" || !req.body.currentPassword) {
    return next(new AppError("Current password is required", 400));
  }

  const user = await User.findOne({ where: { id: req.user.id, deleted_at: null } });
  if (!user || !(await bcrypt.compare(req.body.currentPassword, user.password))) {
    return next(new AppError("Current password is incorrect", 400));
  }
  const password = await bcrypt.hash(req.body.newPassword, 10);
  await user.update({ password, must_change_password: false });
  res.json({ message: "Password changed successfully", user: safeUser(user) });
});

exports.resetPassword = catchAsync(async (req, res, next) => {
  const user = await User.findOne({ where: { id: req.params.userId, deleted_at: null } });
  if (!user) return next(new AppError("User not found", 404));
  if (user.role === "admin") return next(new AppError("Admin passwords cannot be reset here", 400));

  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
  const temporaryPassword = Array.from(crypto.randomBytes(12), (byte) => alphabet[byte % alphabet.length]).join("");
  const password = await bcrypt.hash(temporaryPassword, 10);
  await user.update({ password, must_change_password: true });
  res.json({ message: "Temporary password created", temporaryPassword });
});
