const { DataTypes } = require("sequelize");
const sequelize = require("../config/database.js");

const Favorites = sequelize.define("Favorites", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  user_id: { type: DataTypes.INTEGER, references: { model: "user", key: "id" } },
  story_id: { type: DataTypes.INTEGER, references: { model: "story", key: "id" } },
  deleted_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: "favorites",
  timestamps: true,
  createdAt: "created_at",
  updatedAt: false,
  indexes: [{ unique: true, fields: ["user_id", "story_id"], name: "uq_favorite_user_story" }],
});

module.exports =  Favorites;
