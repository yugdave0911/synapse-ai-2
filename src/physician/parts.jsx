// src/physician/parts.jsx — small pieces shared by the roster and the focus view.

const TONE_VAR = { good: 'var(--green-fill)', warn: 'var(--amber-fill)', bad: 'var(--red-fill)' };

/** Circular score dial (out of 100). Colour follows the band. */
export function ScoreDial({ score, band, size = 96, stroke = 8 }) {
  const R = (size - stroke) / 2;
  const C = 2 * Math.PI * R;
  const pct = Math.max(0, Math.min(100, score)) / 100;
  const color = TONE_VAR[band.tone];
  return (
    <div className="dial" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke="var(--bg3)" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={R} fill="none" stroke={color} strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="dial-num" style={{ fontSize: size * 0.3 }}>
        {score}<span>/100</span>
      </div>
    </div>
  );
}

/** Compact score chip for the roster rows. */
export function ScoreChip({ score, band, trend }) {
  const arrow = trend.dir === 'up' ? 'ti-trending-up' : trend.dir === 'down' ? 'ti-trending-down' : 'ti-minus';
  return (
    <span className={`score-chip band-${band.tone}`}>
      <b>{score}</b>
      <i className={`ti ${arrow}`} />
    </span>
  );
}

/** Weighted component breakdown — how the number was built. */
export function Breakdown({ components }) {
  return (
    <ul className="brk">
      {components.map((c) => (
        <li key={c.key} className={`brk-row ${c.available ? '' : 'na'}`}>
          <span className="brk-l">{c.label}</span>
          <span className="brk-bar">
            {c.available
              ? <span style={{ width: `${c.score}%`, background: barColor(c.score) }} />
              : null}
          </span>
          <span className="brk-n">{c.available ? c.score : '—'}</span>
        </li>
      ))}
    </ul>
  );
}
function barColor(s) {
  if (s >= 80) return 'var(--green-fill)';
  if (s >= 60) return 'var(--green-fill)';
  if (s >= 40) return 'var(--amber-fill)';
  return 'var(--red-fill)';
}

/** Triage flags. `watch` reads loud, `info` quiet. */
export function FlagPills({ flags, max }) {
  if (!flags.length) return null;
  const shown = max ? flags.slice(0, max) : flags;
  const extra = max ? flags.length - shown.length : 0;
  return (
    <span className="flags">
      {shown.map((f, i) => (
        <span key={i} className={`flag flag-${f.level}`}>
          <i className={`ti ${f.level === 'watch' ? 'ti-alert-triangle' : 'ti-info-circle'}`} />
          {f.label}
        </span>
      ))}
      {extra > 0 && <span className="flag flag-more">+{extra}</span>}
    </span>
  );
}

/** Round avatar with a stable per-patient hue. */
export function PatientAvatar({ patient, size = 40 }) {
  const hues = ['#A84E3B', '#5B6E92', '#5C7F4A', '#8C5A73', '#9A6E28', '#4C7340', '#6B5E8A', '#7A5A3C', '#A0483A', '#5A7350'];
  const bg = hues[patient.hue % hues.length];
  return (
    <span className="pt-avatar" style={{ width: size, height: size, background: bg, fontSize: size * 0.36 }}>
      {patient.initials}
    </span>
  );
}
