const { DataTypes } = require("sequelize");
const sequelize = require("../config/database.js");

const Chapter = sequelize.define("Chapter", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  story_id: { type: DataTypes.INTEGER, references: { model: "story", key: "id" } },
  chaptername: { type: DataTypes.STRING, allowNull: false },
  chapternum: { type: DataTypes.INTEGER, allowNull: false },
  content: { type: DataTypes.TEXT, allowNull: false },
  import_job_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: "story_import_job", key: "id" } },
  deleted_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: "chapter",
  timestamps: true,
  createdAt: "created_at",
  updatedAt: "updated_at",
  indexes: [
    { unique: true, fields: ["story_id", "chapternum"], name: "uq_chapter_story_num" },
    { fields: ["import_job_id"], name: "idx_chapter_import_job" },
  ],
});

module.exports = Chapter;
