// src/patient/RelapseChecker.jsx
// The interactive relapse symptom-checker. Renders only its inner content —
// the Emergency tab wraps it in a collapsible section (the .ecc card + "Am I
// having a relapse?" header live there), so this component stays chrome-free.
import { useState } from 'react';
import { relapseSx } from './data/medical';

const SERIOUS = ['vision', 'weakness', 'speech', 'facial'];

export default function RelapseChecker() {
  const [checked, setChecked] = useState({});
  const [duration, setDuration] = useState({});
  const [result, setResult] = useState(null);

  function toggle(key) {
    const on = !checked[key];
    setChecked({ ...checked, [key]: on });
    if (!on) setDuration({ ...duration, [key]: 0 });
  }

  function evaluate() {
    const active = relapseSx.filter((s) => checked[s.key]);
    const longSx = active.filter((s) => (duration[s.key] || 0) >= 2);
    const hasSeriousLong = longSx.some((s) => SERIOUS.includes(s.key));

    if (!active.length) {
      setResult({ cls: 'rn', icon: 'ti-circle-check', title: 'No active symptoms', body: 'No symptoms selected.' });
    } else if (hasSeriousLong) {
      setResult({ cls: 'rc', icon: 'ti-urgent', title: 'Possible relapse - contact care team now', body: 'You have serious symptoms lasting more than 24 hours. Call your neurology team or go to the ER.' });
    } else if (longSx.length >= 2) {
      setResult({ cls: 'ra', icon: 'ti-alert-circle', title: 'Likely relapse - call your neurologist', body: 'Multiple symptoms lasting more than 24 hours. Contact your neurology office today.' });
    } else if (longSx.length === 1) {
      setResult({ cls: 'rw', icon: 'ti-eye', title: 'Monitor closely', body: 'One symptom lasting more than 24 hours. Call your neurologist if it persists or worsens.' });
    } else {
      setResult({ cls: 'rw', icon: 'ti-clock', title: 'Too early to tell', body: 'Symptoms present less than 24 hours. Rest, stay cool, hydrate. Call your care team if symptoms persist beyond 24 hours.' });
    }
  }

  return (
    <>
      <div className="tip warn" style={{ marginTop: 0 }}>
        <i className="ti ti-alert-circle" />A relapse is a new or worsening neurological symptom lasting more than 24 hours, not caused by fever or illness.
      </div>
      <div style={{ fontSize: 'var(--fs-2)', color: 'var(--text2)', margin: '10px 0' }}>
        Toggle symptoms you're experiencing and how long they've lasted, then evaluate.
      </div>
      <div id="relapse-symptoms">
        {relapseSx.map((s) => (
          <div key={s.key} className="sr2">
            <label className="tw">
              <input type="checkbox" checked={!!checked[s.key]} onChange={() => toggle(s.key)} />
              <span className="tsl" />
            </label>
            <span className="sl">{s.label}</span>
            {checked[s.key] && (
              <select
                className="ds"
                value={duration[s.key] || 0}
                onChange={(e) => setDuration({ ...duration, [s.key]: parseInt(e.target.value) })}
                style={{ display: 'block' }}
              >
                <option value="0">Duration</option>
                <option value="1">Less than 24 hrs</option>
                <option value="2">1-3 days</option>
                <option value="3">4-7 days</option>
                <option value="4">Over 1 week</option>
              </select>
            )}
          </div>
        ))}
      </div>
      {result && (
        <div id="relapse-result">
          <div className={`rr ${result.cls}`}>
            <div className="rt"><i className={`ti ${result.icon}`} />{result.title}</div>
            {result.body}
          </div>
        </div>
      )}
      <button className="bp2" style={{ marginTop: 14 }} onClick={evaluate}>
        <i className="ti ti-search" /> Evaluate my symptoms
      </button>
      <div style={{ fontSize: 'var(--fs-1)', color: 'var(--text2)', marginTop: 10, textAlign: 'center' }}>
        This tool does not replace medical advice.
      </div>
    </>
  );
}
