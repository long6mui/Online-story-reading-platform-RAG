const fs = require("fs");
const path = require("path");
const { DataTypes } = require("sequelize");
const sequelize = require("../src/config/database");

async function indexExists(table, name) {
  const [rows] = await sequelize.query(`SHOW INDEX FROM \`${table}\` WHERE Key_name = :name`, {
    replacements: { name },
  });
  return rows.length > 0;
}

async function main() {
  await sequelize.authenticate();
  const [duplicates] = await sequelize.query(
    "SELECT story_id, COUNT(*) duplicate_count FROM status GROUP BY story_id HAVING COUNT(*) > 1 LIMIT 20",
  );
  if (duplicates.length) {
    console.error("Duplicate active statuses found:", duplicates);
    throw new Error("Product upgrade stopped. Resolve duplicate story statuses first.");
  }

  const [summary] = await sequelize.query(
    "SELECT (SELECT COUNT(*) FROM story) stories, (SELECT COUNT(*) FROM status) statuses, (SELECT COUNT(*) FROM comment) comments, (SELECT COUNT(*) FROM user) users",
  );
  const backupDir = path.join(__dirname, "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const backupPath = path.join(backupDir, `product-upgrade-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(backupPath, JSON.stringify({ createdAt: new Date().toISOString(), database: process.env.DB_NAME, summary: summary[0] }, null, 2));
  console.log(`Pre-upgrade summary saved: ${backupPath}`);

  const queryInterface = sequelize.getQueryInterface();
  const userColumns = await queryInterface.describeTable("user");
  if (!userColumns.must_change_password) {
    await queryInterface.addColumn("user", "must_change_password", {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    console.log("Added user.must_change_password");
  }

  if (!(await indexExists("status", "uq_status_story"))) {
    await queryInterface.addIndex("status", ["story_id"], { unique: true, name: "uq_status_story" });
    console.log("Created index: uq_status_story");
  }
  if (!(await indexExists("comment", "idx_comment_story_created"))) {
    await queryInterface.addIndex("comment", ["story_id", "created_at"], { name: "idx_comment_story_created" });
    console.log("Created index: idx_comment_story_created");
  }

  await sequelize.query(
    "UPDATE status st JOIN story s ON s.id = st.story_id SET st.deleted_at = NULL, st.story_status = COALESCE(NULLIF(st.story_status, ''), 'Đang cập nhật') WHERE s.deleted_at IS NULL",
  );
  const [, metadata] = await sequelize.query(
    "INSERT INTO status (story_id, story_status, created_at, deleted_at) SELECT s.id, 'Đang cập nhật', NOW(), NULL FROM story s LEFT JOIN status st ON st.story_id = s.id WHERE s.deleted_at IS NULL AND st.id IS NULL",
  );
  console.log(`Backfilled story statuses: ${metadata?.affectedRows || 0}`);
  console.log("Product database upgrade completed.");
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
