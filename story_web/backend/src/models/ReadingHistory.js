const { DataTypes } = require("sequelize");
const sequelize = require("../config/database.js");

const ReadingHistory = sequelize.define("ReadingHistory", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  user_id: { type: DataTypes.INTEGER, references: { model: "user", key: "id" } },
  chapter_id: { type: DataTypes.INTEGER, references: { model: "chapter", key: "id" } },
  deleted_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: "reading_his",
  timestamps: true,
  createdAt: "created_at",
  updatedAt: false,
  indexes: [{ unique: true, fields: ["user_id", "chapter_id"], name: "uq_history_user_chapter" }],
});

module.exports =  ReadingHistory;
