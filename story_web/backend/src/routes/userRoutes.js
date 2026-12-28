const express = require("express");
const userController = require("../controllers/userController");
const favoriteController = require("../controllers/favoriteController");
const { authenticate, requireRole } = require("../middlewares/authMiddleware");

const router = express.Router();
router.use(authenticate);
router.get("/me", userController.getMe);
router.put("/me", userController.updateMe);
router.put("/me/password", userController.changePassword);
router.get("/me/favorites", favoriteController.getMyFavorites);
router.get("/", requireRole("admin"), userController.getAllUsers);
router.get("/stats", requireRole("admin"), userController.getStats);
router.put("/:userId/role", requireRole("admin"), userController.updateUserRole);
router.post("/:userId/reset-password", requireRole("admin"), userController.resetPassword);
router.delete("/:userId", requireRole("admin"), userController.deleteUser);

module.exports = router;
