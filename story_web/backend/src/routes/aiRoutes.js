const express = require("express");
const rateLimit = require("express-rate-limit");
const aiController = require("../controllers/aiController");
const { authenticate, requireRole } = require("../middlewares/authMiddleware");

const router = express.Router();
const messageLimit = rateLimit({
  windowMs: Number(process.env.AI_RATE_LIMIT_WINDOW_MS) || 10 * 60 * 1000,
  limit: Number(process.env.AI_RATE_LIMIT_MAX) || 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user.id),
  message: { message: "AI message rate limit exceeded" },
});

router.use(authenticate);
router.post("/warmup", aiController.warmup);
router.post("/sessions", aiController.createSession);
router.get("/sessions", aiController.getSessions);
router.get("/sessions/:id/messages", aiController.getMessages);
router.delete("/sessions/:id", aiController.deleteSession);
router.post("/sessions/:id/messages", messageLimit, aiController.sendMessage);
router.delete("/sessions/:id/messages/:requestId", aiController.cancelMessage);
router.get("/admin/index/status", requireRole("admin"), aiController.getIndexStatus);
router.post("/admin/index/rebuild", requireRole("admin"), aiController.rebuildIndex);

module.exports = router;
