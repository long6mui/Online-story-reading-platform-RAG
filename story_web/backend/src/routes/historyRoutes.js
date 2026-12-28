const express = require("express");
const historyController = require("../controllers/historyController");
const { authenticate } = require("../middlewares/authMiddleware");

const router = express.Router();
router.use(authenticate);
router.post("/", historyController.addReadingHistory);
router.get("/", historyController.getReadingHistory);
router.get("/story/:storyId", historyController.getStoryReadingHistory);
router.delete("/:chapterId", historyController.deleteReadingHistory);

module.exports = router;
