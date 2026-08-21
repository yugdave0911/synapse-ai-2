// src/patient/CoachWidget.jsx — the AI Coach as a floating live-chat widget.
// Replaces the old Coach tab: a small launcher "blob" floats above the tab bar
// on every screen (like a website support chat). Tapping it opens a panel with
// a daily SUMMARY at the top and a live chat below. The coach reads the
// patient's profile + logs server-side and replies with warm, goal-aware
// encouragement (never medical advice).
import { useEffect, useRef, useState } from 'react';
import { todayKey } from '../lib/store';
import { getFreshToken } from '../lib/auth';
import { useCoach } from '../lib/coach';
import { useCoachPrefs, currentPrefs } from '../lib/coachPrefs';
import CoachAvatar from '../components/CoachAvatar';
import CoachPicker from './CoachPicker';

// A quick "tune your coach" row under a reply: each control both records a
// human-readable signal AND nudges the matching style dial for next time.
function FeedbackRow({ onTune }) {
  const [done, setDone] = useState(null);
  if (done) {
    return <div className="fb-row fb-done"><i className="ti ti-check" />{done === 'up' ? 'Glad it helped!' : `Got it — I’ll ${done}.`}</div>;
  }
  const tune = (label, patch, msg) => { onTune(label, patch); setDone(msg); };
  return (
    <div className="fb-row">
      <button className="fb-btn" onClick={() => tune('that reply was helpful', null, 'up')} aria-label="Helpful"><i className="ti ti-thumb-up" /></button>
      <span className="fb-lbl">Tune:</span>
      <button className="fb-chip" onClick={() => tune('be briefer', { detail: 'brief' }, 'be briefer')}>Briefer</button>
      <button className="fb-chip" onClick={() => tune('be warmer and gentler', { push: 'gentle' }, 'be warmer')}>Warmer</button>
      <button className="fb-chip" onClick={() => tune('tone down the cheeriness', { humor: 'none' }, 'be more low-key')}>Less hype</button>
    </div>
  );
}

// Shared with Home's briefing so the summary is generated at most once per day.
const BRIEF_KEY = 'synapse:coachBriefing';

const SUGGESTIONS = [
  'How am I doing today?',
  'Give me a small win for today',
  'Low-energy day — any gentle ideas?',
];

