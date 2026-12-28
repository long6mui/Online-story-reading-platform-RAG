const { DataTypes } = require("sequelize");
const sequelize = require("../config/database.js");

const Comment = sequelize.define("Comment", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  story_id: { type: DataTypes.INTEGER, references: { model: "story", key: "id" } },
  user_id: { type: DataTypes.INTEGER, references: { model: "user", key: "id" } },
  content: { type: DataTypes.TEXT, allowNull: false },
  deleted_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: "comment",
  timestamps: true,
  createdAt: "created_at",
  updatedAt: "updated_at",
  indexes: [{ fields: ["story_id", "created_at"], name: "idx_comment_story_created" }],
});

module.exports = Comment;
