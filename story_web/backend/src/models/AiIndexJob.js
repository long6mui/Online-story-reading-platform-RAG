const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const AiIndexJob = sequelize.define("AiIndexJob", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  entity_type: { type: DataTypes.ENUM("story", "chapter"), allowNull: false },
  entity_id: { type: DataTypes.INTEGER, allowNull: false },
  action: { type: DataTypes.ENUM("upsert", "delete"), allowNull: false },
  status: { type: DataTypes.ENUM("pending", "processing", "completed", "failed"), allowNull: false, defaultValue: "pending" },
  attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  last_error: { type: DataTypes.TEXT, allowNull: true },
  processed_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: "ai_index_job",
  timestamps: true,
  createdAt: "created_at",
  updatedAt: "updated_at",
  indexes: [
    { fields: ["status", "created_at"], name: "idx_ai_job_status_created" },
    { fields: ["entity_type", "entity_id"], name: "idx_ai_job_entity" },
  ],
});

module.exports = AiIndexJob;
