// src/patient/Sleep.jsx — nightly sleep log with computed duration, quality,
// full trends (duration, quality, weekly average, consistency), and history.
import { useMemo, useState } from 'react';
import { useDatedRows, todayKey } from '../lib/store';
import { sleepDuration, sleepFeedback, SLEEP_QUALITY } from './data/wellness';
import TrendChart from '../components/TrendChart';
import { RangeToggle, TrendPill, StatRow, TrendEmpty, TrendCard, Sparkline, ViewTabs, viewsFor } from '../components/Trend';
import { lastDays, shortDate, dailySeries, weeklyBuckets, trendIndicator, seriesAvg } from '../lib/trends';
import ScreenSkeleton from '../components/ScreenSkeleton';
import { useDismiss } from '../lib/useDismiss';

const fmtDate = (iso) => {
  const d = new Date(iso + 'T00:00:00');
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
};

export default function Sleep() {
  const { rows: log, upsert, loading } = useDatedRows('sleepLog', 'sleep_logs');
  const [form, setForm] = useState({ date: todayKey(), bedtime: '23:00', waketime: '07:00', quality: null });
  const [saved, setSaved] = useState(false);
  const [view, setView] = useState('log');
  const [range, setRange] = useState(30);
  const [tipDismissed, dismissTip] = useDismiss('sleep');

  const hrs = sleepDuration(form.bedtime, form.waketime);
  const fb = sleepFeedback(hrs);

  function save() {
    if (hrs == null) return;
    upsert({ date: form.date, bedtime: form.bedtime, waketime: form.waketime, hrs, quality: form.quality });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }


  const history = log.slice().reverse().slice(0, 7);
  const week = log.slice(-7);
  const avgHrs = week.length ? week.reduce((s, e) => s + (e.hrs || 0), 0) / week.length : 0;
  const onTarget = week.filter((e) => e.hrs >= 8 && e.hrs <= 10).length;

  // ---------- trend data ----------
  const qIndex = (q) => {
    const i = SLEEP_QUALITY.findIndex((x) => x.key === q);
    return i === -1 ? null : i + 1;
  };
  const durSeries = useMemo(
    () => dailySeries(log, { days: range, dateOf: (r) => r.date, valueOf: (r) => r.hrs, agg: 'avg' }),
    [log, range],
  );
  const qualSeries = useMemo(
    () => dailySeries(log, { days: range, dateOf: (r) => r.date, valueOf: (r) => qIndex(r.quality), agg: 'avg' }),
    [log, range],
  );
  const weeklyAvg = useMemo(() => weeklyBuckets(durSeries, 'avg'), [durSeries]);
  const durTrend = useMemo(() => trendIndicator(durSeries, { higherIsBetter: true }), [durSeries]);
  const spark7 = useMemo(
    () => dailySeries(log, { days: 7, dateOf: (r) => r.date, valueOf: (r) => r.hrs, agg: 'avg' }).map((p) => p.value),
    [log],
  );
  const weekAvgHrs = useMemo(
    () => seriesAvg(dailySeries(log, { days: 7, dateOf: (r) => r.date, valueOf: (r) => r.hrs, agg: 'avg' })),
    [log],
  );
  const lastNight = log.length ? log[log.length - 1] : null;
  // consecutive nights in the healthy 8–10h band, ending at the most recent night
  const sleepStreak = useMemo(() => {
    const by = new Map(log.map((r) => [r.date, r]));
    const keys = lastDays(400).reverse();
    let n = 0;
    for (let i = 0; i < keys.length; i++) {
      const r = by.get(keys[i]);
      if (r && r.hrs >= 8 && r.hrs <= 10) n++;
      else if (i === 0 && !r) continue; // tonight not logged yet
      else break;
    }
    return n;
  }, [log]);
  // consistency = share of logged nights inside the target band
  const consistency = useMemo(() => {
    const cutoff = lastDays(range)[0];
    const inRange = log.filter((r) => r.date >= cutoff && r.hrs != null);
    if (!inRange.length) return null;
    return Math.round((inRange.filter((r) => r.hrs >= 8 && r.hrs <= 10).length / inRange.length) * 100);
  }, [log, range]);
  const labels = durSeries.map((p) => shortDate(p.key));

  if (loading) return <ScreenSkeleton chart rows={2} />;

  return (
    <div className="sec active">
      {!tipDismissed && (
        <div className="tip tip-dismiss">
          <i className="ti ti-info-circle" />Good sleep hygiene means consistent bedtimes and 8–10 hours per night. Too little sleep can worsen MS fatigue, cognition, and mood.
          <button className="tip-x" onClick={dismissTip} aria-label="Dismiss"><i className="ti ti-x" /></button>
        </div>
      )}

      {week.length > 0 && (
        <div className="card">
          <div className="ct"><i className="ti ti-moon-stars" />This week</div>
          <div className="ss">
            <div className="sb"><div className="sv3">{avgHrs.toFixed(1)}</div><div className="sl2">Avg hrs/night</div></div>
            <div className="sb"><div className="sv3">{week.length}</div><div className="sl2">Nights logged</div></div>
            <div className="sb"><div className="sv3">{onTarget}</div><div className="sl2">In 8–10 hr</div></div>
          </div>
        </div>
      )}

      <ViewTabs value={view} onChange={setView} items={viewsFor('ti-moon')} />

      {view === 'log' && (
      <div className="card">
        <div className="ct"><i className="ti ti-moon" />Log tonight's sleep</div>
        <div className="sub-h">Date (morning you woke up)</div>
        <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} style={{ marginBottom: 12 }} />

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
          <label className="goal-field"><span>Bedtime</span>
            <input type="time" value={form.bedtime} onChange={(e) => setForm({ ...form, bedtime: e.target.value })} />
          </label>
          <label className="goal-field"><span>Wake time</span>
            <input type="time" value={form.waketime} onChange={(e) => setForm({ ...form, waketime: e.target.value })} />
          </label>
        </div>

        <div className="sleep-dur">
          <span>Calculated duration</span>
          <strong>{hrs == null ? '-- ' : hrs.toFixed(1)} hrs</strong>
        </div>
        {fb && <div className={`tip ${fb.tone === 'good' ? '' : fb.tone}`} style={{ marginBottom: 12 }}><i className="ti ti-bed" />{fb.text}</div>}

        <div className="sub-h">Perceived sleep quality</div>
        <div className="tr">
          {SLEEP_QUALITY.map((q) => (
            <button key={q.key} className={`tp ${form.quality === q.key ? 'active' : ''}`} onClick={() => setForm({ ...form, quality: q.key })}>
              {q.emoji} {q.label}
            </button>
          ))}
        </div>

        <button className="bp2" onClick={save} disabled={hrs == null}><i className="ti ti-device-floppy" /> Save night</button>
        {saved && <div className="save-msg"><i className="ti ti-check" /> Sleep logged!</div>}
      </div>
      )}

      {view === 'trends' && (
        log.length === 0 ? (
          <div className="card">
            <div className="ct"><i className="ti ti-chart-line" />Your trends</div>
            <TrendEmpty icon="ti-moon" title="No nights logged yet" hint="Log a few nights and your duration, quality and consistency trends will appear here. 🌙" />
          </div>
        ) : (
        <>
          <TrendCard icon="ti-chart-line" title="Sleep duration" right={<RangeToggle value={range} onChange={setRange} />}>
            <div className="spark-row">
              <div>
                <div className="spark-lbl">Last night</div>
                <div className="spark-val">{lastNight ? Number(lastNight.hrs).toFixed(1) : '—'}<span> hrs</span></div>
              </div>
              <Sparkline data={spark7} width={110} height={34} />
            </div>
            <StatRow items={[
              { label: 'Weekly avg', value: weekAvgHrs == null ? '—' : weekAvgHrs.toFixed(1), unit: weekAvgHrs == null ? '' : 'h' },
              { label: 'Night streak', value: sleepStreak },
              { label: 'Consistency', value: consistency == null ? '—' : consistency, unit: consistency == null ? '' : '%' },
            ]} />
            <TrendChart type="line" labels={labels} height={180} yMin={0} yMax={12} stepSize={3} valueSuffix=" h"
              datasets={[{ label: 'Hours', data: durSeries.map((p) => p.value) }]} />
            <div style={{ marginTop: 10 }}><TrendPill trend={durTrend} /></div>
          </TrendCard>

          <TrendCard icon="ti-stars" title="Sleep quality">
            <TrendChart type="line" labels={labels} height={165} yMin={1} yMax={4} stepSize={1} valueSuffix=" / 4"
              datasets={[{ label: 'Quality', data: qualSeries.map((p) => p.value), color: 'var(--green)' }]} />
            <div className="tleg2">
              {SLEEP_QUALITY.map((q, i) => <span key={q.key}>{q.emoji} {q.label} = {i + 1}</span>)}
            </div>
          </TrendCard>

          <TrendCard icon="ti-calendar-stats" title="Weekly average">
            <TrendChart type="bar" height={160} valueSuffix=" h"
              labels={weeklyAvg.map((b) => shortDate(b.key))}
              datasets={[{ label: 'Avg hours', data: weeklyAvg.map((b) => (b.value == null ? null : Math.round(b.value * 10) / 10)) }]} />
          </TrendCard>
        </>
        )
      )}

      {view === 'history' && (
      <div className="card">
        <div className="ct"><i className="ti ti-history" />Sleep history</div>
        {history.length === 0 ? (
          <div className="em">No entries yet</div>
        ) : (
          history.map((e, i) => {
            const q = SLEEP_QUALITY.find((x) => x.key === e.quality);
            const w = Math.max(4, Math.min(100, (e.hrs / 12) * 100));
            return (
              <div key={i} className="sleep-hist">
                <span className="sh-date">{fmtDate(e.date)}</span>
                <div className="sh-bar"><div className="sh-fill" style={{ width: `${w}%` }} /></div>
                <span className="sh-val">{e.hrs.toFixed(1)}h{q ? ` ${q.emoji}` : ''}</span>
              </div>
            );
          })
        )}
      </div>
      )}
    </div>
  );
}
