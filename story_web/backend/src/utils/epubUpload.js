const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");

const uploadDir = path.join(__dirname, "..", "uploads", "book-imports");
fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, callback) => callback(null, uploadDir),
    filename: (req, file, callback) => callback(null, `${Date.now()}-${crypto.randomUUID()}.book`),
  }),
  limits: { fileSize: 250 * 1024 * 1024, files: 1 },
}).single("epub");

const runEpubUpload = (req, res) => new Promise((resolve, reject) => {
  upload(req, res, (error) => (error ? reject(error) : resolve()));
});

module.exports = { runEpubUpload, runBookUpload: runEpubUpload, uploadDir };
