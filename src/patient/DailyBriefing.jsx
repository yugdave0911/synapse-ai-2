// src/patient/DailyBriefing.jsx
// The AI coach's morning briefing, surfaced right on Home so feedback greets the
// patient the moment they open the app — no need to open the chat widget first
// (which was the old behaviour, and why "the AI never says anything on open").
//
// It calls coach.mjs in "briefing" mode: a warm recap of yesterday, 1–2 things
// to focus on today, and any upcoming appointment. Cached once per day (shared
// with CoachWidget via BRIEF_KEY) so it doesn't regenerate on every Home visit;
// the refresh button forces a fresh take after logging more — that's the
// "real-time feedback" path.
import { useEffect, useRef, useState } from 'react';
import { todayKey } from '../lib/store';
import { getFreshToken } from '../lib/auth';
import { useCoach } from '../lib/coach';
import { currentPrefs } from '../lib/coachPrefs';
import CoachAvatar from '../components/CoachAvatar';

const BRIEF_KEY = 'synapse:coachBriefing'; // keep in sync with CoachWidget.jsx

export default function DailyBriefing({ onOpenCoach }) {
  const { coach, coachId } = useCoach();
  const [state, setState] = useState('loading'); // loading | ok | error
  const [text, setText] = useState('');
  const lastCoach = useRef(null);

  async function load(force) {
    const day = todayKey();
    if (!force) {
      try {
        const c = JSON.parse(localStorage.getItem(BRIEF_KEY) || 'null');
        if (c && c.date === day && c.coachId === coachId && c.text) { setText(c.text); setState('ok'); return; }
      } catch { /* ignore */ }
    }
    setState('loading');
    try {
      const token = await getFreshToken();
      const res = await fetch('/.netlify/functions/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` },
        body: JSON.stringify({ mode: 'briefing', today: day, coachId, prefs: currentPrefs() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      setText(data.answer || '');
      setState('ok');
      try { localStorage.setItem(BRIEF_KEY, JSON.stringify({ date: day, coachId, text: data.answer })); } catch { /* ignore */ }
    } catch {
      setState('error');
    }
  }

  // Load on mount and whenever the coach changes (its voice differs). Guarded so
  // StrictMode's double-invoke doesn't fire two requests for the same coach.
  useEffect(() => {
    if (lastCoach.current === coachId) return;
    lastCoach.current = coachId;
    load(false);
  }, [coachId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="brief-card">
      <div className="brief-head">
        <span className="brief-ava"><CoachAvatar coach={coach} size={34} /></span>
        <div className="brief-id">
          <div className="brief-title">{coach.name}</div>
          <div className="brief-sub"><span className="coach-online" /> This morning</div>
        </div>
        <button
          className="brief-refresh"
          onClick={() => load(true)}
          disabled={state === 'loading'}
          aria-label="Refresh briefing"
          title="Refresh"
        >
          <i className="ti ti-refresh" />
        </button>
      </div>

      <div className="brief-body">
        {state === 'loading' ? (
          <div className="brief-skel">
            <span className="skel skel-line" style={{ width: '94%' }} />
            <span className="skel skel-line" style={{ width: '82%' }} />
            <span className="skel skel-line" style={{ width: '66%' }} />
          </div>
        ) : state === 'error' ? (
          <p className="brief-muted">
            Your coach is offline right now.{' '}
            <button className="brief-link" onClick={() => load(true)}>Try again</button>
          </p>
        ) : (
          text.split('\n').filter((l) => l.trim()).map((l, i) => <p key={i}>{l}</p>)
        )}
      </div>

      {onOpenCoach && (
        <button className="brief-cta" onClick={onOpenCoach}>
          <i className="ti ti-message-2" /> Ask a follow-up
        </button>
      )}
    </div>
  );
}
