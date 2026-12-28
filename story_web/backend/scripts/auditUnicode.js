const fs = require("fs");
const path = require("path");
const sequelize = require("../src/config/database");
const { analyzeText } = require("../src/utils/textNormalization");
const { specifications } = require("./unicodeLibrary");

const reportDir = path.join(__dirname, "reports");

async function collectAudit() {
  const safe = [];
  const ambiguous = [];
  for (const specification of specifications) {
    const records = await specification.model.findAll({ paranoid: false });
    for (const record of records) {
      for (const field of specification.fields) {
        const result = analyzeText(record[field]);
        if (!result.changed && !result.ambiguous) continue;
        const item = {
          table: specification.name,
          id: record.id,
          field,
          before: record[field],
          suggested: result.safeValue,
          beforeScore: result.beforeScore,
          afterScore: result.afterScore,
        };
        if (result.ambiguous) ambiguous.push(item);
        else safe.push(item);
      }
    }
  }
  return { createdAt: new Date().toISOString(), safe, ambiguous };
}

async function main() {
  await sequelize.authenticate();
  fs.mkdirSync(reportDir, { recursive: true });
  const report = await collectAudit();
  const output = path.join(reportDir, `unicode-audit-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(output, JSON.stringify(report, null, 2), "utf8");
  console.log(`Unicode audit: ${report.safe.length} safe changes, ${report.ambiguous.length} ambiguous fields.`);
  console.log(`Report: ${output}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  }).finally(() => sequelize.close());
}

module.exports = { collectAudit };
