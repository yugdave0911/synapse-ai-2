// src/patient/AskDoctor.jsx — the questions you want to raise at your next visit.
//
// This used to be a small section at the bottom of the Calendar tab, where it
// was effectively invisible until after the appointment. It's now its own tab:
// jot a question the moment you think of it, tag it, tick it off once you've
// asked, and take a clean printable list into the room.
import { useMemo, useState } from 'react';
import { useRows, todayKey } from '../lib/store';
import { eventsDefault } from './data/medical';
import ScreenSkeleton from '../components/ScreenSkeleton';

const TAGS = [
  { key: 'symptom', label: 'Symptoms', icon: 'ti-activity' },
  { key: 'medication', label: 'Medication', icon: 'ti-pill' },
  { key: 'test', label: 'Tests & labs', icon: 'ti-test-pipe' },
  { key: 'lifestyle', label: 'Daily life', icon: 'ti-heart' },
  { key: 'other', label: 'Other', icon: 'ti-dots' },
];
const tagOf = (k) => TAGS.find((t) => t.key === k) || TAGS[TAGS.length - 1];

const fmtDate = (iso) => {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};
const fmtVisit = (iso) => {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
};

export default function AskDoctor() {
  const { rows, add, update, remove, loading } = useRows('doctorQuestions', 'doctor_questions', []);
  const { rows: events } = useRows('events', 'events', eventsDefault);

  const [text, setText] = useState('');
  const [tag, setTag] = useState('symptom');
  const [editing, setEditing] = useState(null); // id being edited
  const [draft, setDraft] = useState('');

  // The visit these questions are queued for = the soonest upcoming appointment.
  const nextVisit = useMemo(() => {
    const day = todayKey();
    return (events || [])
      .filter((e) => e.date >= day && (e.type === 'appt' || e.type === 'infusion'))
      .sort((a, b) => a.date.localeCompare(b.date))[0] || null;
  }, [events]);

  function submit() {
    const t = text.trim();
    if (!t) return;
    add({ text: t, tag, asked: false, visit_date: nextVisit?.date || null, created_at: new Date().toISOString() });
    setText('');
  }

  function saveEdit(id) {
    const t = draft.trim();
    if (t) update(id, { text: t });
    setEditing(null);
    setDraft('');
  }

  const open = rows.filter((r) => !r.asked);
  const answered = rows.filter((r) => r.asked);

  // Print just the list — the surrounding app chrome is hidden via @media print.
  function printList() {
    window.print();
  }

  if (loading) return <ScreenSkeleton rows={3} />;

  return (
    <div className="sec active ask-sec">
      <div className="tip">
        <i className="ti ti-message-question" />Thought of something at 2am? Write it down here. Appointments go fast, and a written list is the difference between asking and forgetting.
      </div>

      {/* ---------- add ---------- */}
      <div className="card no-print">
        <div className="ct"><i className="ti ti-pencil-plus" />New question</div>
        <textarea
          className="mood-note"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. Is the fatigue in the afternoons normal, or should we look at the dose?"
        />
        <div className="sub-h">What's it about?</div>
        <div className="q-pick">
          {TAGS.map((t) => (
            <button
              key={t.key}
              className={`q-opt ${tag === t.key ? 'on' : ''}`}
              style={tag === t.key ? { background: 'var(--primary-fill)', borderColor: 'var(--primary-fill)' } : undefined}
              onClick={() => setTag(t.key)}
              aria-pressed={tag === t.key}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button className="bp2" style={{ marginTop: 14 }} onClick={submit} disabled={!text.trim()}>
          <i className="ti ti-plus" /> Add question
        </button>
      </div>

      {/* ---------- the list ---------- */}
      <div className="card">
        <div className="ct">
          <i className="ti ti-clipboard-list" />
          <span style={{ flex: 1 }}>To ask{nextVisit ? '' : ' next visit'}</span>
          {rows.length > 0 && (
            <button className="link-btn no-print" onClick={printList}>
              <i className="ti ti-printer" />Print
            </button>
          )}
        </div>

        {nextVisit && (
          <div className="visit-banner">
            <i className="ti ti-calendar-event" />
            <span>
              <b>{nextVisit.title}</b>
              {fmtVisit(nextVisit.date)}
            </span>
          </div>
        )}

        {open.length === 0 ? (
          <div className="trend-empty" style={{ padding: '22px 12px' }}>
            <i className="ti ti-message-question" />
            <b>No questions yet</b>
            <span>Add anything you want to raise — symptoms, side effects, school, sport. Nothing is too small. 📝</span>
          </div>
        ) : (
          <ul className="q-list">
            {open.map((q) => {
              const t = tagOf(q.tag);
              return (
                <li key={q.id} className="q-item">
                  <button
                    className="q-check no-print"
                    onClick={() => update(q.id, { asked: true })}
                    aria-label="Mark as asked"
                  >
                    <i className="ti ti-square" />
                  </button>
                  <div className="q-main">
                    {editing === q.id ? (
                      <div className="q-edit">
                        <textarea className="mood-note" value={draft} onChange={(e) => setDraft(e.target.value)} />
                        <div className="q-edit-actions">
                          <button className="bs btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                          <button className="bp2 btn-sm" onClick={() => saveEdit(q.id)}>Save</button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="q-text">{q.text}</p>
                        <div className="q-meta">
                          <span className="q-tag"><i className={`ti ${t.icon}`} />{t.label}</span>
                          <span className="q-date">Added {fmtDate((q.created_at || '').slice(0, 10) || todayKey())}</span>
                        </div>
                      </>
                    )}
                  </div>
                  {editing !== q.id && (
                    <div className="q-actions no-print">
                      <button onClick={() => { setEditing(q.id); setDraft(q.text); }} aria-label="Edit"><i className="ti ti-pencil" /></button>
                      <button onClick={() => remove(q.id)} aria-label="Delete"><i className="ti ti-trash" /></button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {answered.length > 0 && (
        <div className="card">
          <div className="ct"><i className="ti ti-checks" />Already asked</div>
          <ul className="q-list">
            {answered.map((q) => {
              const t = tagOf(q.tag);
              return (
                <li key={q.id} className="q-item is-asked">
                  <button className="q-check on no-print" onClick={() => update(q.id, { asked: false })} aria-label="Mark as not asked">
                    <i className="ti ti-check" />
                  </button>
                  <div className="q-main">
                    <p className="q-text">{q.text}</p>
                    <div className="q-meta"><span className="q-tag"><i className={`ti ${t.icon}`} />{t.label}</span></div>
                  </div>
                  <div className="q-actions no-print">
                    <button onClick={() => remove(q.id)} aria-label="Delete"><i className="ti ti-trash" /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
