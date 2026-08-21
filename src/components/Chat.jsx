// src/components/Chat.jsx — grounded Q&A surface (styled for the patient app).
import { useEffect, useRef, useState } from 'react';
import { getToken } from '../lib/auth';

const SUGGESTIONS = [
  'What medications are in my care plan?',
  'What should I do during a relapse?',
  'Explain my diagnosis in simple terms',
];

export default function Chat() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const logRef = useRef(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, thinking]);

  async function ask(text) {
    const question = (text ?? input).trim();
    if (!question || thinking) return;

    setMessages((prev) => [...prev, { role: 'user', content: question }]);
    setInput('');
    setThinking(true);

    try {
      const res = await fetch('/.netlify/functions/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken() || ''}` },
        body: JSON.stringify({
          question,
          history: messages.map(({ role, content }) => ({ role, content })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      setMessages((prev) => [...prev, { role: 'assistant', content: data.answer, sources: data.sources || [] }]);
    } catch (err) {
      setMessages((prev) => [...prev, {
        role: 'assistant',
        content: `Something went wrong: ${err.message}. Check that the site is deployed with the API keys set.`,
        sources: [], isError: true,
      }]);
    } finally {
      setThinking(false);
    }
  }

  return (
    <div className="card asst-chat">
      <div className="tip">
        <i className="ti ti-shield-check" />Answers come only from documents in your library. If something isn't there, the assistant says so rather than guessing.
      </div>

      <div className="asst-log" ref={logRef}>
        {messages.length === 0 && (
          <div className="asst-welcome">
            <h2>Ask your documents anything</h2>
            <p>Upload care plans, handouts, or clinic notes under Documents, then ask away.</p>
            <div className="asst-suggest">
              {SUGGESTIONS.map((s) => (
                <button key={s} className="tab-pill" onClick={() => ask(s)}>{s}</button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`asst-bubble ${m.role === 'user' ? 'user' : 'bot'} ${m.isError ? 'err' : ''}`}>
            {m.content.split('\n').map((line, j) => (line.trim() ? <p key={j}>{line}</p> : <br key={j} />))}
            {m.sources && m.sources.length > 0 && (
              <div className="asst-sources">
                <span className="asst-chips-label">Grounded in:</span>
                {m.sources.map((s) => <span key={s.documentId} className="asst-chip">{s.name}</span>)}
              </div>
            )}
          </div>
        ))}

        {thinking && <div className="asst-thinking">Thinking…</div>}
      </div>

      <div className="asst-composer">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && ask()}
          placeholder="Ask a question about your documents…"
          disabled={thinking}
        />
        <button className="ib" onClick={() => ask()} disabled={thinking || !input.trim()}>
          <i className="ti ti-send" />
        </button>
      </div>
    </div>
  );
}
