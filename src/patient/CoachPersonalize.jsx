// src/patient/CoachPersonalize.jsx — "Tune your coach".
// Lets the patient shape HOW the coach talks to them (style dials + a free-text
// "about me") and WHAT it remembers about them across chats. All of it is sent
// to coach.mjs and woven into the prompt. (Habit-based tuning is automatic and
// happens server-side, so it needs no controls here.)
import { useState } from 'react';
import { useCoach } from '../lib/coach';
import { useCoachPrefs } from '../lib/coachPrefs';
import CoachAvatar from '../components/CoachAvatar';

const DIALS = [
  { key: 'detail', label: 'How much to say', opts: [['brief', 'Brief'], ['balanced', 'Balanced'], ['detailed', 'Detailed']] },
  { key: 'push', label: 'Encouragement', opts: [['gentle', 'Gentle'], ['balanced', 'Balanced'], ['direct', 'Direct push']] },
  { key: 'humor', label: 'Humour', opts: [['none', 'None'], ['some', 'A little'], ['playful', 'Playful']] },
];

export default function CoachPersonalize({ onClose }) {
  const { coach } = useCoach();
  const { prefs, setPref, addMemory, removeMemory } = useCoachPrefs();
  const [mem, setMem] = useState('');

  function add() { if (mem.trim()) { addMemory(mem); setMem(''); } }

  return (
    <div className="coachpick-overlay" onClick={onClose}>
      <div className="coachpick coachpers" role="dialog" aria-label="Tune your coach" onClick={(e) => e.stopPropagation()}>
        <div className="coachpick-head">
          <span className="coachpers-ava"><CoachAvatar coach={coach} size={40} /></span>
          <div className="coachpick-head-txt">
            <div className="coachpick-title">Tune {coach.name}</div>
            <div className="coachpick-sub">Shape how your coach talks to you. Changes apply right away.</div>
          </div>
          <button className="coachpick-x" onClick={onClose} aria-label="Close"><i className="ti ti-x" /></button>
        </div>

        <div className="coachpers-body">
          {DIALS.map((d) => (
            <div className="coachpers-dial" key={d.key}>
              <div className="coachpers-dial-l">{d.label}</div>
              <div className="coachpers-seg">
                {d.opts.map(([val, lbl]) => (
                  <button
                    key={val}
                    className={`coachpers-seg-btn ${prefs[d.key] === val ? 'on' : ''}`}
                    onClick={() => setPref(d.key, val)}
                    aria-pressed={prefs[d.key] === val}
                  >{lbl}</button>
                ))}
              </div>
            </div>
          ))}

          <div className="coachpers-field">
            <label className="mind-label">What should your coach know about you?</label>
            <textarea
              className="mind-input"
              rows={3}
              placeholder="Your goals, what motivates you, what to avoid… e.g. “I’m training for a 5k, mornings are hard, please don’t talk about weight.”"
              value={prefs.about}
              onChange={(e) => setPref('about', e.target.value)}
            />
          </div>

          <div className="coachpers-field">
            <label className="mind-label">Things to remember</label>
            <p className="coachpers-hint">Facts your coach keeps in mind every time you chat.</p>
            <div className="coachpers-memadd">
              <input
                className="mind-input"
                placeholder="e.g. I have an exam next week"
                value={mem}
                onChange={(e) => setMem(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && add()}
              />
              <button className="bp2 coachpers-add" onClick={add} disabled={!mem.trim()}><i className="ti ti-plus" /></button>
            </div>
            {prefs.memory.length > 0 && (
              <ul className="coachpers-memlist">
                {prefs.memory.map((m) => (
                  <li key={m} className="coachpers-mem">
                    <i className="ti ti-point" /><span>{m}</span>
                    <button className="coachpers-mem-x" onClick={() => removeMemory(m)} aria-label={`Forget: ${m}`}><i className="ti ti-x" /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="coachpick-foot">
          <button className="bp2 coachpick-done" onClick={onClose}><i className="ti ti-check" />Done</button>
        </div>
      </div>
    </div>
  );
}
