const { Op, fn, col } = require("sequelize");
const { AiChatSession, AiChatMessage, AiIndexJob } = require("../models");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/AppError");
const { cleanText } = require("../utils/validation");
const { runChatAgent } = require("../services/ai/chatAgent");
const { queueFullRebuild } = require("../services/ai/indexQueue");
const qdrant = require("../services/ai/qdrantClient");
const ollama = require("../services/ai/ollamaClient");
const { parseJsonValue } = require("../utils/jsonValue");
const { warmupChatModel } = require("../services/ai/warmup");
const crypto = require("crypto");

const activeGenerations = new Map();

const findOwnedSession = async (id, userId) => AiChatSession.findOne({
  where: { id, user_id: userId, deleted_at: null },
});

const serializeSession = (session) => ({
  id: session.id,
  title: session.title,
  created_at: session.created_at,
  updated_at: session.updated_at,
});

exports.createSession = catchAsync(async (req, res) => {
  const title = cleanText(req.body?.title).slice(0, 160) || "Cuộc trò chuyện mới";
  const session = await AiChatSession.create({ user_id: req.user.id, title });
  res.status(201).json(serializeSession(session));
});

exports.getSessions = catchAsync(async (req, res) => {
  const sessions = await AiChatSession.findAll({
    where: { user_id: req.user.id, deleted_at: null },
    order: [["updated_at", "DESC"]],
    limit: 50,
  });
  res.json(sessions.map(serializeSession));
});

exports.getMessages = catchAsync(async (req, res, next) => {
  const session = await findOwnedSession(req.params.id, req.user.id);
  if (!session) return next(new AppError("Chat session not found", 404));
  const messages = await AiChatMessage.findAll({
    where: { session_id: session.id },
    order: [["created_at", "ASC"], ["id", "ASC"]],
    attributes: ["id", "role", "content", "sources", "model", "token_usage", "latency_ms", "created_at"],
  });
  res.json(messages.map((message) => ({
    ...message.toJSON(),
    sources: parseJsonValue(message.sources, []),
    token_usage: parseJsonValue(message.token_usage, null),
  })));
});

exports.deleteSession = catchAsync(async (req, res, next) => {
  const session = await findOwnedSession(req.params.id, req.user.id);
  if (!session) return next(new AppError("Chat session not found", 404));
  await session.update({ deleted_at: new Date() });
  res.json({ message: "Chat session deleted" });
});

const sendEvent = (res, event, data) => {
  if (!res.writableEnded && !res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
};

const generationKey = (sessionId, requestId) => `${sessionId}:${requestId}`;

const replayAssistant = (res, assistant) => {
  sendEvent(res, "answer", { text: assistant.content, replayed: true });
  sendEvent(res, "sources", parseJsonValue(assistant.sources, []));
  sendEvent(res, "done", {
    messageId: assistant.id,
    usage: parseJsonValue(assistant.token_usage, null),
    replayed: true,
  });
};

const startGeneration = ({ key, session, userId, question, contextStoryId, history, requestId }) => {
  const controller = new AbortController();
  const subscribers = new Set();
  const startedAt = Date.now();
  const entry = { controller, subscribers, promise: null };
  const broadcast = (event, data) => subscribers.forEach((subscriber) => subscriber(event, data));

  entry.promise = runChatAgent({
    userId,
    question,
    contextStoryId,
    history,
    signal: controller.signal,
    onProgress: (message) => broadcast("progress", { message }),
    onDelta: (text) => broadcast("delta", { text }),
  }).then(async (result) => {
    const [assistantMessage] = await AiChatMessage.findOrCreate({
      where: { session_id: session.id, request_id: requestId, role: "assistant" },
      defaults: {
        session_id: session.id,
        request_id: requestId,
        role: "assistant",
        content: result.content,
        sources: result.sources,
        model: result.model,
        token_usage: result.tokenUsage,
        latency_ms: Date.now() - startedAt,
      },
    });
    return { result, assistantMessage };
  }).finally(() => activeGenerations.delete(key));

  activeGenerations.set(key, entry);
  return entry;
};

exports.warmup = catchAsync(async (req, res) => {
  res.json(await warmupChatModel());
});

exports.sendMessage = catchAsync(async (req, res, next) => {
  const question = cleanText(req.body?.content);
  if (!question || question.length > 1000) return next(new AppError("Question must contain 1-1000 characters", 400));
  const requestId = cleanText(req.body?.requestId) || `legacy-${crypto.randomUUID()}`;
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(requestId)) return next(new AppError("Invalid requestId", 400));
  const contextStoryId = req.body?.context?.storyId ? Number(req.body.context.storyId) : null;
  if (contextStoryId !== null && (!Number.isInteger(contextStoryId) || contextStoryId < 1)) {
    return next(new AppError("Invalid story context", 400));
  }
  const session = await findOwnedSession(req.params.id, req.user.id);
  if (!session) return next(new AppError("Chat session not found", 404));

  const existingUserMessage = await AiChatMessage.findOne({
    where: { session_id: session.id, request_id: requestId, role: "user" },
  });
  if (existingUserMessage && existingUserMessage.content !== question) {
    return next(new AppError("requestId was already used for another question", 409, "AI_REQUEST_ID_CONFLICT"));
  }
  const existingAssistant = await AiChatMessage.findOne({
    where: { session_id: session.id, request_id: requestId, role: "assistant" },
  });

  res.status(200);
  res.set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  sendEvent(res, "meta", { sessionId: session.id, requestId });

  if (existingAssistant) {
    replayAssistant(res, existingAssistant);
    return res.end();
  }

  const [userMessage, created] = existingUserMessage
    ? [existingUserMessage, false]
    : await AiChatMessage.findOrCreate({
      where: { session_id: session.id, request_id: requestId, role: "user" },
      defaults: { session_id: session.id, request_id: requestId, role: "user", content: question },
    });
  if (!created && userMessage.content !== question) {
    sendEvent(res, "error", { message: "requestId was already used for another question", code: "AI_REQUEST_ID_CONFLICT" });
    return res.end();
  }
  if (created) {
    if (session.title === "Cuộc trò chuyện mới") await session.update({ title: question.slice(0, 80) });
    else await session.update({ updated_at: new Date() }, { silent: false });
  }
  sendEvent(res, "meta", { sessionId: session.id, messageId: userMessage.id, requestId });

  const key = generationKey(session.id, requestId);
  let entry = activeGenerations.get(key);
  if (!entry) {
    const history = await AiChatMessage.findAll({
      where: { session_id: session.id, id: { [Op.ne]: userMessage.id } },
      order: [["created_at", "DESC"], ["id", "DESC"]],
      limit: 4,
      attributes: ["role", "content"],
    });
    entry = startGeneration({
      key,
      session,
      userId: req.user.id,
      question,
      contextStoryId,
      history: history.reverse().map((item) => item.toJSON()),
      requestId,
    });
  } else {
    sendEvent(res, "progress", { message: "Đang tiếp tục xử lý câu hỏi trước đó..." });
  }

  const subscriber = (event, data) => sendEvent(res, event, data);
  entry.subscribers.add(subscriber);
  const heartbeat = setInterval(() => sendEvent(res, "heartbeat", { at: new Date().toISOString() }), 5000);
  try {
    const { result, assistantMessage } = await entry.promise;
    sendEvent(res, "answer", { text: result.content });
    sendEvent(res, "sources", result.sources);
    sendEvent(res, "done", { messageId: assistantMessage.id, usage: result.tokenUsage });
  } catch (error) {
    sendEvent(res, "error", { message: error.message || "AI request failed", code: error.code || "AI_ERROR" });
  } finally {
    clearInterval(heartbeat);
    entry.subscribers.delete(subscriber);
    res.end();
  }
});

