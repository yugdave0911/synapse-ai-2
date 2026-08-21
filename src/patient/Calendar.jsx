// src/patient/Calendar.jsx — care calendar (events only).
// Questions for the doctor moved to their own "Ask your doctor" tab — they were
// buried at the bottom of this screen and nobody found them before a visit.
import { useState } from 'react';
import { useRows } from '../lib/store';
import { eventsDefault } from './data/medical';
import ScreenSkeleton from '../components/ScreenSkeleton';

const dotClass = { appt: 'dot-appt', infusion: 'dot-infusion', imaging: 'dot-imaging', lab: 'dot-lab' };
const evColor = { appt: 'var(--primary)', infusion: '#993C1D', imaging: '#3B6D11', lab: '#854F0B' };
const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function isoToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function Calendar() {
  const { rows: events, add, remove, loading } = useRows('events', 'events', eventsDefault);
  // Open on the current month, not a fixed date. (Was hardcoded to May 2026.)
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth());
  const [selected, setSelected] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ type: 'appt', title: '', time: '', note: '' });

  function nav(dir) {
    let m = month + dir, y = year;
    if (m > 11) { m = 0; y++; }
    if (m < 0) { m = 11; y--; }
    setMonth(m); setYear(y);
  }

  function addEvent() {
    if (!form.title.trim() || !selected) return;
    add({ date: selected, type: form.type, title: form.title.trim(), time: form.time || null, note: form.note.trim() });
    setForm({ type: 'appt', title: '', time: '', note: '' });
    setFormOpen(false);
  }

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevDays = new Date(year, month, 0).getDate();
  const todayStr = isoToday();

  const cells = [];
  for (let i = firstDay - 1; i >= 0; i--) cells.push({ other: true, n: prevDays - i });
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ ds, n: d, today: ds === todayStr, sel: ds === selected, evs: events.filter((e) => e.date === ds) });
  }
  const rem = (7 - ((firstDay + daysInMonth) % 7)) % 7;
  for (let n = 1; n <= rem; n++) cells.push({ other: true, n });

  const dayEvents = selected ? events.filter((e) => e.date === selected) : [];
  const upcoming = events.filter((e) => e.date >= todayStr).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);

  const selLabel = (() => {
    if (!selected) return '';
    const d = new Date(selected + 'T00:00:00');
    return `Events on ${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}:`;
  })();

  if (loading) return <ScreenSkeleton rows={4} />;

  return (
    <div className="sec active">
      <div className="card">
        <div className="ct"><i className="ti ti-calendar-event" />Care calendar</div>
        <div className="leg">
          <span className="li"><span className="ld da" />Appointment</span>
          <span className="li"><span className="ld di" />Infusion</span>
          <span className="li"><span className="ld dm" />Imaging</span>
          <span className="li"><span className="ld dl" />Lab</span>
        </div>
        <div className="cn">
          <button onClick={() => nav(-1)}><i className="ti ti-chevron-left" /></button>
          <span className="cm">{months[month]} {year}</span>
          <button onClick={() => nav(1)}><i className="ti ti-chevron-right" /></button>
        </div>
        <div className="cg">
          {['Su','Mo','Tu','We','Th','Fr','Sa'].map((h) => <div key={h} className="ch">{h}</div>)}
          {cells.map((c, i) =>
            c.other ? (
              <div key={i} className="cal-day other-mo">{c.n}</div>
            ) : (
              <div
                key={i}
                className={`cal-day${c.today ? ' today' : ''}${c.sel ? ' selected' : ''}`}
                onClick={() => setSelected(c.ds)}
              >
                {c.n}
                {c.evs.length > 0 && (
                  <span className="cal-dots">
                    {c.evs.slice(0, 3).map((e, j) => <span key={j} className={`cal-dot ${dotClass[e.type]}`} />)}
                  </span>
                )}
              </div>
            )
          )}
        </div>
        <div style={{ fontSize: 'var(--fs-2)', color: 'var(--text2)', margin: '4px 0 6px' }}>{selLabel}</div>
        <div id="ev-list">
          {!selected ? (
            <div className="em" style={{ padding: '8px 0' }}>Tap a date to see events</div>
          ) : dayEvents.length === 0 ? (
            <div className="em" style={{ padding: '8px 0' }}>No events on this day</div>
          ) : (
            dayEvents.map((ev) => (
              <div key={ev.id} className="ev-item">
                <div className="ev-dot" style={{ background: evColor[ev.type] }} />
                <div className="ev-info">
                  <div className="ev-name">{ev.title}</div>
                  {ev.note && <div className="ev-meta">{ev.note}</div>}
                </div>
                <i className="ti ti-trash ev-del" onClick={() => remove(ev.id)} />
              </div>
            ))
          )}
        </div>
        <button className="bs" onClick={() => setFormOpen((o) => !o)} style={{ marginTop: 10 }}>
          <i className="ti ti-plus" /> Add event
        </button>
        {formOpen && (
          <div className="ef" style={{ display: 'flex' }}>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="appt">Appointment</option>
              <option value="infusion">Infusion</option>
              <option value="imaging">Imaging</option>
              <option value="lab">Lab</option>
            </select>
            <input type="text" placeholder="Event name" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <input type="time" aria-label="Time (optional)" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} />
            <input type="text" placeholder="Notes (optional)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            <button className="bp2" onClick={addEvent}><i className="ti ti-check" /> Save event</button>
          </div>
        )}
      </div>

      <div className="card">
        <div className="ct"><i className="ti ti-list" />Upcoming events</div>
        <div id="upcoming-list">
          {upcoming.length === 0 ? (
            <div className="em">No upcoming events</div>
          ) : (
            upcoming.map((ev, i) => {
              const d = new Date(ev.date + 'T00:00:00');
              return (
                <div key={i} className="ev-item">
                  <div className="ev-dot" style={{ background: evColor[ev.type] }} />
                  <div className="ev-info">
                    <div className="ev-name">{ev.title}</div>
                    <div className="ev-meta">
                      {d.getMonth() + 1}/{d.getDate()}/{d.getFullYear()}{ev.note ? ` · ${ev.note}` : ''}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
