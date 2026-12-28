const ollama = require("./ollamaClient");

let inFlight = null;
let lastReadyAt = 0;
const READY_TTL_MS = 15 * 60 * 1000;

const warmupChatModel = async ({ force = false } = {}) => {
  if (!force && lastReadyAt && Date.now() - lastReadyAt < READY_TTL_MS) {
    return { ready: true, cached: true, readyAt: new Date(lastReadyAt).toISOString() };
  }
  if (inFlight) return inFlight;

  inFlight = (async () => {
    const startedAt = Date.now();
    await ollama.assertRequiredModels();
    await ollama.warmChatModel();
    lastReadyAt = Date.now();
    return {
      ready: true,
      cached: false,
      durationMs: lastReadyAt - startedAt,
      readyAt: new Date(lastReadyAt).toISOString(),
    };
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
};

module.exports = { warmupChatModel };
