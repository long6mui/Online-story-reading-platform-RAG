const express = require("express");
const chapterController = require("../controllers/chapterController");
const { authenticate, requireRole } = require("../middlewares/authMiddleware");

const router = express.Router();
router.get("/story/:storyId", chapterController.getChaptersByStoryId);
router.get("/story/:storyId/chapter/:chapternum", chapterController.getChapterByNumber);
router.post("/", authenticate, requireRole("admin", "author"), chapterController.createChapter);
router.put("/story/:storyId/chapter/:chapternum", authenticate, requireRole("admin", "author"), chapterController.updateChapter);
router.delete("/story/:storyId/chapter/:chapternum", authenticate, requireRole("admin", "author"), chapterController.deleteChapter);

module.exports = router;
