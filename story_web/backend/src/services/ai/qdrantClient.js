const AppError = require("../../utils/AppError");
require("dotenv").config();

const baseUrl = () => String(process.env.QDRANT_URL || "http://localhost:6333").replace(/\/$/, "");
const collection = () => process.env.QDRANT_COLLECTION || "story_chunks_local_v1";
const vectorSize = () => Number(process.env.AI_EMBEDDING_DIMENSIONS) || 1024;
const requestTimeoutMs = () => Number(process.env.QDRANT_REQUEST_TIMEOUT_MS) || 30000;
const signalWithTimeout = (signal) => (
  signal ? AbortSignal.any([signal, AbortSignal.timeout(requestTimeoutMs())]) : AbortSignal.timeout(requestTimeoutMs())
);

const qdrantRequest = async (path, options = {}) => {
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
      throw new AppError("Qdrant request timed out or was cancelled", 504, "QDRANT_TIMEOUT");
    }
    throw new AppError(`Cannot connect to Qdrant at ${baseUrl()}`, 503, "QDRANT_UNAVAILABLE");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new AppError(data.status?.error || "Qdrant request failed", 502, "QDRANT_ERROR");
  return data.result;
};

const ensurePayloadIndexes = async () => {
  for (const [fieldName, fieldSchema] of [["sourceType", "keyword"], ["storyId", "integer"], ["chapterId", "integer"]]) {
    await qdrantRequest(`/collections/${collection()}/index?wait=true`, {
      method: "PUT",
      body: { field_name: fieldName, field_schema: fieldSchema },
    });
  }
};

const setupCollection = async () => {
  let info;
  try {
    info = await qdrantRequest(`/collections/${collection()}`);
    const size = info?.config?.params?.vectors?.size;
    if (size && Number(size) !== vectorSize()) {
      throw new AppError(`Qdrant vector size is ${size}, expected ${vectorSize()}`, 409, "QDRANT_VECTOR_SIZE_MISMATCH");
    }
  } catch (error) {
    if (error.code !== "QDRANT_ERROR") throw error;
    await qdrantRequest(`/collections/${collection()}`, {
      method: "PUT",
      body: { vectors: { size: vectorSize(), distance: "Cosine" } },
    });
  }
  await ensurePayloadIndexes();
  return info || { created: true };
};

const upsertPoints = (points) => qdrantRequest(`/collections/${collection()}/points?wait=true`, {
  method: "PUT",
  body: { points },
});

const deleteByFilter = (filter) => qdrantRequest(`/collections/${collection()}/points/delete?wait=true`, {
  method: "POST",
  body: { filter },
});

const searchPoints = (vector, { limit = 8, filter, signal } = {}) => qdrantRequest(`/collections/${collection()}/points/search`, {
  method: "POST",
  body: { vector, limit, filter, with_payload: true, with_vector: false },
  signal,
});

const getCollectionInfo = () => qdrantRequest(`/collections/${collection()}`);

module.exports = { setupCollection, upsertPoints, deleteByFilter, searchPoints, getCollectionInfo, collection };
