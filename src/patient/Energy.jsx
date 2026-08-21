// src/patient/Energy.jsx — daily energy on a 0–10 scale.
//
// Fatigue is one of the most disabling MS symptoms and the hardest to describe
// to a clinician, so this is deliberately a single, low-effort number: tap a
// value, optionally add a note, done. Below the log it charts the trend and —
// where there's enough overlap — how energy tracks against sleep, movement and
// mood, which is the question patients actually ask ("does sleeping more help?").
import { useMemo, useState } from 'react';
import { useDatedRows, useDailyLog, todayKey } from '../lib/store';
import ScreenSkeleton from '../components/ScreenSkeleton';
import TrendChart from '../components/TrendChart';
import { RangeToggle, TrendPill, StatRow, TrendEmpty, TrendCard, Sparkline, ViewTabs, viewsFor } from '../components/Trend';
import { lastDays, shortDate, dailySeries, weeklyBuckets, trendIndicator, seriesAvg } from '../lib/trends';
import { useDismiss } from '../lib/useDismiss';

// Anchors so the bare 0–10 scale means something consistent day to day.
const ANCHORS = [
  { at: 0, label: 'Running on empty' },
  { at: 3, label: 'Low — pacing myself' },
  { at: 5, label: 'Okay, managing' },
  { at: 7, label: 'Good energy' },
  { at: 10, label: 'Full tank' },
];
const anchorFor = (n) => {
  if (n == null) return '';
  let best = ANCHORS[0];
  for (const a of ANCHORS) if (n >= a.at) best = a;
  return best.label;
};
// Warm → strong across the scale; low energy reads amber, high reads green.
// Two roles for the same scale. colorFor is the ACCENT — used as text on the
// card, so it must stay legible-as-text (light in dark mode). fillFor is the
// SURFACE under white text (scale button, history pip); those tokens must stay
// dark in BOTH themes or the white number vanishes. See the colour-role split.
const colorFor = (n) => (n == null ? 'var(--text3)' : n <= 3 ? 'var(--amber)' : n <= 6 ? 'var(--primary)' : 'var(--green)');
const fillFor = (n) => (n == null ? 'var(--text3)' : n <= 3 ? 'var(--amber-fill)' : n <= 6 ? 'var(--primary-fill)' : 'var(--green-fill)');

const fmtDate = (iso) => {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
};

