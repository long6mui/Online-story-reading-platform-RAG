const sequelize = require("../src/config/database");

const safeTables = [
  { table: "reading_his", fields: ["user_id", "chapter_id"] },
  { table: "favorites", fields: ["user_id", "story_id"] },
  { table: "ratings", fields: ["user_id", "story_id"] },
  { table: "type", fields: ["story_id", "story_type"] },
];

async function duplicateCount(table, fields) {
  const columns = fields.map((field) => `\`${field}\``).join(", ");
  const [rows] = await sequelize.query(
    `SELECT COUNT(*) AS groups_count FROM (SELECT ${columns} FROM \`${table}\` GROUP BY ${columns} HAVING COUNT(*) > 1) duplicate_groups`,
  );
  return Number(rows[0].groups_count);
}

async function main() {
  await sequelize.authenticate();
  const chapterDuplicates = await duplicateCount("chapter", ["story_id", "chapternum"]);
  if (chapterDuplicates) {
    throw new Error("Duplicate chapters require manual review because their content may differ. No data was changed.");
  }

  await sequelize.transaction(async (transaction) => {
    for (const { table, fields } of safeTables) {
      const conditions = fields.map((field) => `older.\`${field}\` <=> newer.\`${field}\``).join(" AND ");
      const [result, metadata] = await sequelize.query(
        `DELETE older FROM \`${table}\` older JOIN \`${table}\` newer ON ${conditions} AND older.id < newer.id`,
        { transaction },
      );
      const affectedRows = metadata?.affectedRows ?? result?.affectedRows ?? 0;
      console.log(`${table}: removed ${affectedRows} older duplicate row(s)`);
    }
  });
  console.log("Safe duplicate cleanup completed. The newest row in each duplicate group was kept.");
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
