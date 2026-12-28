const qdrant = require("../src/services/ai/qdrantClient");
const ollama = require("../src/services/ai/ollamaClient");

Promise.allSettled([ollama.assertRequiredModels(), qdrant.setupCollection()])
  .then(([ollamaResult, qdrantResult]) => {
    if (ollamaResult.status === "fulfilled") {
      console.log(`Ollama ready: ${ollamaResult.value.chatModel}, ${ollamaResult.value.embeddingModel}`);
    } else {
      console.error(`Ollama: ${ollamaResult.reason.message}`);
    }
    if (qdrantResult.status === "fulfilled") {
      console.log(`Qdrant collection ready: ${qdrant.collection()}`);
    } else {
      console.error(`Qdrant: ${qdrantResult.reason.message}`);
    }
    if (ollamaResult.status === "rejected" || qdrantResult.status === "rejected") {
      throw new Error("Local AI setup is incomplete.");
    }
  })
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
