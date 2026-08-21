// src/patient/Mood.jsx — daily mood check-in (1–5 emoji faces) + trends.
// The check-in interface is unchanged; the hand-rolled Chart.js block was
// replaced by the shared <TrendChart>, and daily/weekly/monthly views, a
// distribution chart and streak metrics were added below it.
import { useMemo, useState } from 'react';
import { useDatedRows, todayKey } from '../lib/store';
import { MOOD_FACES, moodEmoji } from './data/wellness';
import ScreenSkeleton from '../components/ScreenSkeleton';
import TrendChart from '../components/TrendChart';
import { RangeToggle, TrendPill, StatRow, TrendEmpty, TrendCard, Sparkline, ViewTabs, viewsFor } from '../components/Trend';
import { lastDays, shortDate, dailySeries, weeklyBuckets, monthlyBuckets, trendIndicator, seriesAvg } from '../lib/trends';
import { useDismiss } from '../lib/useDismiss';

const fmtDate = (iso) => {
  const d = new Date(iso + 'T00:00:00');
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
};
const GROUPS = [
  { key: 'day', label: 'Daily' },
  { key: 'week', label: 'Weekly' },
  { key: 'month', label: 'Monthly' },
];

export default function Mood() {
  const { rows: log, upsert, loading } = useDatedRows('moodLog', 'mood_logs');
  const [form, setForm] = useState({ date: todayKey(), score: null, note: '' });
  const [saved, setSaved] = useState(false);
  const [range, setRange] = useState(30);
  const [group, setGroup] = useState('day');
  const [view, setView] = useState('log');
  const [tipDismissed, dismissTip] = useDismiss('mood');

  const selected = MOOD_FACES.find((m) => m.score === form.score);

  function save() {
    if (!form.score) return;
    upsert({ date: form.date, score: form.score, note: form.note.trim() });
    setForm({ date: form.date, score: null, note: '' });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  // ---------- trend data ----------
  const daily = useMemo(
    () => dailySeries(log, { days: range, dateOf: (r) => r.date, valueOf: (r) => r.score, agg: 'avg' }),
    [log, range],
  );
  const shown = useMemo(() => {
    if (group === 'week') return weeklyBuckets(daily, 'avg');
    if (group === 'month') return monthlyBuckets(daily, 'avg');
    return daily;
  }, [daily, group]);

  const trend = useMemo(() => trendIndicator(daily, { higherIsBetter: true }), [daily]);
  const spark7 = useMemo(
    () => dailySeries(log, { days: 7, dateOf: (r) => r.date, valueOf: (r) => r.score, agg: 'avg' }).map((p) => p.value),
    [log],
  );

  const weekAvg = useMemo(() => {
    const v = dailySeries(log, { days: 7, dateOf: (r) => r.date, valueOf: (r) => r.score, agg: 'avg' });
    return seriesAvg(v);
  }, [log]);

  // distribution across the selected range
  const dist = useMemo(() => {
    const cutoff = lastDays(range)[0];
    const c = [0, 0, 0, 0, 0];
    for (const r of log) if (r.date >= cutoff && r.score >= 1 && r.score <= 5) c[r.score - 1]++;
    return c;
  }, [log, range]);
  const distTotal = dist.reduce((a, b) => a + b, 0);
  const commonIdx = dist.indexOf(Math.max(...dist));
  const mostCommon = distTotal ? MOOD_FACES.find((m) => m.score === commonIdx + 1) : null;

  // consecutive days logged, ending today (today optional)
  const logStreak = useMemo(() => {
    const have = new Set(log.map((r) => r.date));
    const keys = lastDays(400).reverse();
    let n = 0;
    for (let i = 0; i < keys.length; i++) {
      if (have.has(keys[i])) n++;
      else if (i === 0) continue;
      else break;
    }
    return n;
  }, [log]);

  const history = log.slice().reverse().slice(0, 7);
  const week = log.slice(-7);
  const avgMood = week.length ? week.reduce((s, e) => s + (e.score || 0), 0) / week.length : 0;
  const labels = shown.map((p) => shortDate(p.key));
  const hasData = log.length > 0;

  if (loading) return <ScreenSkeleton chart rows={2} />;

  return (
    <div className="sec active">
      {!tipDismissed && (
        <div className="tip tip-dismiss">
          <i className="ti ti-heart" />Tracking your mood helps your care team know if you need extra support. There are no right or wrong answers — just be honest.
          <button className="tip-x" onClick={dismissTip} aria-label="Dismiss"><i className="ti ti-x" /></button>
        </div>
      )}

      {week.length > 0 && (
        <div className="card">
          <div className="ct"><i className="ti ti-chart-dots" />This week</div>
          <div className="ss">
            <div className="sb"><div className="sv3" style={{ fontSize: 'var(--fs-6)' }}>{moodEmoji(Math.round(avgMood))}</div><div className="sl2">Avg mood</div></div>
            <div className="sb"><div className="sv3">{avgMood.toFixed(1)}</div><div className="sl2">Score / 5</div></div>
            <div className="sb"><div className="sv3">{week.length}</div><div className="sl2">Entries</div></div>
          </div>
        </div>
      )}

      <ViewTabs value={view} onChange={setView} items={viewsFor('ti-mood-smile')} />

      {/* ---------- check-in (unchanged) ---------- */}
      {view === 'log' && (
      <div className="card">
        <div className="ct"><i className="ti ti-mood-smile" />How are you feeling today?</div>
        <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} style={{ marginBottom: 14 }} />

        <div className="mood-scale">
          {MOOD_FACES.map((m) => (
            <button
              key={m.score}
              className={`mood-face ${form.score === m.score ? 'on' : ''}`}
              onClick={() => setForm({ ...form, score: m.score })}
              title={m.label}
              aria-pressed={form.score === m.score}
            >
              <span className="mood-emoji">{m.emoji}</span>
              <span className="mood-flbl">{m.label}</span>
            </button>
          ))}
        </div>
        <div className="mood-selected">{selected ? `Feeling ${selected.label.toLowerCase()}` : 'Tap a face to select your mood'}</div>

        <div className="sub-h">Anything you want to add? (optional)</div>
        <textarea
          className="mood-note"
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
          placeholder="e.g. Feeling tired today, anxious about my infusion…"
        />

        <button className="bp2" style={{ marginTop: 12 }} onClick={save} disabled={!form.score}><i className="ti ti-device-floppy" /> Save mood</button>
        {saved && <div className="save-msg"><i className="ti ti-check" /> Mood logged!</div>}
      </div>
      )}

      {/* ---------- trends ---------- */}
      {view === 'trends' && (!hasData ? (
        <div className="card">
          <div className="ct"><i className="ti ti-chart-line" />Your trends</div>
          <TrendEmpty icon="ti-mood-smile" title="No mood logged yet" hint="Check in a few days in a row and your mood trend will appear here. 🙂" />
        </div>
      ) : (
        <>
          <TrendCard icon="ti-chart-line" title="Mood over time" right={<RangeToggle value={range} onChange={setRange} />}>
            <div className="spark-row">
              <div>
                <div className="spark-lbl">This week's average</div>
                <div className="spark-val">{weekAvg == null ? '—' : weekAvg.toFixed(1)}<span> / 5</span></div>
              </div>
              <Sparkline data={spark7} width={110} height={34} />
            </div>

            <div className="seg grp-seg">
              {GROUPS.map((g) => (
                <button key={g.key} className={`seg-btn ${group === g.key ? 'active' : ''}`} onClick={() => setGroup(g.key)}>
                  <span>{g.label}</span>
                </button>
              ))}
            </div>

            <TrendChart type="line" labels={labels} height={180} yMin={1} yMax={5} stepSize={1} valueSuffix=" / 5"
              datasets={[{ label: 'Mood', data: shown.map((p) => (p.value == null ? null : Math.round(p.value * 10) / 10)) }]} />
            <div style={{ marginTop: 10 }}><TrendPill trend={trend} /></div>

            <StatRow items={[
              { label: 'Most common', value: mostCommon ? mostCommon.emoji : '—' },
              { label: 'Days logged', value: distTotal },
              { label: 'Day streak', value: logStreak },
            ]} />
          </TrendCard>

          <TrendCard icon="ti-chart-bar" title="How your days break down">
            {distTotal === 0 ? (
              <div className="em">No entries in this range yet</div>
            ) : (
              <>
                <TrendChart type="bar" height={165} valueSuffix=" days"
                  labels={MOOD_FACES.map((m) => `${m.emoji} ${m.label}`)}
                  datasets={[{ label: 'Days', data: dist }]} stepSize={1} />
                <div className="tleg2">
                  {MOOD_FACES.map((m, i) => dist[i] > 0 && (
                    <span key={m.score}>{m.emoji} {m.label} · {Math.round((dist[i] / distTotal) * 100)}%</span>
                  ))}
                </div>
              </>
            )}
          </TrendCard>
        </>
      ))}

      {view === 'history' && (
      <div className="card">
        <div className="ct"><i className="ti ti-history" />Mood history</div>
        {history.length === 0 ? (
          <TrendEmpty icon="ti-mood-smile" title="No entries yet" hint="Every check-in you save shows up here, newest first. 🙂" />
        ) : (
          history.map((e, i) => (
            <div key={i} className="hist-entry">
              <div className="hist-date"><span style={{ fontSize: 'var(--fs-5)' }}>{moodEmoji(e.score)}</span> {fmtDate(e.date)}</div>
              <div className="hist-chips" style={{ color: 'var(--text2)', fontSize: 'var(--fs-2)' }}>{e.note || <span style={{ color: 'var(--text3)' }}>No note</span>}</div>
            </div>
          ))
        )}
      </div>
      )}
    </div>
  );
}
