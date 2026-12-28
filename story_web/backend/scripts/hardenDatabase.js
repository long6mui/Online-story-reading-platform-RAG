const sequelize = require("../src/config/database");

const constraints = [
  { table: "chapter", fields: ["story_id", "chapternum"], name: "uq_chapter_story_num" },
  { table: "reading_his", fields: ["user_id", "chapter_id"], name: "uq_history_user_chapter" },
  { table: "type", fields: ["story_id", "story_type"], name: "uq_type_story_name" },
  { table: "ratings", fields: ["user_id", "story_id"], name: "uq_rating_user_story" },
  { table: "favorites", fields: ["user_id", "story_id"], name: "uq_favorite_user_story" },
];

async function findDuplicates({ table, fields }) {
  const columns = fields.map((field) => `\`${field}\``).join(", ");
  const notNull = fields.map((field) => `\`${field}\` IS NOT NULL`).join(" AND ");
  const [rows] = await sequelize.query(
    `SELECT ${columns}, COUNT(*) AS duplicate_count FROM \`${table}\` WHERE ${notNull} GROUP BY ${columns} HAVING COUNT(*) > 1 LIMIT 10`,
  );
  return rows;
}

async function indexExists(table, name) {
  const [rows] = await sequelize.query(`SHOW INDEX FROM \`${table}\` WHERE Key_name = :name`, {
    replacements: { name },
  });
  return rows.length > 0;
}

async function main() {
  await sequelize.authenticate();
  const duplicateReports = [];

  for (const constraint of constraints) {
    const duplicates = await findDuplicates(constraint);
    if (duplicates.length) duplicateReports.push({ ...constraint, duplicates });
  }

  if (duplicateReports.length) {
    for (const report of duplicateReports) {
      console.error(`Duplicate data in ${report.table} for (${report.fields.join(", ")}):`);
      console.error(report.duplicates);
    }
    throw new Error("Database hardening stopped. Resolve duplicate data and run the command again.");
  }

  const queryInterface = sequelize.getQueryInterface();
  for (const constraint of constraints) {
    if (await indexExists(constraint.table, constraint.name)) {
      console.log(`Index already exists: ${constraint.name}`);
      continue;
    }
    await queryInterface.addIndex(constraint.table, constraint.fields, {
      unique: true,
      name: constraint.name,
    });
    console.log(`Created index: ${constraint.name}`);
  }
  console.log("Database hardening completed.");
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
