const fs = require("fs");
const path = require("path");
const bcrypt = require("bcrypt");
const { Op } = require("sequelize");
const sequelize = require("../src/config/database");
const { User, Story } = require("../src/models");
const { queueIndexJob } = require("../src/services/ai/indexQueue");

const passwordText = process.env.BOOTSTRAP_PASSWORD;
if (!passwordText) {
  console.error("Set BOOTSTRAP_PASSWORD in .env before running db:bootstrap-main.");
  process.exit(1);
}
const accounts = [
  { email: "admin@gmail.com", username: "Quản Trị Viên", role: "admin" },
  { email: "author1@gmail.com", username: "Phi Thiên Ngư", role: "author" },
  { email: "author2@gmail.com", username: "Thiên Tàm Thổ Đậu", role: "author" },
  { email: "user@gmail.com", username: "Độc Giả", role: "user" },
];

async function main() {
  await sequelize.authenticate();
  const backupDir = path.join(__dirname, "backups");
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  const [users, stories] = await Promise.all([
    User.findAll({ paranoid: false, raw: true }),
    Story.findAll({ paranoid: false, attributes: ["id", "storyname", "uploader_id", "deleted_at"], raw: true }),
  ]);
  const backupPath = path.join(backupDir, `main-bootstrap-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(backupPath, JSON.stringify({ createdAt: new Date().toISOString(), users, stories }, null, 2), "utf8");
  console.log(`Main bootstrap backup saved: ${backupPath}`);

  const password = await bcrypt.hash(passwordText, 10);
  await sequelize.transaction(async (transaction) => {
    const mainUsers = {};
    for (const account of accounts) {
      const [user] = await User.findOrCreate({
        where: { email: account.email },
        defaults: { ...account, password, must_change_password: false, deleted_at: null },
        transaction,
      });
      await user.update({ ...account, password, must_change_password: false, deleted_at: null }, { transaction });
      mainUsers[account.email] = user;
    }

    await User.update(
      { deleted_at: new Date() },
      { where: { email: { [Op.notIn]: accounts.map((account) => account.email) } }, transaction },
    );
    const disposableStories = await Story.findAll({
      where: {
        deleted_at: null,
        [Op.or]: [
          { storyname: { [Op.like]: "Demo:%" } },
          { storyname: "a", author: "a", content: "a" },
        ],
      },
      transaction,
    });
    for (const story of disposableStories) {
      await story.update({ deleted_at: new Date() }, { transaction });
      await queueIndexJob("story", story.id, "delete", transaction);
    }

    const activeStories = await Story.findAll({
      where: { deleted_at: null },
      attributes: ["id"],
      order: [["id", "ASC"]],
      transaction,
    });
    for (let index = 0; index < activeStories.length; index += 1) {
      const owner = index % 2 === 0 ? mainUsers["author1@gmail.com"] : mainUsers["author2@gmail.com"];
      await activeStories[index].update({ uploader_id: owner.id }, { transaction });
    }
  });

  console.log("Main data ready. Password: value of BOOTSTRAP_PASSWORD in .env");
  console.log(accounts.map((account) => `${account.role}: ${account.email} (${account.username})`).join("\n"));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
