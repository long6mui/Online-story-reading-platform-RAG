const { Sequelize } = require("sequelize");
const dotenv = require("dotenv");

dotenv.config(); // Load biến môi trường từ .env

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT) || 3306,
    dialect: "mysql",
    dialectOptions: { charset: "utf8mb4" },
    define: { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" },
    logging: false,
  }
);

module.exports = sequelize;
