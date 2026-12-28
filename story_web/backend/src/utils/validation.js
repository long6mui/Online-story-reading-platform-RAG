const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_ROLES = ["user", "author", "admin"];
const VALID_STATUSES = ["Đang cập nhật", "Hoàn thành", "Tạm ngưng"];
const { normalizeImportedText } = require("./textNormalization");

const text = (value) => (typeof value === "string" ? normalizeImportedText(value).trim() : "");

exports.validateRegistration = ({ username, email, password } = {}) => {
  if (text(username).length < 2 || text(username).length > 100) return "Username must contain 2-100 characters";
  if (!EMAIL_PATTERN.test(text(email))) return "Invalid email address";
  if (typeof password !== "string" || password.length < 8 || password.length > 72) return "Password must contain 8-72 characters";
  return null;
};

exports.validateLogin = ({ email, password } = {}) => {
  if (!EMAIL_PATTERN.test(text(email)) || typeof password !== "string" || !password) return "Email and password are required";
  return null;
};

exports.validateStory = ({ storyname, author, content, types } = {}, partial = false) => {
  if ((!partial || storyname !== undefined) && (!text(storyname) || text(storyname).length > 255)) return "Invalid story name";
  if ((!partial || author !== undefined) && (!text(author) || text(author).length > 255)) return "Invalid author";
  if ((!partial || content !== undefined) && !text(content)) return "Story content is required";
  if (types !== undefined) {
    if (!Array.isArray(types) || types.length === 0) return "At least one story type is required";
    if (types.some((type) => !text(type) || text(type).length > 100)) return "Invalid story type";
  }
  return null;
};

exports.validateChapter = ({ story_id, chaptername, content } = {}, requireStoryId = false) => {
  if (requireStoryId && (!Number.isInteger(Number(story_id)) || Number(story_id) < 1)) return "Valid story_id is required";
  if (!text(chaptername) || text(chaptername).length > 255) return "Invalid chapter name";
  if (!text(content)) return "Chapter content is required";
  return null;
};

exports.validateRole = (role) => VALID_ROLES.includes(role);
exports.validateStatus = (status) => VALID_STATUSES.includes(status);
exports.validatePassword = (password) => (
  typeof password === "string" && password.length >= 8 && password.length <= 72
    ? null
    : "Password must contain 8-72 characters"
);
exports.validateComment = (content) => {
  const value = text(content);
  if (!value || value.length > 1000) return "Comment must contain 1-1000 characters";
  if (/<[^>]*>/.test(value)) return "HTML is not allowed in comments";
  return null;
};
exports.cleanText = text;
