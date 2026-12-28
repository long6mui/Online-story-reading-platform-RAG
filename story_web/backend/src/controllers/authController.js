const { User } = require("../models");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/AppError");
const safeUser = require("../utils/userResponse");
const { validateRegistration, validateLogin, cleanText } = require("../utils/validation");

exports.Register = catchAsync(async (req, res, next) => {
  const validationError = validateRegistration(req.body);
  if (validationError) return next(new AppError(validationError, 400));

  const email = cleanText(req.body.email).toLowerCase();
  const existingUser = await User.findOne({ where: { email } });
  if (existingUser) return next(new AppError("Email already exists", 400));

  const password = await bcrypt.hash(req.body.password, 10);
  await User.create({ username: cleanText(req.body.username), email, password });
  res.status(201).json({ message: "Registration successful" });
});

exports.Login = catchAsync(async (req, res, next) => {
  const validationError = validateLogin(req.body);
  if (validationError) return next(new AppError(validationError, 400));

  const user = await User.findOne({
    where: { email: cleanText(req.body.email).toLowerCase(), deleted_at: null },
  });
  if (!user || !(await bcrypt.compare(req.body.password, user.password))) {
    return next(new AppError("Invalid email or password", 400));
  }
  if (!process.env.JWT_SECRET) return next(new AppError("JWT_SECRET is not configured", 500));

  const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "1h",
  });
  res.status(200).json({ message: "Login successful", user: safeUser(user), token });
});
