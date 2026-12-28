const { DataTypes } = require("sequelize");
const sequelize = require("../config/database.js");

const Status = sequelize.define("Status", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  story_id: { type: DataTypes.INTEGER, references: { model: "story", key: "id" } },
  story_status: {
    type: DataTypes.ENUM("Đang cập nhật", "Hoàn thành", "Tạm ngưng"),
    allowNull: false,
    defaultValue: "Đang cập nhật",
  },
  deleted_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: "status",
  timestamps: true,
  createdAt: "created_at",
  updatedAt: false,
  indexes: [{ unique: true, fields: ["story_id"], name: "uq_status_story" }],
});

module.exports = Status;
