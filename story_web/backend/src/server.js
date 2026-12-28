const sequelize = require("./config/database");
const app = require("./app");

const PORT = process.env.PORT || 5000;

async function start() {
  try {
    await sequelize.authenticate();
    const server = app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
    server.on("error", (error) => {
      if (error.code === "EADDRINUSE") {
        console.error(`Port ${PORT} is already in use. Stop the existing backend process or use a different PORT.`);
        console.error(`PowerShell: Get-NetTCPConnection -LocalPort ${PORT} | Select-Object OwningProcess`);
        return;
      }
      console.error("Server failed:", error.message);
    });
    console.log("Database connected successfully.");
  } catch (error) {
    const host = process.env.DB_HOST || "127.0.0.1";
    const port = process.env.DB_PORT || "3306";
    const database = process.env.DB_NAME || "(missing DB_NAME)";
    console.error(`Database connection failed at ${host}:${port}/${database}:`, error.message || error.name);
    if (error.name === "SequelizeConnectionRefusedError" || error.original?.code === "ECONNREFUSED") {
      console.error("MariaDB/MySQL is not accepting connections. Start MySQL in XAMPP, then restart the backend.");
    }
    process.exitCode = 1;
  }
}

start();
