const express = require("express");
const commentController = require("../controllers/commentController");
const { authenticate, requireRole } = require("../middlewares/authMiddleware");

const router = express.Router();
router.get("/manage", authenticate, requireRole("admin"), commentController.getManagedComments);
router.delete("/:commentId", authenticate, commentController.deleteComment);

module.exports = router;
