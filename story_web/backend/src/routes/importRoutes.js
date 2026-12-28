const express = require("express");
const controller = require("../controllers/importController");
const { authenticate, requireRole } = require("../middlewares/authMiddleware");

const router = express.Router();
router.use(authenticate, requireRole("admin", "author"));
router.post("/epub/inspect", controller.inspectEpub);
router.get("/", controller.getJobs);
router.get("/:id", controller.getJob);
router.post("/:id/start", controller.startJob);
router.post("/:id/retry", controller.retryJob);
router.post("/:id/rollback", controller.rollbackJob);
router.delete("/:id", controller.deleteJob);

module.exports = router;
