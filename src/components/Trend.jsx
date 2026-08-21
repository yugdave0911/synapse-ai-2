// src/components/Trend.jsx — the small shared pieces every trend section uses:
// a range toggle, a stat tile row, a direction pill, an inline sparkline and a
// friendly empty state. Kept dependency-free (the sparkline is plain SVG) so the
// Home tiles stay cheap — Chart.js is only paid for on the detail tabs.

/**
 * The Log / Trends / History switch every tracker screen uses.
 *
 * Trends used to sit at the bottom of each tracker as one long scroll, so on a
 * phone the charts were several swipes below the thing you actually opened the
 * screen to do. Splitting them into named views keeps each screen to one job,
 * and means the charts only mount when you ask for them.
 *
 * `logIcon` is the only thing that varies per screen — the tab a screen opens
 * on should look like that screen.
 */
export function viewsFor(logIcon = 'ti-pencil') {
  return [
    { key: 'log', label: 'Log', icon: logIcon },
    { key: 'trends', label: 'Trends', icon: 'ti-chart-line' },
    { key: 'history', label: 'History', icon: 'ti-history' },
  ];
}

export function ViewTabs({ value, onChange, items }) {
  return (
    <div className="seg" role="tablist" aria-label="View">
      {items.map((v) => (
        <button
          key={v.key}
          role="tab"
          aria-selected={value === v.key}
          className={`seg-btn ${value === v.key ? 'active' : ''}`}
          onClick={() => onChange(v.key)}
        >
          <i className={`ti ${v.icon}`} /><span>{v.label}</span>
        </button>
      ))}
    </div>
  );
}

/** 7 / 30 / 90 range toggle. */
export function RangeToggle({ value, onChange, options = [7, 30, 90] }) {
  return (
    <div className="rng" role="tablist" aria-label="Time range">
      {options.map((n) => (
        <button
          key={n}
          role="tab"
          aria-selected={value === n}
          className={`rng-b ${value === n ? 'on' : ''}`}
          onClick={() => onChange(n)}
        >
          {n}d
        </button>
      ))}
    </div>
  );
}

/** Direction pill — colour follows meaning, and the arrow repeats it so the
 *  state never rests on colour alone. */
export function TrendPill({ trend }) {
  if (!trend) return null;
  const icon = trend.dir === 'up' ? 'ti-trending-up' : trend.dir === 'down' ? 'ti-trending-down' : 'ti-minus';
  return (
    <span className={`tpill ${trend.tone}`}>
      <i className={`ti ${icon}`} />
      {trend.label}
    </span>
  );
}

/** Row of headline numbers. items: [{ label, value, unit? }] */
export function StatRow({ items }) {
  return (
    <div className="ss">
      {items.map((it) => (
        <div className="sb" key={it.label}>
          <div className="sv3">
            {it.value}
            {it.unit ? <span className="sv3-unit">{it.unit}</span> : null}
          </div>
          <div className="sl2">{it.label}</div>
        </div>
      ))}
    </div>
  );
}

/**
 * Inline sparkline. `data` is (number|null)[] — nulls are gaps and are simply
 * not drawn, so a missed day doesn't read as a drop to zero.
 */
export function Sparkline({ data = [], width = 96, height = 30, color = 'var(--primary)', fill = true }) {
  const pts = data.map((v, i) => ({ v, i })).filter((p) => p.v != null);
  if (pts.length < 2) {
    return (
      <svg className="spark" viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true">
        <line x1="0" y1={height - 2} x2={width} y2={height - 2} stroke="var(--border2)" strokeWidth="1.5" strokeDasharray="3 3" />
      </svg>
    );
  }
  const vals = pts.map((p) => p.v);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const n = Math.max(data.length - 1, 1);
  const x = (i) => (i / n) * (width - 3) + 1.5;
  const y = (v) => height - 3 - ((v - min) / span) * (height - 7);
  const line = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  return (
    <svg className="spark" viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true">
      {fill && (
        <path
          d={`${line} L${x(last.i).toFixed(1)} ${height} L${x(pts[0].i).toFixed(1)} ${height} Z`}
          fill="var(--chart-fill)"
        />
      )}
      <path d={line} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(last.i)} cy={y(last.v)} r="2.6" fill={color} />
    </svg>
  );
}

/** Empty state for a trend that has nothing to draw yet. */
export function TrendEmpty({ icon = 'ti-chart-line', title, hint }) {
  return (
    <div className="trend-empty">
      <i className={`ti ${icon}`} />
      <b>{title}</b>
      <span>{hint}</span>
    </div>
  );
}

/** Section wrapper: title + optional range toggle + body. */
export function TrendCard({ icon, title, right, children }) {
  return (
    <div className="card">
      <div className="ct trend-ct">
        {icon && <i className={`ti ${icon}`} />}
        <span className="trend-ct-t">{title}</span>
        {right}
      </div>
      {children}
    </div>
  );
}
