const { DataTypes } = require("sequelize");
const sequelize = require("../src/config/database");

async function tableExists(name) {
  return (await sequelize.getQueryInterface().showAllTables())
    .map((table) => (typeof table === "string" ? table : table.tableName))
    .includes(name);
}

async function columnExists(tableName, columnName) {
  const description = await sequelize.getQueryInterface().describeTable(tableName);
  return Boolean(description[columnName]);
}

async function indexExists(tableName, indexName) {
  return (await sequelize.getQueryInterface().showIndex(tableName)).some((index) => index.name === indexName);
}

async function main() {
  await sequelize.authenticate();
  const query = sequelize.getQueryInterface();

  if (!(await tableExists("ai_chat_session"))) {
    await query.createTable("ai_chat_session", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "user", key: "id" }, onDelete: "CASCADE" },
      title: { type: DataTypes.STRING(160), allowNull: false, defaultValue: "Cuộc trò chuyện mới" },
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false },
      deleted_at: { type: DataTypes.DATE, allowNull: true },
    });
    await query.addIndex("ai_chat_session", ["user_id", "updated_at"], { name: "idx_ai_session_user_updated" });
  }

  if (!(await tableExists("ai_chat_message"))) {
    await query.createTable("ai_chat_message", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      session_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "ai_chat_session", key: "id" }, onDelete: "CASCADE" },
      role: { type: DataTypes.ENUM("user", "assistant"), allowNull: false },
      content: { type: DataTypes.TEXT("long"), allowNull: false },
      sources: { type: DataTypes.JSON, allowNull: true },
      model: { type: DataTypes.STRING(100), allowNull: true },
      token_usage: { type: DataTypes.JSON, allowNull: true },
      latency_ms: { type: DataTypes.INTEGER, allowNull: true },
      request_id: { type: DataTypes.STRING(64), allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
    });
    await query.addIndex("ai_chat_message", ["session_id", "created_at"], { name: "idx_ai_message_session_created" });
    await query.addIndex("ai_chat_message", ["session_id", "request_id", "role"], {
      name: "uq_ai_message_session_request_role",
      unique: true,
    });
  } else {
    if (!(await columnExists("ai_chat_message", "request_id"))) {
      await query.addColumn("ai_chat_message", "request_id", { type: DataTypes.STRING(64), allowNull: true });
    }
    if (!(await indexExists("ai_chat_message", "uq_ai_message_session_request_role"))) {
      await query.addIndex("ai_chat_message", ["session_id", "request_id", "role"], {
        name: "uq_ai_message_session_request_role",
        unique: true,
      });
    }
  }

  if (!(await tableExists("ai_index_job"))) {
    await query.createTable("ai_index_job", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      entity_type: { type: DataTypes.ENUM("story", "chapter"), allowNull: false },
      entity_id: { type: DataTypes.INTEGER, allowNull: false },
      action: { type: DataTypes.ENUM("upsert", "delete"), allowNull: false },
      status: { type: DataTypes.ENUM("pending", "processing", "completed", "failed"), allowNull: false, defaultValue: "pending" },
      attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      last_error: { type: DataTypes.TEXT, allowNull: true },
      processed_at: { type: DataTypes.DATE, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false },
      updated_at: { type: DataTypes.DATE, allowNull: false },
    });
    await query.addIndex("ai_index_job", ["status", "created_at"], { name: "idx_ai_job_status_created" });
    await query.addIndex("ai_index_job", ["entity_type", "entity_id"], { name: "idx_ai_job_entity" });
  }
  console.log("AI database upgrade completed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => sequelize.close());
