const path = require("path");
const { inspectBook } = require("../src/services/imports/epubParser");

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: npm run epub:inspect -- <file.epub|txt|7z>");
  const parsed = await inspectBook(path.resolve(file));
  console.log(JSON.stringify(parsed.preview, null, 2));
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
