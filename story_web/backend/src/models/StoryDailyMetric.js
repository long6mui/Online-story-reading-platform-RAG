const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const StoryDailyMetric = sequelize.define("StoryDailyMetric", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  story_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "story", key: "id" } },
  metric_date: { type: DataTypes.DATEONLY, allowNull: false },
  read_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
}, {
  tableName: "story_daily_metric",
  timestamps: true,
  createdAt: "created_at",
  updatedAt: "updated_at",
  indexes: [
    { unique: true, fields: ["story_id", "metric_date"], name: "uq_story_daily_metric" },
    { fields: ["metric_date", "read_count"], name: "idx_story_daily_metric_date_reads" },
  ],
});

module.exports = StoryDailyMetric;
