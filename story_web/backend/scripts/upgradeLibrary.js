const fs = require("fs");
const path = require("path");
const { DataTypes } = require("sequelize");
const sequelize = require("../src/config/database");
const { repairFilename } = require("../src/utils/textNormalization");

const tableExists = async (name) => (await sequelize.getQueryInterface().showAllTables())
  .map((table) => (typeof table === "string" ? table : table.tableName))
  .includes(name);

const addColumnIfMissing = async (query, table, column, definition) => {
  const columns = await query.describeTable(table);
  if (!columns[column]) await query.addColumn(table, column, definition);
};

const addIndexIfMissing = async (query, table, fields, options) => {
  const indexes = await query.showIndex(table);
  if (!indexes.some((index) => index.name === options.name)) await query.addIndex(table, fields, options);
};

async function main() {
  await sequelize.authenticate();
  const query = sequelize.getQueryInterface();
  const backupDir = path.join(__dirname, "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const backupPath = path.join(backupDir, `library-upgrade-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  const [summary] = await sequelize.query("SELECT COUNT(*) stories FROM story");
  const [jobs] = await sequelize.query("SHOW TABLES LIKE 'story_import_job'")
    .then(async ([rows]) => (rows.length ? sequelize.query("SELECT * FROM story_import_job") : [[]]));
  fs.writeFileSync(backupPath, JSON.stringify({
    createdAt: new Date().toISOString(),
    summary: summary[0],
    importJobs: jobs,
  }, null, 2), "utf8");
  console.log(`Pre-upgrade summary saved: ${backupPath}`);

  if (!(await tableExists("story_daily_metric"))) {
    await query.createTable("story_daily_metric", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      story_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "story", key: "id" }, onDelete: "CASCADE" },
      metric_date: { type: DataTypes.DATEONLY, allowNull: false },
      read_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false },
    });
    await query.addIndex("story_daily_metric", ["story_id", "metric_date"], { unique: true, name: "uq_story_daily_metric" });
    await query.addIndex("story_daily_metric", ["metric_date", "read_count"], { name: "idx_story_daily_metric_date_reads" });
  }

  if (!(await tableExists("story_import_job"))) {
    await query.createTable("story_import_job", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "user", key: "id" }, onDelete: "CASCADE" },
      story_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: "story", key: "id" }, onDelete: "SET NULL" },
      mode: { type: DataTypes.ENUM("create", "append"), allowNull: false, defaultValue: "create" },
      status: { type: DataTypes.ENUM("inspecting", "preview", "pending", "processing", "completed", "failed", "cancelled", "rolled_back"), allowNull: false, defaultValue: "inspecting" },
      original_name: { type: DataTypes.STRING(255), allowNull: false },
      file_path: { type: DataTypes.STRING(500), allowNull: false },
      source_format: { type: DataTypes.STRING(20), allowNull: true },
      phase: { type: DataTypes.STRING(40), allowNull: false, defaultValue: "inspecting" },
      preview: { type: DataTypes.JSON, allowNull: true },
      options: { type: DataTypes.JSON, allowNull: true },
      result: { type: DataTypes.JSON, allowNull: true },
      total_chapters: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      parsed_chapters: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      processed_chapters: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      skipped_chapters: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      worker_id: { type: DataTypes.STRING(100), allowNull: true },
      heartbeat_at: { type: DataTypes.DATE, allowNull: true },
      started_at: { type: DataTypes.DATE, allowNull: true },
      attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      created_story: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      warnings: { type: DataTypes.JSON, allowNull: true },
      error_code: { type: DataTypes.STRING(100), allowNull: true },
      last_error: { type: DataTypes.TEXT, allowNull: true },
      processed_at: { type: DataTypes.DATE, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false },
    });
    await query.addIndex("story_import_job", ["user_id", "created_at"], { name: "idx_story_import_user_created" });
    await query.addIndex("story_import_job", ["status", "created_at"], { name: "idx_story_import_status_created" });
  }
  await query.changeColumn("story_import_job", "status", {
    type: DataTypes.ENUM("inspecting", "preview", "pending", "processing", "completed", "failed", "cancelled", "rolled_back"),
    allowNull: false,
    defaultValue: "inspecting",
  });
  await addColumnIfMissing(query, "story_import_job", "source_format", { type: DataTypes.STRING(20), allowNull: true });
  await addColumnIfMissing(query, "story_import_job", "phase", { type: DataTypes.STRING(40), allowNull: false, defaultValue: "inspecting" });
  await addColumnIfMissing(query, "story_import_job", "parsed_chapters", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 });
  await addColumnIfMissing(query, "story_import_job", "worker_id", { type: DataTypes.STRING(100), allowNull: true });
  await addColumnIfMissing(query, "story_import_job", "heartbeat_at", { type: DataTypes.DATE, allowNull: true });
  await addColumnIfMissing(query, "story_import_job", "started_at", { type: DataTypes.DATE, allowNull: true });
  await addColumnIfMissing(query, "story_import_job", "attempts", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 });
  await addColumnIfMissing(query, "story_import_job", "created_story", { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
  await addColumnIfMissing(query, "story_import_job", "warnings", { type: DataTypes.JSON, allowNull: true });
  await addColumnIfMissing(query, "story_import_job", "error_code", { type: DataTypes.STRING(100), allowNull: true });
  await addIndexIfMissing(query, "story_import_job", ["status", "heartbeat_at"], { name: "idx_story_import_status_heartbeat" });

  await addColumnIfMissing(query, "chapter", "import_job_id", {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: "story_import_job", key: "id" },
    onDelete: "SET NULL",
  });
  await addIndexIfMissing(query, "chapter", ["import_job_id"], { name: "idx_chapter_import_job" });

  const [currentJobs] = await sequelize.query("SELECT id, original_name, story_id, status FROM story_import_job");
  for (const job of currentJobs) {
    const repairedName = repairFilename(job.original_name);
    const recovery = Number(job.id) === 1 && Number(job.story_id) === 64 && !["completed", "rolled_back"].includes(job.status)
      ? ", created_story = 1, status = 'pending', phase = 'waiting', worker_id = NULL, heartbeat_at = NULL, last_error = NULL, error_code = NULL"
      : "";
    await sequelize.query(`UPDATE story_import_job SET original_name = :name${recovery} WHERE id = :id`, {
      replacements: { id: job.id, name: repairedName },
    });
  }
  console.log("Library database upgrade completed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => sequelize.close());
