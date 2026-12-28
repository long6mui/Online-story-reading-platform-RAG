const AppError = require("../../utils/AppError");
require("dotenv").config();

const baseUrl = () => String(process.env.OLLAMA_URL || "http://localhost:11434").replace(/\/$/, "");
const chatModel = () => process.env.OLLAMA_CHAT_MODEL || "qwen3:8b";
const embeddingModel = () => process.env.OLLAMA_EMBEDDING_MODEL || "qwen3-embedding:0.6b";
const queryInstruction = () => process.env.OLLAMA_QUERY_INSTRUCTION
  || "Biểu diễn câu hỏi này để truy xuất chính xác nội dung truyện liên quan:";
const requestTimeoutMs = () => Number(process.env.OLLAMA_REQUEST_TIMEOUT_MS) || 120000;
const signalWithTimeout = (signal, timeoutMs = requestTimeoutMs()) => (
  signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs)
);

const buildEmbedBody = (texts, keepAlive) => ({
  model: embeddingModel(),
  input: texts,
  truncate: true,
  dimensions: Number(process.env.AI_EMBEDDING_DIMENSIONS) || 1024,
  keep_alive: keepAlive,
});

const buildChatBody = (messages, tools, stream = false) => ({
  model: chatModel(),
  messages,
  tools,
  stream,
  think: false,
  keep_alive: process.env.OLLAMA_CHAT_KEEP_ALIVE || "30m",
  options: {
    temperature: Number(process.env.OLLAMA_TEMPERATURE) || 0.1,
    num_ctx: Number(process.env.OLLAMA_NUM_CTX) || 4096,
    num_predict: Math.min(1000, Number(process.env.AI_MAX_OUTPUT_TOKENS) || 500),
  },
});

const ollamaRequest = async (path, options = {}) => {
  let response;
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      ...options,
      signal: signalWithTimeout(options.signal),
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (error) {
    if (error.name === "AbortError" || error.name === "TimeoutError") {
      throw new AppError("Ollama request timed out or was cancelled", 504, "OLLAMA_TIMEOUT");
    }
    throw new AppError(`Cannot connect to Ollama at ${baseUrl()}`, 503, "OLLAMA_UNAVAILABLE");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new AppError(data.error || "Ollama request failed", 502, "OLLAMA_ERROR");
  }
  return data;
};

const listModels = async () => {
  const data = await ollamaRequest("/api/tags");
  return data.models || [];
};

const modelInstalled = async (name) => {
  const models = await listModels();
  const requested = String(name).toLowerCase();
  return models.some((model) => {
    const candidate = String(model.name || model.model || "").toLowerCase();
    return candidate === requested || candidate.split(":")[0] === requested.split(":")[0];
  });
};

const requiredModelsStatus = async () => {
  const models = await listModels();
  const names = models.map((model) => String(model.name || model.model || "").toLowerCase());
  const includes = (name) => names.some((candidate) => (
    candidate === String(name).toLowerCase()
    || candidate.split(":")[0] === String(name).toLowerCase().split(":")[0]
  ));
  return {
    connected: true,
    chatModel: chatModel(),
    embeddingModel: embeddingModel(),
    chatModelInstalled: includes(chatModel()),
    embeddingModelInstalled: includes(embeddingModel()),
    models: models.map((model) => model.name || model.model),
  };
};

const assertRequiredModels = async () => {
  const status = await requiredModelsStatus();
  const missing = [];
  if (!status.chatModelInstalled) missing.push(status.chatModel);
  if (!status.embeddingModelInstalled) missing.push(status.embeddingModel);
  if (missing.length) {
    throw new AppError(`Missing Ollama model(s): ${missing.join(", ")}. Run ollama pull for each model.`, 503, "OLLAMA_MODEL_MISSING");
  }
  return status;
};

const embed = async (texts, keepAlive = "10m", signal) => {
  if (!Array.isArray(texts) || !texts.length) return [];
  const data = await ollamaRequest("/api/embed", {
    method: "POST",
    body: buildEmbedBody(texts, keepAlive),
    signal,
  });
  return data.embeddings || [];
};

const embedDocuments = (texts, options = {}) => embed(texts, options.keepAlive || "30m", options.signal);
const embedQuery = (text, options = {}) => embed(
  [`${queryInstruction()}\n${String(text || "").trim()}`],
  options.keepAlive || "5m",
  options.signal,
).then((vectors) => vectors[0]);

const unloadModel = async (model) => {
  try {
    await ollamaRequest("/api/generate", {
      method: "POST",
      body: { model, prompt: "", keep_alive: 0, stream: false },
    });
  } catch (error) {
    if (error.code !== "OLLAMA_ERROR") throw error;
  }
};

const releaseEmbeddingModel = async () => {
  try {
    await ollamaRequest("/api/embed", {
      method: "POST",
      body: {
        model: embeddingModel(),
        input: " ",
        truncate: true,
        dimensions: Number(process.env.AI_EMBEDDING_DIMENSIONS) || 1024,
        keep_alive: 0,
      },
    });
  } catch (error) {
    if (error.code !== "OLLAMA_ERROR") throw error;
  }
};

const chat = (messages, tools = []) => ollamaRequest("/api/chat", {
  method: "POST",
  body: buildChatBody(messages, tools),
});

const chatStream = async (messages, { tools = [], onDelta = () => {}, signal } = {}) => {
  let response;
  try {
    response = await fetch(`${baseUrl()}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildChatBody(messages, tools, true)),
      signal: signalWithTimeout(signal),
    });
  } catch (error) {
    if (error.name === "AbortError" || error.name === "TimeoutError") {
      throw new AppError("Ollama generation timed out or was cancelled", 504, "OLLAMA_TIMEOUT");
    }
    throw new AppError(`Cannot connect to Ollama at ${baseUrl()}`, 503, "OLLAMA_UNAVAILABLE");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new AppError(data.error || "Ollama request failed", 502, "OLLAMA_ERROR");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let finalChunk = {};

  const consumeLine = (line) => {
    if (!line.trim()) return;
    const chunk = JSON.parse(line);
    finalChunk = { ...finalChunk, ...chunk };
    const delta = chunk.message?.content || "";
    if (delta) {
      content += delta;
      onDelta(delta);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";
    for (const line of lines) consumeLine(line);
    if (done) break;
  }
  if (buffer.trim()) consumeLine(buffer);
  return { ...finalChunk, message: { ...(finalChunk.message || {}), role: "assistant", content } };
};

const warmChatModel = () => ollamaRequest("/api/generate", {
  method: "POST",
  body: {
    model: chatModel(),
    prompt: "",
    keep_alive: process.env.OLLAMA_CHAT_KEEP_ALIVE || "30m",
    stream: false,
    options: { num_predict: 1, num_ctx: Number(process.env.OLLAMA_NUM_CTX) || 4096 },
  },
});

const getStatus = requiredModelsStatus;

module.exports = {
  ollamaRequest,
  listModels,
  modelInstalled,
  assertRequiredModels,
  embedDocuments,
  embedQuery,
  releaseEmbeddingModel,
  unloadModel,
  chat,
  chatStream,
  getStatus,
  chatModel,
  embeddingModel,
  queryInstruction,
  buildEmbedBody,
  buildChatBody,
  warmChatModel,
};
