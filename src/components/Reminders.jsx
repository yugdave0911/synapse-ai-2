// src/components/Reminders.jsx
// In-app appointment reminders — a header bell with a dropdown, and a banner for
// anything imminent. No push/email infrastructure: these surface whenever the
// app is open, which is enough to stop an appointment being forgotten.
//
// Both the patient app (their own events) and the physician app (appointments
// across their panel) reuse this. Callers pass a normalized `items` array; use
// `fromEvents` to build it from raw calendar events.

import { useEffect, useMemo, useRef, useState } from 'react';
import { todayKey } from '../lib/store';

const META = {
  appt: { icon: 'ti-stethoscope', label: 'Appointment' },
  infusion: { icon: 'ti-droplet', label: 'Infusion' },
  imaging: { icon: 'ti-scan', label: 'Imaging' },
  lab: { icon: 'ti-test-pipe', label: 'Lab' },
};
const metaOf = (t) => META[t] || META.appt;

function daysUntil(dateKey) {
  const a = new Date(todayKey() + 'T00:00:00');
  const b = new Date(dateKey + 'T00:00:00');
  return Math.round((b - a) / 86400000);
}
export function relLabel(dateKey) {
  const n = daysUntil(dateKey);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n < 0) return `${-n}d ago`;
  if (n < 7) return `In ${n} days`;
  return new Date(dateKey + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
function timeLabel(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ampm = h >= 12 ? 'pm' : 'am';
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}${m ? ':' + String(m).padStart(2, '0') : ''}${ampm}`;
}

/** Raw calendar events → reminder items, keeping only appointment-like, upcoming ones. */
export function fromEvents(events = [], { horizon = 21, sub } = {}) {
  const today = todayKey();
  return events
    .filter((e) => e.date >= today && daysUntil(e.date) <= horizon && META[e.type])
    .map((e) => ({ id: e.id || `${e.date}-${e.title}`, date: e.date, time: e.time, type: e.type, title: e.title, sub: sub ? sub(e) : e.note }))
    .sort((a, b) => (a.date === b.date ? (a.time || '').localeCompare(b.time || '') : a.date.localeCompare(b.date)));
}

const dismissedKey = 'synapse:remindersDismissed';
const readDismissed = () => { try { return JSON.parse(localStorage.getItem(dismissedKey) || '[]'); } catch { return []; } };

/** Header bell + dropdown. `items` are normalized reminder objects. */
export function ReminderBell({ items = [] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const count = items.length;

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <div className="rem-wrap" ref={ref}>
      <button
        className={`hdr-bell ${count ? 'has' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-label={count ? `${count} upcoming reminder${count === 1 ? '' : 's'}` : 'Reminders'}
        aria-expanded={open}
      >
        <i className="ti ti-bell" />
        {count > 0 && <span className="hdr-bell-dot">{count > 9 ? '9+' : count}</span>}
      </button>

      {open && (
        <div className="rem-pop" role="dialog" aria-label="Upcoming reminders">
          <div className="rem-pop-h">Upcoming</div>
          {count === 0 ? (
            <div className="rem-empty"><i className="ti ti-calendar-check" />Nothing scheduled soon.</div>
          ) : (
            <ul className="rem-list">
              {items.map((it) => {
                const m = metaOf(it.type);
                const soon = daysUntil(it.date) <= 1;
                return (
                  <li key={it.id} className={`rem-item ${soon ? 'soon' : ''}`}>
                    <span className={`rem-ic ${it.type}`}><i className={`ti ${m.icon}`} /></span>
                    <span className="rem-body">
                      <span className="rem-when">{relLabel(it.date)}{it.time ? ` · ${timeLabel(it.time)}` : ''}</span>
                      <span className="rem-title">{it.title}</span>
                      {it.sub && <span className="rem-sub">{it.sub}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** Banner for anything today/tomorrow. Dismissible; the dismissal sticks per item. */
export function ReminderBanner({ items = [] }) {
  const [dismissed, setDismissed] = useState(readDismissed);
  const imminent = useMemo(
    () => items.filter((it) => daysUntil(it.date) <= 1 && !dismissed.includes(it.id)),
    [items, dismissed],
  );
  if (!imminent.length) return null;
  const it = imminent[0];
  const m = metaOf(it.type);
  const dismiss = () => {
    const next = [...dismissed, it.id];
    setDismissed(next);
    try { localStorage.setItem(dismissedKey, JSON.stringify(next.slice(-100))); } catch { /* ignore */ }
  };
  return (
    <div className="rem-banner">
      <span className={`rem-ic ${it.type}`}><i className={`ti ${m.icon}`} /></span>
      <div className="rem-banner-body">
        <div className="rem-banner-top">
          <i className="ti ti-bell-ringing" />Reminder{imminent.length > 1 ? ` · +${imminent.length - 1} more` : ''}
        </div>
        <div className="rem-banner-title">
          {it.title} — {relLabel(it.date).toLowerCase()}{it.time ? ` at ${timeLabel(it.time)}` : ''}
        </div>
        {it.sub && <div className="rem-banner-sub">{it.sub}</div>}
      </div>
      <button className="rem-banner-x" onClick={dismiss} aria-label="Dismiss reminder"><i className="ti ti-x" /></button>
    </div>
  );
}