export default function Energy() {
  const { rows: log, upsert, loading } = useDatedRows('energyLog', 'energy_logs');
  const { rows: sleepRows } = useDatedRows('sleepLog', 'sleep_logs');
  const { rows: moodRows } = useDatedRows('moodLog', 'mood_logs');
  const { history: exHist } = useDailyLog('exerciseLog', 'exercise_logs');

  const [view, setView] = useState('log');
  const [tipDismissed, dismissTip] = useDismiss('energy');
  const [range, setRange] = useState(30);
  const [date, setDate] = useState(todayKey());
  const [score, setScore] = useState(null);
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState(false);

  const todayRow = log.find((r) => r.date === todayKey());

  function save() {
    if (score == null) return;
    upsert({ date, score, note: note.trim() });
    setSaved(true);
    setScore(null);
    setNote('');
    setTimeout(() => setSaved(false), 2000);
  }

  // ---------- trends ----------
  const series = useMemo(
    () => dailySeries(log, { days: range, dateOf: (r) => r.date, valueOf: (r) => r.score, agg: 'avg' }),
    [log, range],
  );
  const weekly = useMemo(() => weeklyBuckets(series, 'avg'), [series]);
  const trend = useMemo(() => trendIndicator(series, { higherIsBetter: true }), [series]);
  const spark7 = useMemo(
    () => dailySeries(log, { days: 7, dateOf: (r) => r.date, valueOf: (r) => r.score, agg: 'avg' }).map((p) => p.value),
    [log],
  );
  const weekAvg = useMemo(
    () => seriesAvg(dailySeries(log, { days: 7, dateOf: (r) => r.date, valueOf: (r) => r.score, agg: 'avg' })),
    [log],
  );

  // distribution across low / medium / high
  const dist = useMemo(() => {
    const cutoff = lastDays(range)[0];
    const b = { low: 0, mid: 0, high: 0 };
    for (const r of log) {
      if (r.date < cutoff || r.score == null) continue;
      if (r.score <= 3) b.low++; else if (r.score <= 6) b.mid++; else b.high++;
    }
    return b;
  }, [log, range]);
  const distTotal = dist.low + dist.mid + dist.high;

  // How energy lines up with sleep / movement / mood on the same day. Only shown
  // once there are enough shared days for the comparison to mean anything.
  const correlation = useMemo(() => {
    const byEnergy = new Map(log.map((r) => [r.date, r.score]));
    const pairs = { sleep: [], move: [], mood: [] };
    for (const r of sleepRows) if (byEnergy.has(r.date) && r.hrs != null) pairs.sleep.push([r.hrs, byEnergy.get(r.date)]);
    for (const r of moodRows) if (byEnergy.has(r.date) && r.score != null) pairs.mood.push([r.score, byEnergy.get(r.date)]);
    for (const [d, arr] of Object.entries(exHist || {})) {
      if (!byEnergy.has(d)) continue;
      pairs.move.push([(arr || []).reduce((s, e) => s + (e.dur || 0), 0), byEnergy.get(d)]);
    }
    const r2 = (xs) => {
      if (xs.length < 5) return null;
      const n = xs.length;
      const mx = xs.reduce((a, [x]) => a + x, 0) / n;
      const my = xs.reduce((a, [, y]) => a + y, 0) / n;
      let num = 0, dx = 0, dy = 0;
      for (const [x, y] of xs) { num += (x - mx) * (y - my); dx += (x - mx) ** 2; dy += (y - my) ** 2; }
      if (!dx || !dy) return null;
      return num / Math.sqrt(dx * dy);
    };
    return { sleep: r2(pairs.sleep), move: r2(pairs.move), mood: r2(pairs.mood), counts: { sleep: pairs.sleep.length, move: pairs.move.length, mood: pairs.mood.length } };
  }, [log, sleepRows, moodRows, exHist]);

  const corrRows = [
    { key: 'sleep', label: 'More sleep', icon: 'ti-moon' },
    { key: 'move', label: 'More movement', icon: 'ti-run' },
    { key: 'mood', label: 'Better mood', icon: 'ti-mood-smile' },
  ].filter((c) => correlation[c.key] != null);

  const labels = series.map((p) => shortDate(p.key));
  const history = log.slice().reverse().slice(0, 10);
  const hasData = log.length > 0;

  if (loading) return <ScreenSkeleton chart rows={2} />;

  return (
    <div className="sec active">
      {!tipDismissed && (
        <div className="tip tip-dismiss">
          <i className="ti ti-bolt" />Fatigue is one of the most common MS symptoms — and one of the hardest to put into words. A daily number gives your care team something concrete to work with.
          <button className="tip-x" onClick={dismissTip} aria-label="Dismiss"><i className="ti ti-x" /></button>
        </div>
      )}

      {todayRow && (
        <div className="card">
          <div className="ct"><i className="ti ti-bolt" />Today</div>
          <div className="energy-today">
            <span className="energy-today-num" style={{ color: colorFor(todayRow.score) }}>{todayRow.score}<em>/10</em></span>
            <span className="energy-today-lbl">{anchorFor(todayRow.score)}</span>
          </div>
        </div>
      )}

      <ViewTabs value={view} onChange={setView} items={viewsFor('ti-bolt')} />

      {view === 'log' && (
        <div className="card">
          <div className="ct"><i className="ti ti-bolt" />How's your energy?</div>
          <div style={{ fontSize: 'var(--fs-2)', color: 'var(--text2)', marginBottom: 14 }}>
            0 is running on empty, 10 is a full tank. Go with your gut.
          </div>

          <div className="energy-scale" role="group" aria-label="Energy 0 to 10">
            {Array.from({ length: 11 }, (_, n) => (
              <button
                key={n}
                type="button"
                className={`energy-dot ${score === n ? 'on' : ''}`}
                style={score === n ? { background: fillFor(n), borderColor: fillFor(n) } : undefined}
                onClick={() => setScore(n)}
                aria-pressed={score === n}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="energy-anchor">{score == null ? 'Tap a number' : anchorFor(score)}</div>

          <div className="sub-h">Anything worth noting? (optional)</div>
          <textarea
            className="mood-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. crashed after school, better after a nap…"
          />

          <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' }}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ flex: 1 }} />
            <button className="ib" onClick={save} disabled={score == null} title="Save"><i className="ti ti-device-floppy" /></button>
          </div>
          {saved && <div className="save-msg"><i className="ti ti-check" /> Energy logged!</div>}
        </div>
      )}

      {view === 'trends' && (
        !hasData ? (
          <div className="card">
            <div className="ct"><i className="ti ti-chart-line" />Your trends</div>
            <TrendEmpty icon="ti-bolt" title="No energy logged yet" hint="Log your energy for a few days and you'll start to see your pattern — and what helps. ⚡" />
          </div>
        ) : (
          <>
            <TrendCard icon="ti-chart-line" title="Energy over time" right={<RangeToggle value={range} onChange={setRange} />}>
              <div className="spark-row">
                <div>
                  <div className="spark-lbl">This week's average</div>
                  <div className="spark-val">{weekAvg == null ? '—' : weekAvg.toFixed(1)}<span> / 10</span></div>
                </div>
                <Sparkline data={spark7} width={110} height={34} />
              </div>
              <StatRow items={[
                { label: 'Today', value: todayRow?.score ?? '—', unit: todayRow ? '/10' : '' },
                { label: 'Days logged', value: distTotal },
                { label: 'Best day', value: (() => { const v = series.map((p) => p.value).filter((x) => x != null); return v.length ? Math.max(...v) : '—'; })() },
              ]} />
              <TrendChart type="line" labels={labels} height={180} yMin={0} yMax={10} stepSize={2} valueSuffix=" / 10"
                datasets={[{ label: 'Energy', data: series.map((p) => (p.value == null ? null : Math.round(p.value * 10) / 10)) }]} />
              <div style={{ marginTop: 10 }}><TrendPill trend={trend} /></div>
            </TrendCard>

            <TrendCard icon="ti-calendar-stats" title="Weekly average">
              <TrendChart type="bar" height={160} yMax={10} valueSuffix=" / 10"
                labels={weekly.map((b) => shortDate(b.key))}
                datasets={[{ label: 'Avg energy', data: weekly.map((b) => (b.value == null ? null : Math.round(b.value * 10) / 10)) }]} />
            </TrendCard>

            <TrendCard icon="ti-chart-pie" title="How your days split">
              {distTotal === 0 ? (
                <div className="em">Nothing logged in this range</div>
              ) : (
                <>
                  <TrendChart type="doughnut" height={185} valueSuffix=" days"
                    labels={['Low (0–3)', 'Medium (4–6)', 'High (7–10)']}
                    datasets={[{ label: 'Days', data: [dist.low, dist.mid, dist.high], colors: ['#B07A2B', '#A84E3B', '#49633B'] }]} />
                  <div className="tleg2">
                    <span><i style={{ background: '#B07A2B' }} />Low · {Math.round((dist.low / distTotal) * 100)}%</span>
                    <span><i style={{ background: '#A84E3B' }} />Medium · {Math.round((dist.mid / distTotal) * 100)}%</span>
                    <span><i style={{ background: '#49633B' }} />High · {Math.round((dist.high / distTotal) * 100)}%</span>
                  </div>
                </>
              )}
            </TrendCard>

            {corrRows.length > 0 && (
              <TrendCard icon="ti-affiliate" title="What seems to help">
                <div className="corr-list">
                  {corrRows.map((c) => {
                    const r = correlation[c.key];
                    const strength = Math.abs(r) >= 0.5 ? 'strong' : Math.abs(r) >= 0.25 ? 'some' : 'little';
                    const dirTxt = r > 0 ? 'higher energy' : 'lower energy';
                    return (
                      <div className="corr-row" key={c.key}>
                        <span className="corr-ic"><i className={`ti ${c.icon}`} /></span>
                        <span className="corr-txt">
                          <b>{c.label}</b>
                          <span>{strength === 'little' ? 'No clear link yet' : `${strength === 'strong' ? 'Often' : 'Sometimes'} goes with ${dirTxt}`}</span>
                        </span>
                        <span className={`corr-bar ${r > 0 ? 'pos' : 'neg'}`}>
                          <i style={{ width: `${Math.min(100, Math.abs(r) * 100)}%` }} />
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="cluster-note">
                  This is a pattern in your own log, not a medical finding — and a pattern isn't proof one thing caused the other. Worth raising with your care team.
                </p>
              </TrendCard>
            )}
          </>
        )
      )}

      {view === 'history' && (
        <div className="card">
          <div className="ct"><i className="ti ti-history" />Recent entries</div>
          {history.length === 0 ? (
            <div className="em">No entries yet</div>
          ) : (
            history.map((e) => (
              <div key={e.date} className="hist-entry">
                <div className="hist-date">
                  <span className="energy-pip" style={{ background: fillFor(e.score) }}>{e.score}</span>
                  {fmtDate(e.date)}
                </div>
                <div className="hist-chips" style={{ color: 'var(--text2)', fontSize: 'var(--fs-2)' }}>
                  {e.note || <span style={{ color: 'var(--text3)' }}>{anchorFor(e.score)}</span>}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
