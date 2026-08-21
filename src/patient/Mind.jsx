// src/patient/Mind.jsx — the "Calm" tab: mental-health exercises.
//
// A dedicated, low-friction space for the mind, separate from physical Exercise:
//   1. Breathing — an animated box-breathing (and 4-7-8) player, the centrepiece.
//   2. Grounding — the 5-4-3-2-1 senses exercise as a gentle stepper.
//   3. Reframe   — a tiny CBT tool: notice a worry, then a kinder way to see it.
//   4. Gratitude — three good things.
//
// Reframe + gratitude persist to localStorage (per user) so there is nothing new
// to migrate server-side; breathing/grounding are in-the-moment and ephemeral.
import { useEffect, useMemo, useRef, useState } from 'react';
import { getUid } from '../lib/auth';
import { todayKey } from '../lib/store';

// ---------- breathing techniques ----------
// Each phase: label, seconds, and the circle's target scale (big = full breath).
const TECHNIQUES = {
  box: {
    name: 'Box breathing', hint: '4 · 4 · 4 · 4 — calm and steady',
    phases: [
      { key: 'in',    label: 'Breathe in',  dur: 4, scale: 1 },
      { key: 'hold1', label: 'Hold',        dur: 4, scale: 1 },
      { key: 'out',   label: 'Breathe out', dur: 4, scale: 0.42 },
      { key: 'hold2', label: 'Hold',        dur: 4, scale: 0.42 },
    ],
  },
  relax: {
    name: '4-7-8', hint: '4 · 7 · 8 — for winding down',
    phases: [
      { key: 'in',   label: 'Breathe in',  dur: 4, scale: 1 },
      { key: 'hold1', label: 'Hold',       dur: 7, scale: 1 },
      { key: 'out',  label: 'Breathe out', dur: 8, scale: 0.42 },
    ],
  },
};

