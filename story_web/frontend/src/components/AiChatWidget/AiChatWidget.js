import { useContext, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AuthContext } from '~/utils/AuthContext';
import * as aiService from '~/services/aiService';
import './AiChatWidget.scss';

const suggestions = [
  'Gợi ý truyện tiên hiệp đã hoàn thành',
  'Gợi ý truyện phù hợp với sở thích của tôi',
  'Nhân vật chính của truyện tôi đang đọc là ai?',
];

function AiChatWidget() {
  const { isLoggedIn } = useContext(AuthContext);
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [lastQuestion, setLastQuestion] = useState('');
  const [warmStatus, setWarmStatus] = useState('idle');
  const abortRef = useRef(null);
  const activeRequestRef = useRef(null);
  const activeSessionRef = useRef(null);
  const bottomRef = useRef(null);
  const storyId = Number(location.pathname.match(/^\/story\/(\d+)/)?.[1]) || null;

  const showError = (err) => setError(err?.response?.data?.message || err?.message || 'Không thể kết nối trợ lý.');

  const loadSessions = async () => {
    try {
      const data = await aiService.listSessions();
      setSessions(data);
      setActiveId((current) => current || data[0]?.id || null);
    } catch (err) {
      showError(err);
    }
  };

  useEffect(() => {
    if (!isLoggedIn) {
      setOpen(false);
      setSessions([]);
      setMessages([]);
      return;
    }
    if (open) loadSessions();
  }, [open, isLoggedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || !isLoggedIn) {
      setWarmStatus('idle');
      return undefined;
    }
    let active = true;
    const prepare = () => {
      setWarmStatus('warming');
      return aiService.warmup()
        .then(() => { if (active) setWarmStatus('ready'); })
        .catch((err) => {
          if (active) {
            setWarmStatus('error');
            showError(err);
          }
        });
    };
    prepare();
    const interval = setInterval(() => aiService.warmup({ force: true }).catch(() => {}), 20 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [open, isLoggedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    aiService.getMessages(activeId).then(setMessages).catch(showError);
  }, [activeId]);

  useEffect(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), [messages]);

  if (!isLoggedIn) return null;

  const newSession = async () => {
    try {
      setError('');
      const session = await aiService.createSession();
      setSessions((current) => [session, ...current]);
      setActiveId(session.id);
      setMessages([]);
    } catch (err) {
      showError(err);
    }
  };

  const removeSession = async () => {
    if (!activeId || !window.confirm('Xóa cuộc trò chuyện này?')) return;
    try {
      await aiService.deleteSession(activeId);
      const remaining = sessions.filter((session) => session.id !== activeId);
      setSessions(remaining);
      setActiveId(remaining[0]?.id || null);
    } catch (err) {
      showError(err);
    }
  };

  const submit = async (event, suggestedText) => {
    event?.preventDefault();
    const question = (suggestedText || input).trim();
    if (!question || sending) return;
    const requestId = aiService.createRequestId();
    try {
      let sessionId = activeId;
      if (!sessionId) {
        const session = await aiService.createSession();
        sessionId = session.id;
        setActiveId(session.id);
        setSessions((current) => [session, ...current]);
      }
      setInput('');
      setLastQuestion(question);
      setError('');
      setProgress('Đang tìm trong kho truyện...');
      setSending(true);
      setMessages((current) => [
        ...current,
        { id: `user-${Date.now()}`, role: 'user', content: question },
        { id: `assistant-${Date.now()}`, role: 'assistant', content: '', sources: [] },
      ]);
      abortRef.current = new AbortController();
      activeRequestRef.current = requestId;
      activeSessionRef.current = sessionId;
      setProgress('Đang chuẩn bị trợ lý...');
      await aiService.warmup();
      setWarmStatus('ready');
      setProgress('Đang tìm trong kho truyện...');
      await aiService.streamMessage(sessionId, question, storyId ? { storyId } : {}, requestId, {
        delta: ({ text }) => setMessages((current) => current.map((message, index) => (
          index === current.length - 1 ? { ...message, content: message.content + text } : message
        ))),
        answer: ({ text }) => setMessages((current) => current.map((message, index) => (
          index === current.length - 1 ? { ...message, content: text } : message
        ))),
        sources: (sources) => setMessages((current) => current.map((message, index) => (
          index === current.length - 1 ? { ...message, sources } : message
        ))),
        progress: ({ message }) => setProgress(message || 'Đang tìm trong kho truyện...'),
        error: ({ message }) => {
          setError(message);
          setMessages((current) => current.map((item, index) => (
            index === current.length - 1 && !item.content ? { ...item, content: `Không thể trả lời: ${message}` } : item
          )));
        },
      }, abortRef.current.signal);
      await loadSessions();
    } catch (err) {
      if (err.name !== 'AbortError') showError(err);
    } finally {
      setSending(false);
      setProgress('');
      abortRef.current = null;
      activeRequestRef.current = null;
      activeSessionRef.current = null;
    }
  };

  const stopResponse = () => {
    abortRef.current?.abort();
    const sessionId = activeSessionRef.current;
    const requestId = activeRequestRef.current;
    if (sessionId && requestId) aiService.cancelMessage(sessionId, requestId).catch(() => {});
  };

  return (
    <div className={`ai-chat ${open ? 'ai-chat--open' : ''}`}>
      <button className="ai-chat__toggle" onClick={() => setOpen((value) => !value)} aria-label="Mở trợ lý Mê Truyện Chữ">
        <span>AI</span><small>Trợ lý đọc truyện</small>
      </button>
      {open && (
        <section className="ai-chat__panel" aria-label="Trợ lý Mê Truyện Chữ">
          <header className="ai-chat__header">
            <div>
              <strong>Trợ lý Mê Truyện Chữ</strong>
              <small>
                <i className={`ai-ready-dot ai-ready-dot--${warmStatus}`} />
                {warmStatus === 'warming' ? ' Đang chuẩn bị trợ lý' : warmStatus === 'ready' ? ' Trợ lý đã sẵn sàng' : ' Có dẫn nguồn từ kho truyện'}
              </small>
            </div>
            <div>
              <button onClick={newSession} title="Cuộc trò chuyện mới">+</button>
              <button onClick={removeSession} title="Xóa cuộc trò chuyện">Xóa</button>
              <button onClick={() => setOpen(false)} title="Đóng">×</button>
            </div>
          </header>
          <select className="ai-chat__sessions" value={activeId || ''} onChange={(event) => setActiveId(Number(event.target.value) || null)}>
            <option value="">Cuộc trò chuyện mới</option>
            {sessions.map((session) => <option key={session.id} value={session.id}>{session.title}</option>)}
          </select>
          <div className="ai-chat__messages">
            {!messages.length && (
              <div className="ai-chat__suggestions">
                <div className="ai-chat__welcome">
                  <strong>Hôm nay bạn muốn đọc gì?</strong>
                  <p>Tôi có thể tìm nội dung, giải đáp về truyện đang mở hoặc gợi ý theo sở thích của bạn.</p>
                  {storyId && <span>Đang dùng ngữ cảnh truyện bạn đang xem</span>}
                </div>
                {suggestions.map((text) => <button key={text} onClick={(event) => submit(event, text)}>{text}</button>)}
              </div>
            )}
            {messages.map((message) => (
              <article className={`ai-chat__message ai-chat__message--${message.role}`} key={message.id}>
                <div className="ai-chat__avatar">{message.role === 'user' ? 'Bạn' : 'AI'}</div>
                <div className="ai-chat__bubble">
                  <p>{message.content || (sending ? progress || 'Đang tìm trong kho truyện...' : '')}</p>
                  {!!message.sources?.length && (
                    <div className="ai-chat__sources">
                      <strong>Nguồn tham khảo</strong>
                      {message.sources.map((source) => (
                        <Link key={source.url} to={source.url}>
                          <span>{source.sourceType === 'chapter' ? 'Chương truyện' : 'Truyện'}</span>
                          {source.chapterName || source.storyName}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            ))}
            <div ref={bottomRef} />
          </div>
          {error && (
            <div className="ai-chat__error">
              <span>{error}</span>
              <div>
                {lastQuestion && <button type="button" onClick={() => submit(null, lastQuestion)}>Thử lại</button>}
                <button type="button" onClick={() => setError('')}>Đóng</button>
              </div>
            </div>
          )}
          <form className="ai-chat__form" onSubmit={submit}>
            <div>
              <textarea value={input} onChange={(event) => setInput(event.target.value)} maxLength={1000} placeholder="Hỏi về truyện hoặc yêu cầu gợi ý..." />
              <small>{input.length}/1000</small>
            </div>
            {sending
              ? <button type="button" onClick={stopResponse}>Dừng</button>
              : <button type="submit">Gửi</button>}
          </form>
          <small className="ai-chat__notice">Câu trả lời có thể chưa chính xác. Hãy kiểm tra các nguồn được dẫn.</small>
        </section>
      )}
    </div>
  );
}

export default AiChatWidget;
