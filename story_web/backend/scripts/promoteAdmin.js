const sequelize = require("../src/config/database");
const User = require("../src/models/User");

async function main() {
  const email = String(process.argv[2] || "").trim().toLowerCase();
  if (!email) throw new Error("Usage: npm run promote-admin -- email@example.com");

  const user = await User.findOne({ where: { email, deleted_at: null } });
  if (!user) throw new Error(`User not found: ${email}`);
  await user.update({ role: "admin" });
  console.log(`Promoted ${email} to admin.`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
