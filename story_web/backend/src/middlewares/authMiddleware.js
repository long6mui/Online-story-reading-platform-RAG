const jwt = require("jsonwebtoken");
const { User } = require("../models");
const AppError = require("../utils/AppError");
const catchAsync = require("../utils/catchAsync");

exports.authenticate = catchAsync(async (req, res, next) => {
  const authorization = req.headers.authorization || "";
  const [scheme, token] = authorization.split(" ");

  if (scheme !== "Bearer" || !token) {
    return next(new AppError("Authentication required", 401));
  }
  if (!process.env.JWT_SECRET) {
    return next(new AppError("JWT_SECRET is not configured", 500));
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return next(new AppError("Invalid or expired token", 401));
  }

  const user = await User.findOne({
    where: { id: payload.id, deleted_at: null },
    attributes: { exclude: ["password"] },
  });
  if (!user) return next(new AppError("User no longer exists", 401));

  req.user = user;
  if (user.must_change_password && req.originalUrl !== "/api/users/me/password") {
    return next(new AppError("You must change your temporary password", 403, "PASSWORD_CHANGE_REQUIRED"));
  }
  next();
});

exports.requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new AppError("You do not have permission for this action", 403));
  }
  next();
};