function Breathing() {
  const [techKey, setTechKey] = useState('box');
  const [running, setRunning] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(null);
  const [cycles, setCycles] = useState(0);

  const tech = TECHNIQUES[techKey];
  const phases = tech.phases;
  const phase = phases[phaseIdx];

  // Reset the countdown whenever a new phase begins (or we start).
  useEffect(() => {
    if (running) setSecondsLeft(phases[phaseIdx].dur);
  }, [phaseIdx, running, phases]);

  // One-second heartbeat: decrement, and at the end of a phase advance to the
  // next (counting a full cycle when we wrap back to the first phase).
  useEffect(() => {
    if (!running || secondsLeft == null) return;
    const t = setTimeout(() => {
      if (secondsLeft <= 1) {
        const next = (phaseIdx + 1) % phases.length;
        if (next === 0) setCycles((c) => c + 1);
        setPhaseIdx(next);
      } else {
        setSecondsLeft(secondsLeft - 1);
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [running, secondsLeft, phaseIdx, phases]);

  function toggle() {
    if (running) { setRunning(false); return; }
    setPhaseIdx(0);
    setRunning(true);
  }
  function reset() {
    setRunning(false);
    setPhaseIdx(0);
    setSecondsLeft(null);
    setCycles(0);
  }
  function pick(k) {
    if (k === techKey) return;
    reset();
    setTechKey(k);
  }

  const scale = running ? phase.scale : 0.6;
  const dur = running ? phase.dur : 1;

  return (
    <div className="card">
      <div className="ct"><i className="ti ti-lungs" />Breathe</div>

      <div className="mind-tech">
        {Object.entries(TECHNIQUES).map(([k, t]) => (
          <button key={k} className={`tab-pill ${k === techKey ? 'active' : ''}`} onClick={() => pick(k)}>{t.name}</button>
        ))}
      </div>
      <div className="mind-tech-hint">{tech.hint}</div>

      <div className="breathe-stage">
        <div className="breathe-rings">
          <span className="breathe-ring r1" />
          <span className="breathe-ring r2" />
          <div
            className="breathe-orb"
            style={{ transform: `scale(${scale})`, transitionDuration: `${dur}s` }}
          >
            <span className="breathe-word">{running ? phase.label : 'Ready'}</span>
            <span className="breathe-count">{running && secondsLeft != null ? secondsLeft : ''}</span>
          </div>
        </div>
      </div>

      <div className="breathe-foot">
        <span className="breathe-cycles">{cycles > 0 ? `${cycles} breath${cycles === 1 ? '' : 's'} done` : 'Follow the circle'}</span>
        <div className="breathe-ctrls">
          {cycles > 0 && <button className="bs breathe-reset" onClick={reset}><i className="ti ti-rotate" />Reset</button>}
          <button className="bp2 breathe-go" onClick={toggle}>
            <i className={`ti ${running ? 'ti-player-pause' : 'ti-player-play'}`} />{running ? 'Pause' : 'Start'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- 5-4-3-2-1 grounding ----------
const SENSES = [
  { n: 5, sense: 'see',   verb: 'can see',   icon: 'ti-eye' },
  { n: 4, sense: 'feel',  verb: 'can feel',  icon: 'ti-hand-finger' },
  { n: 3, sense: 'hear',  verb: 'can hear',  icon: 'ti-ear' },
  { n: 2, sense: 'smell', verb: 'can smell', icon: 'ti-flame' },
  { n: 1, sense: 'taste', verb: 'can taste', icon: 'ti-lemon-2' },
];

function Grounding() {
  const [step, setStep] = useState(-1); // -1 = intro, SENSES.length = done
  const active = step >= 0 && step < SENSES.length ? SENSES[step] : null;

  return (
    <div className="card">
      <div className="ct"><i className="ti ti-anchor" />Ground yourself</div>
      {step === -1 ? (
        <>
          <p className="mind-lead">Feeling anxious or far away? The 5-4-3-2-1 exercise brings you back to right now, one sense at a time.</p>
          <button className="wscore-focus-cta" onClick={() => setStep(0)}><i className="ti ti-player-play" />Begin</button>
        </>
      ) : active ? (
        <div className="ground-step">
          <div className="ground-num">{active.n}</div>
          <div className="ground-prompt">
            things you <b>{active.verb}</b>
          </div>
          <i className={`ti ${active.icon} ground-icon`} />
          <div className="ground-dots">
            {SENSES.map((_, i) => <span key={i} className={`ground-dot ${i <= step ? 'on' : ''}`} />)}
          </div>
          <button className="bp2 ground-next" onClick={() => setStep(step + 1)}>
            {step === SENSES.length - 1 ? 'Finish' : 'Noticed them · next'} <i className="ti ti-arrow-right" />
          </button>
        </div>
      ) : (
        <div className="ground-done">
          <i className="ti ti-circle-check" />
          <b>You’re here, now.</b>
          <span>Notice how your body feels a little steadier.</span>
          <button className="bs" onClick={() => setStep(-1)}><i className="ti ti-rotate" />Again</button>
        </div>
      )}
    </div>
  );
}

// ---------- journaling (reframe + gratitude), stored locally ----------
function loadStore() {
  try { return JSON.parse(localStorage.getItem(`synapse:mind:${getUid()}`) || '{}'); }
  catch { return {}; }
}
function saveStore(next) {
  try { localStorage.setItem(`synapse:mind:${getUid()}`, JSON.stringify(next)); } catch { /* ignore */ }
}

const REFRAME_EXAMPLES = [
  'I’ll never keep up',
  'One flare means I’m getting worse',
  'I have to do it all today',
];

function Reframe() {
  const [store, setStore] = useState(loadStore);
  const [worry, setWorry] = useState('');
  const [kinder, setKinder] = useState('');
  const list = store.reframes || [];

  function save() {
    if (!worry.trim() || !kinder.trim()) return;
    const entry = { date: todayKey(), worry: worry.trim(), kinder: kinder.trim() };
    const next = { ...store, reframes: [entry, ...list].slice(0, 20) };
    setStore(next); saveStore(next);
    setWorry(''); setKinder('');
  }

  return (
    <div className="card">
      <div className="ct"><i className="ti ti-refresh-dot" />Reframe a worry</div>
      <p className="mind-lead">Name a heavy thought, then find a kinder or more balanced way to hold it. This is a CBT skill — it gets easier with practice.</p>

      <label className="mind-label">What’s the thought?</label>
      <div className="mind-chips">
        {REFRAME_EXAMPLES.map((e) => (
          <button key={e} className="tab-pill" onClick={() => setWorry(e)}>{e}</button>
        ))}
      </div>
      <textarea className="mind-input" rows={2} placeholder="e.g. I’m falling behind everyone" value={worry} onChange={(e) => setWorry(e.target.value)} />

      <label className="mind-label">A kinder / more balanced view</label>
      <textarea className="mind-input" rows={2} placeholder="e.g. I’m doing a lot while managing my health — that counts" value={kinder} onChange={(e) => setKinder(e.target.value)} />

      <button className="bp2 mind-save" onClick={save} disabled={!worry.trim() || !kinder.trim()}>
        <i className="ti ti-check" />Save reframe
      </button>

      {list.length > 0 && (
        <ul className="mind-log">
          {list.slice(0, 3).map((r, i) => (
            <li key={i} className="mind-log-item">
              <span className="mind-log-was">“{r.worry}”</span>
              <span className="mind-log-now"><i className="ti ti-arrow-right" />{r.kinder}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Gratitude() {
  const [store, setStore] = useState(loadStore);
  const [vals, setVals] = useState(['', '', '']);
  const list = store.gratitude || [];
  const set = (i, v) => setVals((a) => a.map((x, j) => (j === i ? v : x)));

  function save() {
    const items = vals.map((v) => v.trim()).filter(Boolean);
    if (!items.length) return;
    const entry = { date: todayKey(), items };
    const next = { ...store, gratitude: [entry, ...list].slice(0, 20) };
    setStore(next); saveStore(next);
    setVals(['', '', '']);
  }

  const recent = list[0];

  return (
    <div className="card">
      <div className="ct"><i className="ti ti-seeding" />Three good things</div>
      <p className="mind-lead">Small or big — noticing what went okay trains your brain to spot more of it.</p>
      {[0, 1, 2].map((i) => (
        <div className="mind-grat-row" key={i}>
          <span className="mind-grat-n">{i + 1}</span>
          <input className="mind-input" placeholder={i === 0 ? 'Something that went okay today' : 'Another…'} value={vals[i]} onChange={(e) => set(i, e.target.value)} />
        </div>
      ))}
      <button className="bp2 mind-save" onClick={save} disabled={!vals.some((v) => v.trim())}>
        <i className="ti ti-check" />Save
      </button>
      {recent && recent.date === todayKey() && (
        <div className="mind-grat-recent">
          <i className="ti ti-mood-heart" />Today: {recent.items.join(' · ')}
        </div>
      )}
    </div>
  );
}

export default function Mind({ go }) {
  const hour = useMemo(() => new Date().getHours(), []);
  const lead = hour < 12 ? 'A calm start to the day.' : hour < 18 ? 'A moment to reset.' : 'Unwind before the day ends.';

  return (
    <div className="sec active">
      <div className="card mind-hero">
        <div className="mind-hero-title"><i className="ti ti-yoga" />Calm</div>
        <p>{lead} A few minutes here can ease stress, steady your breathing, and lift a heavy mood. Nothing is tracked — this space is just for you.</p>
        {go && (
          <button className="mind-hero-mood" onClick={() => go('mood')}>
            <i className="ti ti-mood-smile" />Check in with your mood
          </button>
        )}
      </div>

      <Breathing />
      <Grounding />
      <Reframe />
      <Gratitude />

      <div className="mind-footnote">
        <i className="ti ti-lifebuoy" />
        <span>If things ever feel like too much, you don’t have to handle it alone — talk to someone you trust, or reach a crisis line (call or text <b>988</b> in the US).</span>
      </div>
    </div>
  );
}
