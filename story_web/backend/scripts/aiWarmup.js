const ollama = require("../src/services/ai/ollamaClient");

async function main() {
  await ollama.assertRequiredModels();
  const startedAt = Date.now();
  await ollama.embedQuery("Gợi ý truyện tiên hiệp");
  let firstTokenAt = null;
  await ollama.chatStream([
    { role: "system", content: "Trả lời ngắn gọn bằng tiếng Việt." },
    { role: "user", content: "Xác nhận trợ lý đã sẵn sàng bằng một câu." },
  ], {
    onDelta: () => {
      if (!firstTokenAt) firstTokenAt = Date.now();
    },
  });
  console.log({
    ready: true,
    firstTokenMs: firstTokenAt ? firstTokenAt - startedAt : null,
    totalMs: Date.now() - startedAt,
  });
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
