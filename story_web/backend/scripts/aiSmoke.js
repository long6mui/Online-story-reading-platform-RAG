const qdrant = require("../src/services/ai/qdrantClient");
const ollama = require("../src/services/ai/ollamaClient");
const { stablePointId } = require("../src/services/ai/text");

async function main() {
  await ollama.assertRequiredModels();
  await qdrant.setupCollection();
  const [vector] = await ollama.embedDocuments(["Kiểm tra kết nối AI RAG local cho kho truyện."], { keepAlive: "5m" });
  const id = stablePointId("smoke-test-local");
  await qdrant.upsertPoints([{
    id,
    vector,
    payload: { sourceType: "smoke-test", storyId: -1, text: "AI local smoke test" },
  }]);
  const queryVector = await ollama.embedQuery("kiểm tra AI RAG local");
  const results = await qdrant.searchPoints(queryVector, {
    limit: 1,
    filter: { must: [{ key: "sourceType", match: { value: "smoke-test" } }] },
  });
  await qdrant.deleteByFilter({ must: [{ key: "sourceType", match: { value: "smoke-test" } }] });
  if (!results.length) throw new Error("Qdrant smoke search returned no result");

  let streamed = "";
  const chat = await ollama.chatStream([
    { role: "system", content: "Trả lời ngắn gọn bằng tiếng Việt." },
    { role: "user", content: "Trả lời đúng một từ: sẵn-sàng" },
  ], { onDelta: (text) => { streamed += text; } });
  if (!streamed || !chat.message?.content) throw new Error("Ollama streaming chat returned no content");
  console.log("Ollama streaming chat, embeddings and Qdrant smoke test passed.");
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
