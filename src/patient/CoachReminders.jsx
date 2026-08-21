// src/patient/CoachReminders.jsx — the coach's in-the-moment nudge on Home.
// Shows the single most relevant reminder right now (see lib/reminders.js),
// voiced by and attributed to the chosen coach, with a one-tap action. Silent
// when reminders are off, when nothing applies, or once dismissed for the day.
import { useMemo, useState } from 'react';
import { buildReminders, useRemindersEnabled } from '../lib/reminders';
import CoachAvatar from '../components/CoachAvatar';

const DKEY = 'synapse:coachRemDismissed';
const readDismissed = () => { try { return JSON.parse(localStorage.getItem(DKEY) || '[]'); } catch { return []; } };

export default function CoachReminders({ ctx, coach, go }) {
  const enabled = useRemindersEnabled();
  const [dismissed, setDismissed] = useState(readDismissed);
  const all = useMemo(() => buildReminders(ctx), [ctx]);

  if (!enabled) return null;
  const active = all.filter((r) => !dismissed.includes(r.id));
  if (!active.length) return null;

  const r = active[0];
  const more = active.length - 1;
  const dismiss = () => {
    const next = [...dismissed, r.id];
    setDismissed(next);
    try { localStorage.setItem(DKEY, JSON.stringify(next.slice(-60))); } catch { /* ignore */ }
  };

  return (
    <div className="coachrem">
      <span className="coachrem-ava"><CoachAvatar coach={coach} size={40} /></span>
      <div className="coachrem-body">
        <div className="coachrem-top">
          {coach.name}
          {more > 0 && <span className="coachrem-more">+{more} more</span>}
        </div>
        <div className="coachrem-text">{r.text}</div>
        {r.tab && (
          <button className="coachrem-cta" onClick={() => go && go(r.tab)}>
            <i className={`ti ${r.icon}`} />{r.cta || 'Open'}
          </button>
        )}
      </div>
      <button className="coachrem-x" onClick={dismiss} aria-label="Dismiss reminder"><i className="ti ti-x" /></button>
    </div>
  );
}
