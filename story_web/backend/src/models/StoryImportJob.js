const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const StoryImportJob = sequelize.define("StoryImportJob", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "user", key: "id" } },
  story_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: "story", key: "id" } },
  mode: { type: DataTypes.ENUM("create", "append"), allowNull: false, defaultValue: "create" },
  status: {
    type: DataTypes.ENUM("inspecting", "preview", "pending", "processing", "completed", "failed", "cancelled", "rolled_back"),
    allowNull: false,
    defaultValue: "inspecting",
  },
  original_name: { type: DataTypes.STRING(255), allowNull: false },
  file_path: { type: DataTypes.STRING(500), allowNull: false },
  source_format: { type: DataTypes.STRING(20), allowNull: true },
  phase: { type: DataTypes.STRING(40), allowNull: false, defaultValue: "inspecting" },
  preview: { type: DataTypes.JSON, allowNull: true },
  options: { type: DataTypes.JSON, allowNull: true },
  result: { type: DataTypes.JSON, allowNull: true },
  total_chapters: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  parsed_chapters: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  processed_chapters: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  skipped_chapters: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  worker_id: { type: DataTypes.STRING(100), allowNull: true },
  heartbeat_at: { type: DataTypes.DATE, allowNull: true },
  started_at: { type: DataTypes.DATE, allowNull: true },
  attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  created_story: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  warnings: { type: DataTypes.JSON, allowNull: true },
  error_code: { type: DataTypes.STRING(100), allowNull: true },
  last_error: { type: DataTypes.TEXT, allowNull: true },
  processed_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: "story_import_job",
  timestamps: true,
  createdAt: "created_at",
  updatedAt: "updated_at",
  indexes: [
    { fields: ["user_id", "created_at"], name: "idx_story_import_user_created" },
    { fields: ["status", "created_at"], name: "idx_story_import_status_created" },
    { fields: ["status", "heartbeat_at"], name: "idx_story_import_status_heartbeat" },
  ],
});

module.exports = StoryImportJob;
