import request from '~/utils/request';
import { expireSession } from '~/utils/authSession';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';
const STREAM_IDLE_TIMEOUT_MS = Number(process.env.REACT_APP_AI_STREAM_TIMEOUT_MS) || 45000;
const WARM_TTL_MS = 15 * 60 * 1000;
let warmupPromise = null;
let warmReadyAt = 0;

export const listSessions = async () => (await request.get('/ai/sessions')).data;
export const createSession = async () => (await request.post('/ai/sessions')).data;
export const getMessages = async (sessionId) => (await request.get(`/ai/sessions/${sessionId}/messages`)).data;
export const deleteSession = async (sessionId) => request.delete(`/ai/sessions/${sessionId}`);
export const cancelMessage = async (sessionId, requestId) => request.delete(`/ai/sessions/${sessionId}/messages/${requestId}`);

export const createRequestId = () => (
  window.crypto?.randomUUID?.() || `request-${Date.now()}-${Math.random().toString(36).slice(2)}`
);

export const warmup = async ({ force = false } = {}) => {
  if (!force && warmReadyAt && Date.now() - warmReadyAt < WARM_TTL_MS) {
    return { ready: true, cached: true };
  }
  if (warmupPromise) return warmupPromise;
  warmupPromise = request.post('/ai/warmup')
    .then((response) => {
      warmReadyAt = Date.now();
      return response.data;
    })
    .finally(() => {
      warmupPromise = null;
    });
  return warmupPromise;
};

const parseEventBlock = (block, handlers, state) => {
  const event = block.match(/^event:\s*(.+)$/m)?.[1];
  const raw = block.match(/^data:\s*(.+)$/m)?.[1];
  if (!event || !raw) return;
  try {
    const data = JSON.parse(raw);
    if ((event === 'delta' || event === 'answer') && data.text) state.sawDelta = true;
    if (event === 'done') state.done = true;
    if (event === 'error') {
      const error = new Error(data.message || 'Trợ lý không thể trả lời lúc này.');
      error.code = data.code;
      state.providerError = error;
    }
    handlers[event]?.(data);
  } catch (error) {
    if (!state.providerError) state.providerError = error;
  }
};

const streamAttempt = async ({
  sessionId, content, context, requestId, handlers, signal,
}) => {
  const controller = new AbortController();
  let timedOut = false;
  let timer;
  const resetTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, STREAM_IDLE_TIMEOUT_MS);
  };
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  resetTimer();

  try {
    const response = await fetch(`${API_URL}/ai/sessions/${sessionId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${localStorage.getItem('token')}`,
      },
      body: JSON.stringify({ content, context, requestId }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) expireSession();
      const error = new Error(data.message || 'Không thể gửi câu hỏi');
      error.status = response.status;
      error.code = data.code;
      throw error;
    }
    if (!response.body) throw new Error('Trình duyệt không hỗ trợ streaming');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const state = { done: false, sawDelta: false, providerError: null };
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (value) {
        resetTimer();
        buffer += decoder.decode(value, { stream: !done });
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() || '';
        events.forEach((block) => parseEventBlock(block, handlers, state));
      }
      if (done) break;
    }
    if (buffer.trim()) parseEventBlock(buffer, handlers, state);
    if (state.providerError) throw state.providerError;
    return state;
  } catch (error) {
    if (timedOut) {
      const timeoutError = new Error('Trợ lý phản hồi quá lâu. Hệ thống sẽ thử lại nếu có thể.');
      timeoutError.code = 'AI_STREAM_TIMEOUT';
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
};

export const streamMessage = async (
  sessionId,
  content,
  context = {},
  requestId,
  handlers = {},
  signal,
) => {
  let lastState = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      lastState = await streamAttempt({ sessionId, content, context, requestId, handlers, signal });
      if (lastState.done) return { ...lastState, requestId };
      if (lastState.sawDelta) throw new Error('Kết nối bị ngắt trước khi câu trả lời hoàn tất.');
    } catch (error) {
      if (signal?.aborted || error.name === 'AbortError') throw error;
      if (attempt > 0 || lastState?.sawDelta || error.status || (error.code && error.code !== 'AI_STREAM_TIMEOUT')) throw error;
      handlers.progress?.({ message: 'Kết nối bị gián đoạn, đang tiếp tục câu trả lời...' });
    }
  }
  throw new Error('Không thể nhận câu trả lời hoàn chỉnh.');
};
