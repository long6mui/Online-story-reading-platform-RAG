const { DataTypes } = require("sequelize");
const sequelize = require("../config/database.js");

const Ratings = sequelize.define("Ratings", {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  story_id: { type: DataTypes.INTEGER, references: { model: "story", key: "id" } },
  user_id: { type: DataTypes.INTEGER, references: { model: "user", key: "id" } },
  rating: { type: DataTypes.DOUBLE, allowNull: false },
  deleted_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: "ratings",
  timestamps: true,
  createdAt: "created_at",
  updatedAt: false,
  indexes: [{ unique: true, fields: ["user_id", "story_id"], name: "uq_rating_user_story" }],
});

module.exports =  Ratings;
