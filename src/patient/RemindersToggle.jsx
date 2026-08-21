// src/patient/RemindersToggle.jsx — the "get reminders from your coach" switch,
// reused in the coach picker, the first-run intro, and Profile. Bound to the
// shared reminders preference so flipping it anywhere updates everywhere.
import { useRemindersEnabled, setRemindersEnabled } from '../lib/reminders';

export default function RemindersToggle({ coachName, className = '' }) {
  const on = useRemindersEnabled();
  return (
    <button
      className={`rem-switch ${on ? 'on' : ''} ${className}`}
      onClick={() => setRemindersEnabled(!on)}
      role="switch"
      aria-checked={on}
    >
      <span className="rem-switch-txt">
        <i className="ti ti-bell" />
        <span>
          <span className="rem-switch-lbl">Coach reminders</span>
          <span className="rem-switch-sub">
            {on
              ? `${coachName || 'Your coach'} will nudge you at helpful moments`
              : 'Turn on for gentle, well-timed nudges'}
          </span>
        </span>
      </span>
      <span className="rem-switch-track"><span className="rem-switch-knob" /></span>
    </button>
  );
}
