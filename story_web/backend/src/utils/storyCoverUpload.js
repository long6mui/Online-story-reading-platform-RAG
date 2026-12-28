const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");

const uploadDir = path.join(__dirname, "..", "uploads", "story-covers");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const allowed = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, callback) => callback(null, uploadDir),
    filename: (req, file, callback) => callback(null, `${Date.now()}-${crypto.randomUUID()}${allowed.get(file.mimetype)}`),
  }),
  fileFilter: (req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const expected = allowed.get(file.mimetype);
    const validExtension = file.mimetype === "image/jpeg"
      ? [".jpg", ".jpeg"].includes(extension)
      : extension === expected;
    callback(expected && validExtension ? null : new Error("Only JPEG, PNG and WebP images are accepted"), Boolean(expected && validExtension));
  },
  limits: { fileSize: 5 * 1024 * 1024 },
}).single("cover");

const runCoverUpload = (req, res) => new Promise((resolve, reject) => {
  upload(req, res, (error) => (error ? reject(error) : resolve()));
});

const removeLocalCover = async (imagePath) => {
  if (!String(imagePath || "").startsWith("/uploads/story-covers/")) return;
  const target = path.resolve(path.join(__dirname, "..", String(imagePath).replace(/^\//, "")));
  if (!target.startsWith(path.resolve(uploadDir) + path.sep)) return;
  await fs.promises.unlink(target).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
};

module.exports = { runCoverUpload, removeLocalCover };