exports.cancelMessage = catchAsync(async (req, res, next) => {
  const session = await findOwnedSession(req.params.id, req.user.id);
  if (!session) return next(new AppError("Chat session not found", 404));
  const requestId = cleanText(req.params.requestId);
  const entry = activeGenerations.get(generationKey(session.id, requestId));
  if (entry) entry.controller.abort();
  res.status(202).json({ cancelled: Boolean(entry) });
});

exports.getIndexStatus = catchAsync(async (req, res) => {
  const rows = await AiIndexJob.findAll({
    attributes: ["status", [fn("COUNT", col("id")), "count"]],
    group: ["status"],
    raw: true,
  });
  const jobs = Object.fromEntries(rows.map((row) => [row.status, Number(row.count)]));
  const lastCompleted = await AiIndexJob.findOne({
    where: { status: "completed", processed_at: { [Op.ne]: null } },
    order: [["processed_at", "DESC"]],
    attributes: ["processed_at"],
  });
  const recentResponses = await AiChatMessage.findAll({
    where: { role: "assistant", latency_ms: { [Op.ne]: null } },
    order: [["created_at", "DESC"]],
    limit: 20,
    attributes: ["latency_ms", "token_usage"],
  });
  const average = (values) => values.length
    ? Math.round(values.reduce((sum, value) => sum + Number(value || 0), 0) / values.length)
    : null;
  const performance = {
    sampleSize: recentResponses.length,
    averageLatencyMs: average(recentResponses.map((item) => item.latency_ms)),
    averageRetrievalMs: average(recentResponses.map((item) => parseJsonValue(item.token_usage, {})?.retrievalMs).filter(Number.isFinite)),
    averageFirstTokenMs: average(recentResponses.map((item) => parseJsonValue(item.token_usage, {})?.firstTokenMs).filter(Number.isFinite)),
    averageGenerationMs: average(recentResponses.map((item) => parseJsonValue(item.token_usage, {})?.generationMs).filter(Number.isFinite)),
  };
  let qdrantInfo = null;
  let qdrantError = null;
  let ollamaStatus = { connected: false, chatModelInstalled: false, embeddingModelInstalled: false };
  let ollamaError = null;
  try {
    ollamaStatus = await ollama.getStatus();
  } catch (error) {
    ollamaError = error.message;
  }
  try {
    qdrantInfo = await qdrant.getCollectionInfo();
  } catch (error) {
    qdrantError = error.message;
  }
  res.json({
    provider: "ollama",
    ollama: { ...ollamaStatus, error: ollamaError },
    collection: qdrant.collection(),
    pointsCount: qdrantInfo?.points_count || 0,
    jobs: {
      pending: jobs.pending || 0,
      processing: jobs.processing || 0,
      completed: jobs.completed || 0,
      failed: jobs.failed || 0,
    },
    lastIndexedAt: lastCompleted?.processed_at || null,
    performance,
    qdrantError,
  });
});

exports.rebuildIndex = catchAsync(async (req, res) => {
  const queued = await queueFullRebuild();
  res.status(202).json({ message: "Full reindex queued", queued });
});
