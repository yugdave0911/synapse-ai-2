// src/patient/CoachPicker.jsx — "Choose your coach": a grid of the 10 coaches.
// Tapping one applies it immediately (every avatar on screen updates), so the
// patient can preview vibes before closing.
import { useState } from 'react';
import { COACHES, coachById } from './data/coaches';
import { useCoach } from '../lib/coach';
import CoachAvatar from '../components/CoachAvatar';
import RemindersToggle from './RemindersToggle';
import CoachPersonalize from './CoachPersonalize';

export default function CoachPicker({ onClose }) {
  const { coachId, setCoach } = useCoach();
  const [personalizeOpen, setPersonalizeOpen] = useState(false);
  return (
    <div className="coachpick-overlay" onClick={onClose}>
      <div className="coachpick" role="dialog" aria-label="Choose your coach" onClick={(e) => e.stopPropagation()}>
        <div className="coachpick-head">
          <div className="coachpick-head-txt">
            <div className="coachpick-title">Choose your coach</div>
            <div className="coachpick-sub">Same support, different vibe. Switch anytime.</div>
          </div>
          <button className="coachpick-x" onClick={onClose} aria-label="Close"><i className="ti ti-x" /></button>
        </div>

        <div className="coachpick-grid">
          {COACHES.map((c) => {
            const on = c.id === coachId;
            return (
              <button
                key={c.id}
                className={`coachpick-card ${on ? 'on' : ''}`}
                onClick={() => setCoach(c.id)}
                aria-pressed={on}
              >
                {on && <span className="coachpick-check"><i className="ti ti-check" /></span>}
                <CoachAvatar coach={c} size={58} />
                <div className="coachpick-name">{c.name}</div>
                <div className="coachpick-tag">{c.tagline}</div>
                <div className="coachpick-blurb">{c.blurb}</div>
              </button>
            );
          })}
        </div>

        <div className="coachpick-foot">
          <button className="coachpick-tune" onClick={() => setPersonalizeOpen(true)}>
            <i className="ti ti-adjustments-horizontal" />Tune how {coachById(coachId).name} talks to you
          </button>
          <RemindersToggle coachName={coachById(coachId).name} />
          <button className="bp2 coachpick-done" onClick={onClose}><i className="ti ti-check" />Done</button>
        </div>
      </div>

      {personalizeOpen && <CoachPersonalize onClose={() => setPersonalizeOpen(false)} />}
    </div>
  );
}
