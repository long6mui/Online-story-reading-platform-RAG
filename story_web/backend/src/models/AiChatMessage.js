const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const AiChatMessage = sequelize.define("AiChatMessage", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  session_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "ai_chat_session", key: "id" } },
  role: { type: DataTypes.ENUM("user", "assistant"), allowNull: false },
  content: { type: DataTypes.TEXT("long"), allowNull: false },
  sources: { type: DataTypes.JSON, allowNull: true },
  model: { type: DataTypes.STRING(100), allowNull: true },
  token_usage: { type: DataTypes.JSON, allowNull: true },
  latency_ms: { type: DataTypes.INTEGER, allowNull: true },
  request_id: { type: DataTypes.STRING(64), allowNull: true },
}, {
  tableName: "ai_chat_message",
  timestamps: true,
  createdAt: "created_at",
  updatedAt: false,
  indexes: [
    { fields: ["session_id", "created_at"], name: "idx_ai_message_session_created" },
    { unique: true, fields: ["session_id", "request_id", "role"], name: "uq_ai_message_session_request_role" },
  ],
});

module.exports = AiChatMessage;
