// src/patient/CoachIntro.jsx — first-run "meet your coach" welcome.
// Shown once, the first time a patient reaches the app before they've picked a
// coach. Unlike the picker (applies on tap), the intro holds the choice locally
// and only commits on "Start with …", which also marks them as having chosen so
// this never shows again.
import { useState } from 'react';
import { COACHES, DEFAULT_COACH, coachById } from './data/coaches';
import { setCoach } from '../lib/coach';
import CoachAvatar from '../components/CoachAvatar';
import RemindersToggle from './RemindersToggle';

export default function CoachIntro({ onDone }) {
  const [sel, setSel] = useState(DEFAULT_COACH);
  const chosen = coachById(sel);

  function confirm() {
    setCoach(sel);
    onDone();
  }

  return (
    <div className="coachintro-overlay">
      <div className="coachintro">
        <div className="coachintro-hero">
          <div className="coachintro-kicker">Welcome to SYNAPSE</div>
          <div className="coachintro-title">Meet your coach</div>
          <p className="coachintro-sub">
            Your AI buddy for the journey — a daily check-in, a little encouragement,
            and someone in your corner. Pick whoever feels right. You can switch anytime.
          </p>
        </div>

        <div className="coachpick-grid coachintro-grid">
          {COACHES.map((c) => (
            <button
              key={c.id}
              className={`coachpick-card ${c.id === sel ? 'on' : ''}`}
              onClick={() => setSel(c.id)}
              aria-pressed={c.id === sel}
            >
              {c.id === sel && <span className="coachpick-check"><i className="ti ti-check" /></span>}
              <CoachAvatar coach={c} size={58} />
              <div className="coachpick-name">{c.name}</div>
              <div className="coachpick-tag">{c.tagline}</div>
              <div className="coachpick-blurb">{c.blurb}</div>
            </button>
          ))}
        </div>

        <div className="coachintro-foot">
          <RemindersToggle coachName={chosen.name} />
          <button className="bp2 coachintro-go" onClick={confirm}>
            <i className="ti ti-sparkles" />Start with {chosen.name}
          </button>
        </div>
      </div>
    </div>
  );
}
