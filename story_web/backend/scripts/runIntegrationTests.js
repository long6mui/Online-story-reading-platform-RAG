const { spawnSync } = require("child_process");
const mysql = require("mysql2/promise");
require("dotenv").config();

async function main() {
  const baseName = process.env.DB_NAME || "story";
  const testDatabase = baseName.endsWith("_test") ? baseName : `${baseName}_test`;
  if (!/^[a-zA-Z0-9_]+_test$/.test(testDatabase)) throw new Error("Unsafe test database name");
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  });
  await connection.query(`CREATE DATABASE IF NOT EXISTS \`${testDatabase}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await connection.end();
  const result = spawnSync(process.execPath, ["--test", "test/integration.test.js"], {
    stdio: "inherit",
    env: { ...process.env, DB_NAME: testDatabase, RUN_DB_TESTS: "true" },
  });
  process.exitCode = result.status || 0;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