export default function CoachWidget({ open, setOpen }) {
  const { coach, coachId } = useCoach();
  const { addFeedback } = useCoachPrefs();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [summary, setSummary] = useState('');
  const [summaryState, setSummaryState] = useState('loading'); // loading | ok | error
  const [pickerOpen, setPickerOpen] = useState(false);
  const logRef = useRef(null);

  // Pull (or reuse the cached) daily briefing as the panel's opening summary.
  async function loadSummary(force) {
    const day = todayKey();
    if (!force) {
      try {
        const c = JSON.parse(localStorage.getItem(BRIEF_KEY) || 'null');
        if (c && c.date === day && c.coachId === coachId && c.text) { setSummary(c.text); setSummaryState('ok'); return; }
      } catch { /* ignore */ }
    }
    setSummaryState('loading');
    try {
      const token = await getFreshToken();
      const res = await fetch('/.netlify/functions/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` },
        body: JSON.stringify({ mode: 'briefing', today: day, coachId, prefs: currentPrefs() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      setSummary(data.answer);
      setSummaryState('ok');
      try { localStorage.setItem(BRIEF_KEY, JSON.stringify({ date: day, coachId, text: data.answer })); } catch { /* ignore */ }
    } catch {
      setSummaryState('error');
    }
  }

  // Reload the summary when opened, and whenever the coach changes (its voice
  // and the cached briefing differ per coach).
  useEffect(() => { if (open) loadSummary(false); }, [open, coachId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (open) logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, thinking, open]);

  async function send(mode, text) {
    if (thinking) return;
    const question = mode === 'insight' ? '' : (text ?? input).trim();
    if (mode === 'chat' && !question) return;

    const userLine = mode === 'insight' ? 'How am I doing today?' : question;
    const priorHistory = messages.map(({ role, content }) => ({ role, content }));
    setMessages((prev) => [...prev, { role: 'user', content: userLine }]);
    if (mode === 'chat') setInput('');
    setThinking(true);

    try {
      const token = await getFreshToken();
      const res = await fetch('/.netlify/functions/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` },
        body: JSON.stringify({ mode, question, today: todayKey(), history: priorHistory, stream: true, coachId, prefs: currentPrefs() }),
      });

      // Errors that happen before the model call still come back as JSON.
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Request failed (${res.status})`);
      }

      if (!res.body) throw new Error('No response body');

      // Stream the reply into a single assistant bubble as it arrives.
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = '';
      let started = false;

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });

        // The server can only report a mid-stream failure in-band.
        const bad = acc.indexOf('[[SYNAPSE_STREAM_ERROR]]');
        if (bad !== -1) throw new Error(acc.slice(bad + 24).trim() || 'Stream failed');

        if (!started) {
          started = true;
          setThinking(false);
          setMessages((prev) => [...prev, { role: 'assistant', content: acc, streaming: true }]);
        } else {
          setMessages((prev) => {
            const next = [...prev];
            next[next.length - 1] = { ...next[next.length - 1], content: acc };
            return next;
          });
        }
      }

      setMessages((prev) => {
        if (!started) return [...prev, { role: 'assistant', content: acc }];
        const next = [...prev];
        next[next.length - 1] = { role: 'assistant', content: acc };
        return next;
      });
    } catch (err) {
      setMessages((prev) => {
        // Replace a partial bubble rather than stacking an error under it.
        const next = [...prev];
        if (next[next.length - 1]?.streaming) next.pop();
        return [...next, {
          role: 'assistant',
          content: `I couldn't reach the coach: ${err.message}. It needs the app running with Supabase + the API key set.`,
          isError: true,
        }];
      });
    } finally {
      setThinking(false);
    }
  }

  // Suggestion taps map to insight mode for the check-in, chat for the rest.
  const tapSuggestion = (s) => send(s === 'How am I doing today?' ? 'insight' : 'chat', s);

  // Show the tune row only under the most recent finished coach reply.
  let lastAsstIdx = -1;
  messages.forEach((m, i) => { if (m.role === 'assistant' && !m.isError && !m.streaming) lastAsstIdx = i; });

  return (
    <>
      {!open && (
        <button className="coach-fab" onClick={() => setOpen(true)} aria-label="Open coach chat">
          <CoachAvatar coach={coach} size={56} />
          <span className="coach-fab-dot" />
        </button>
      )}

      {open && (
        <div className="coach-panel" role="dialog" aria-label="Coach">
          <div className="coach-panel-head">
            <button className="coach-panel-who" onClick={() => setPickerOpen(true)} aria-label={`Coach ${coach.name} — change coach`}>
              <span className="coach-panel-ava"><CoachAvatar coach={coach} size={38} /></span>
              <div className="coach-panel-id">
                <div className="coach-panel-name">{coach.name}</div>
                <div className="coach-panel-status"><span className="coach-online" /> {coach.tagline}</div>
              </div>
            </button>
            <button className="coach-switch" onClick={() => setPickerOpen(true)} aria-label="Change coach" title="Change coach"><i className="ti ti-arrows-exchange" /></button>
            <button className="coach-panel-x" onClick={() => setOpen(false)} aria-label="Minimize"><i className="ti ti-chevron-down" /></button>
          </div>

          <div className="coach-panel-body" ref={logRef}>
            <div className="coach-summary">
              <div className="coach-summary-h"><i className="ti ti-sparkles" />Today's summary</div>
              {summaryState === 'loading' ? (
                <div className="coach-skel">Putting together your summary…</div>
              ) : summaryState === 'error' ? (
                <p className="coach-summary-muted">Your coach is offline right now — connect to get today's check-in. You can still send a message below.</p>
              ) : (
                summary.split('\n').filter((l) => l.trim()).map((l, i) => <p key={i}>{l}</p>)
              )}
            </div>

            {messages.length === 0 && (
              <div className="asst-suggest coach-chat-suggest">
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="tab-pill" onClick={() => tapSuggestion(s)} disabled={thinking}>{s}</button>
                ))}
              </div>
            )}

            {messages.map((m, i) => (
              <div key={i} className="asst-msg">
                <div className={`asst-bubble ${m.role === 'user' ? 'user' : 'bot'} ${m.isError ? 'err' : ''}`}>
                  {m.content.split('\n').map((line, j) => (line.trim() ? <p key={j}>{line}</p> : <br key={j} />))}
                </div>
                {i === lastAsstIdx && <FeedbackRow onTune={addFeedback} />}
              </div>
            ))}

            {thinking && <div className="asst-thinking">Thinking…</div>}
          </div>

          <div className="asst-composer coach-panel-composer">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && send('chat')}
              placeholder="Message your coach…"
              disabled={thinking}
            />
            <button className="ib" onClick={() => send('chat')} disabled={thinking || !input.trim()} aria-label="Send">
              <i className="ti ti-send" />
            </button>
          </div>
        </div>
      )}

      {pickerOpen && <CoachPicker onClose={() => setPickerOpen(false)} />}
    </>
  );
}
