const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const AiChatSession = sequelize.define("AiChatSession", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "user", key: "id" } },
  title: { type: DataTypes.STRING(160), allowNull: false, defaultValue: "Cuộc trò chuyện mới" },
  deleted_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: "ai_chat_session",
  timestamps: true,
  createdAt: "created_at",
  updatedAt: "updated_at",
  indexes: [{ fields: ["user_id", "updated_at"], name: "idx_ai_session_user_updated" }],
});

module.exports = AiChatSession;
