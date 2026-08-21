// src/patient/Exercise.jsx — daily activity log with today's stats, a weekly
// minutes goal, one-tap quick-add, and a smart "estimate burn" helper: the LLM
// only CLASSIFIES the activity into a MET category; the calorie number is
// computed deterministically (MET × weight × duration) and recomputed live as
// the duration changes. Suggestions pre-fill an editable draft — never auto-
// saved — and entries are tagged with { source, confidence }.
import { useMemo, useState } from 'react';
import { useDailyLog, todayKey } from '../lib/store';
import { usePatientProfile } from '../lib/patient';
import { classifyExercise, metKcal } from '../lib/assist';
import ScreenSkeleton from '../components/ScreenSkeleton';
import TrendChart from '../components/TrendChart';
import { RangeToggle, TrendPill, StatRow, TrendEmpty, TrendCard, Sparkline, ViewTabs, viewsFor } from '../components/Trend';
import { lastDays, shortDate, longDate, dailySeries, weeklyBuckets, trendIndicator, seriesSum } from '../lib/trends';
import { useDismiss } from '../lib/useDismiss';

const typeClass = { cardio: 'ec', strength: 'es', stretch: 'ey', balance: 'eb' };
const TYPE_COLORS = { cardio: '#A84E3B', strength: '#96617F', stretch: '#5C7F4A', balance: '#6F82A6' };

const ACTIVITIES = [
  { name: 'Walk', type: 'cardio', dur: 20, intensity: 3 },
  { name: 'Yoga', type: 'stretch', dur: 30, intensity: 3 },
  { name: 'Stretch', type: 'stretch', dur: 10, intensity: 3 },
  { name: 'Strength', type: 'strength', dur: 20, intensity: 5 },
  { name: 'Cycling', type: 'cardio', dur: 30, intensity: 5 },
  { name: 'Balance', type: 'balance', dur: 15, intensity: 3 },
];

const INTENSITY = [
  { label: 'Light', val: 3 },
  { label: 'Moderate', val: 5 },
  { label: 'Vigorous', val: 8 },
];

// Calorie burn ≈ MET × weight(kg) × hours. The 1–10 intensity doubles as a MET
// proxy (light 3, moderate 5, vigorous 8), so this matches the "Estimate burn"
// path and is far closer to reality than the old duration×intensity×0.8.
// Estimate entries carry a stored, MET-based `kcal` — prefer it.
const kcalOf = (e, weightKg) => Math.round(e.kcal != null ? e.kcal : e.intensity * weightKg * (e.dur / 60));

// Minutes and distinct active days over the trailing 7 days.
function weekTotals(history) {
  const now = new Date();
  let sum = 0;
  let days = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const rows = history[todayKey(d)] || [];
    if (rows.length) days++;
    sum += rows.reduce((s, e) => s + e.dur, 0);
  }
  return { sum, days };
}

function ConfDot({ source, confidence }) {
  if (!source || source === 'manual') return null;
  const color = confidence === 'high' ? 'var(--primary)' : confidence === 'medium' ? 'var(--amber)' : 'var(--text3)';
  const title = source === 'database' ? 'Preset' : `AI-classified estimate (${confidence})`;
  return <span className="conf-dot" style={{ background: color }} title={title} />;
}

export default function Exercise() {
  const { today: exercises, addToday, removeById, history, loading } = useDailyLog('exerciseLog', 'exercise_logs');
  const { profile, update } = usePatientProfile();
  const [form, setForm] = useState({ name: '', type: 'cardio', dur: '', intensity: 5 });
  const [editGoal, setEditGoal] = useState(false);

  const [draft, setDraft] = useState(null); // { source, confidence, met }
  const [estBusy, setEstBusy] = useState(false);
  const [hint, setHint] = useState('');
  const [range, setRange] = useState(30);
  const [view, setView] = useState('log');
  const [tipDismissed, dismissTip] = useDismiss('exercise');

  const weightKg = profile.weight_kg || 70;
  const mins = exercises.reduce((s, e) => s + e.dur, 0);
  const cals = exercises.reduce((s, e) => s + kcalOf(e, weightKg), 0);
  const { sum: week, days: weekDays } = weekTotals(history);

  function setDur(value) {
    setForm((f) => ({ ...f, dur: value }));
    const d = parseFloat(value) || 0;
    if (draft?.met && d > 0) setHint(`~${metKcal(draft.met, weightKg, d)} kcal · estimate · tap to adjust`);
  }

  // Manually changing type/intensity demotes the draft to a manual entry.
  function demote(patch) {
    setForm((f) => ({ ...f, ...patch }));
    setDraft(null);
    setHint('');
  }

  async function runEstimate() {
    const text = form.name.trim();
    const dur = parseFloat(form.dur) || 0;
    if (!text || !dur || estBusy) return;
    setEstBusy(true);
    const s = await classifyExercise({ text, weightKg, durationMin: dur });
    setEstBusy(false);
    if (!s) {
      setHint('Could not estimate — set intensity by hand.');
      return;
    }
    setForm((f) => ({ ...f, name: s.name, type: s.type, intensity: s.intensity }));
    setDraft({ source: s.source, confidence: s.confidence, met: s.met });
    setHint(`~${metKcal(s.met, weightKg, dur)} kcal · ${s.label} · tap to adjust`);
  }

  function add() {
    const dur = parseFloat(form.dur) || 0;
    if (!form.name.trim() || !dur) return;
    const intensity = Math.min(10, Math.max(1, parseFloat(form.intensity) || 5));
    const entry = {
      name: form.name.trim(),
      type: form.type,
      dur,
      intensity,
      source: draft?.source || 'manual',
      confidence: draft?.confidence || 'manual',
    };
    if (draft?.met) entry.kcal = metKcal(draft.met, weightKg, dur); // store the deterministic estimate
    addToday(entry);
    setForm({ name: '', type: 'cardio', dur: '', intensity: 5 });
    setDraft(null);
    setHint('');
  }

  // ---------- trend data ----------
  const rows = useMemo(
    () => Object.entries(history || {}).flatMap(([d, arr]) => (arr || []).map((r) => ({ ...r, date: d }))),
    [history],
  );
  const durSeries = useMemo(
    () => dailySeries(rows, { days: range, dateOf: (r) => r.date, valueOf: (r) => r.dur || 0, agg: 'sum' }),
    [rows, range],
  );
  const kcalSeries = useMemo(
    () => dailySeries(rows, { days: range, dateOf: (r) => r.date, valueOf: (r) => kcalOf(r, weightKg), agg: 'sum' }),
    [rows, range, weightKg],
  );
  // "days active" per week — a count of distinct days with any session
  const activeDaysWeekly = useMemo(() => {
    const keys = lastDays(range);
    const active = new Set(rows.map((r) => r.date));
    const flags = keys.map((k) => ({ key: k, value: active.has(k) ? 1 : 0 }));
    return weeklyBuckets(flags, 'sum');
  }, [rows, range]);
  const typeDist = useMemo(() => {
    const cutoff = lastDays(range)[0];
    const c = { cardio: 0, strength: 0, stretch: 0, balance: 0 };
    for (const r of rows) if (r.date >= cutoff && c[r.type] != null) c[r.type] += r.dur || 0;
    return c;
  }, [rows, range]);
  const typeTotal = Object.values(typeDist).reduce((a, b) => a + b, 0);

  const durTrend = useMemo(() => trendIndicator(durSeries, { higherIsBetter: true }), [durSeries]);
  const spark7 = useMemo(
    () => dailySeries(rows, { days: 7, dateOf: (r) => r.date, valueOf: (r) => r.dur || 0, agg: 'sum' }).map((p) => p.value),
    [rows],
  );

  const monthMin = Math.round(seriesSum(dailySeries(rows, { days: 30, dateOf: (r) => r.date, valueOf: (r) => r.dur || 0, agg: 'sum' })));
  const sessions = rows.filter((r) => r.date >= lastDays(range)[0]).length;
  const avgKcalSession = sessions ? Math.round(seriesSum(kcalSeries) / sessions) : 0;
  // consecutive days (ending today, today optional) with any activity
  const weekStreak = (() => {
    const active = new Set(rows.map((r) => r.date));
    const keys = lastDays(400).reverse();
    let n = 0;
    for (let i = 0; i < keys.length; i++) {
      if (active.has(keys[i])) n++;
      else if (i === 0) continue; // today not logged yet shouldn't end the run
      else break;
    }
    return n;
  })();

  const labels = durSeries.map((p) => shortDate(p.key));
  const hasTrendData = rows.length > 0;

  // Past days only — today is the Log tab's whole job.
  const pastDays = useMemo(() => {
    const day = todayKey();
    return Object.entries(history || {})
      .filter(([d, arr]) => d !== day && (arr || []).length)
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([d, arr]) => ({
        date: d,
        items: arr,
        mins: Math.round(arr.reduce((s, e) => s + (e.dur || 0), 0)),
      }));
  }, [history]);

  if (loading) return <ScreenSkeleton chart rows={3} />;

  return (
    <div className="sec active">
      {!tipDismissed && (
        <div className="tip tip-dismiss">
          <i className="ti ti-info-circle" />Regular low-impact exercise can improve fatigue, balance, and mood in MS. Listen to your body and rest when needed.
          <button className="tip-x" onClick={dismissTip} aria-label="Dismiss"><i className="ti ti-x" /></button>
        </div>
      )}

      {/* No weekly minutes target. A teen managing MS has days when moving at
          all is the win; a bar stuck at 40% turns a good week into a failure.
          We report what you did and let the trend carry the story. */}
      <div className="card">
        <div className="ct">
          <i className="ti ti-calendar-week" />This week
          <button className="link-btn" onClick={() => setEditGoal((v) => !v)}>
            <i className="ti ti-adjustments" />{editGoal ? 'Done' : 'Weight'}
          </button>
        </div>
        {editGoal && (
          <div className="goal-edit">
            <label className="goal-field">
              <span>Weight kg</span>
              <input type="number" min="0" value={profile.weight_kg} onChange={(e) => update({ weight_kg: parseFloat(e.target.value) || 0 })} />
            </label>
            <span className="goal-note">Used to estimate calories burned — nothing else.</span>
          </div>
        )}
        <div className="ss">
          <div className="sb"><div className="sv3">{Math.round(week)}</div><div className="sl2">Minutes</div></div>
          <div className="sb"><div className="sv3">{weekDays}</div><div className="sl2">Days active</div></div>
        </div>
      </div>

      {/* Today's totals stay above the tabs — switching to Trends shouldn't
          hide what you've already done today. */}
      <div className="card">
        <div className="ct"><i className="ti ti-run" />Today</div>
        <div className="ss">
          <div className="sb"><div className="sv3">{exercises.length}</div><div className="sl2">Sessions</div></div>
          <div className="sb"><div className="sv3">{Math.round(mins)}</div><div className="sl2">Minutes</div></div>
          <div className="sb"><div className="sv3">{Math.round(cals)}</div><div className="sl2">Est. kcal</div></div>
        </div>
      </div>

      <ViewTabs value={view} onChange={setView} items={viewsFor('ti-run')} />

      {view === 'log' && (
      <div className="card">
        <div className="ct"><i className="ti ti-plus" />Log activity</div>

        <div className="sub-h" style={{ marginTop: 0 }}>Quick add</div>
        <div className="tr qa">
          {ACTIVITIES.map((a) => (
            <button key={a.name} className="tp" onClick={() => addToday({ ...a, source: 'database', confidence: 'high' })}>
              <i className="ti ti-plus" />{a.name} {a.dur}m
            </button>
          ))}
        </div>

        <div className="sub-h" style={{ marginTop: 14 }}>Activity log</div>
        <div id="ex-log">
          {exercises.length === 0 ? (
            <div className="em">No exercise logged yet today</div>
          ) : (
            exercises.map((e) => (
              <div key={e.id} className="ei">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span className={`et ${typeClass[e.type]}`}>{e.type}</span>
                  <span style={{ fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.name}</span>
                </div>
                <span style={{ color: 'var(--text2)', fontSize: 'var(--fs-1)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ConfDot source={e.source} confidence={e.confidence} />{Math.round(e.dur)} min
                </span>
                <i className="ti ti-x" onClick={() => removeById(e.id)} style={{ cursor: 'pointer', color: 'var(--text3)', fontSize: 'var(--fs-5)', marginLeft: 6 }} />
              </div>
            ))
          )}
        </div>

        <div className="sub-h" style={{ marginTop: 12 }}>Log custom activity</div>
        <div className="xg">
          <input className="xu" type="text" placeholder="Activity (e.g. spin class, jiu-jitsu)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <select value={form.type} onChange={(e) => demote({ type: e.target.value })}>
            <option value="cardio">Cardio</option>
            <option value="strength">Strength</option>
            <option value="stretch">Stretch / Yoga</option>
            <option value="balance">Balance</option>
          </select>
          <input type="number" placeholder="Duration (min)" min="1" value={form.dur} onChange={(e) => setDur(e.target.value)} />
          <div className="seg-int xu">
            {INTENSITY.map((it) => (
              <button key={it.val} type="button" className={`tp ${form.intensity === it.val ? 'active' : ''}`} onClick={() => demote({ intensity: it.val })}>
                {it.label}
              </button>
            ))}
          </div>

          {form.name.trim() && (
            <button className="bs xu assist-est" onClick={runEstimate} disabled={estBusy}>
              <i className="ti ti-sparkles" />{estBusy ? 'Estimating…' : 'Estimate burn from activity'}
            </button>
          )}

          {hint && (
            <div className="xu assist-hint">
              <i className="ti ti-info-circle" />
              <span>{hint}</span>
              {draft && <span className={`conf-chip ${draft.confidence}`}>Estimate · {draft.confidence}</span>}
            </div>
          )}

          <button className="bp2 xu" onClick={add}><i className="ti ti-plus" /> Log activity</button>
        </div>
      </div>
      )}

      {/* ---------- trends ---------- */}
      {view === 'trends' && (!hasTrendData ? (
        <div className="card">
          <div className="ct"><i className="ti ti-chart-line" />Your trends</div>
          <TrendEmpty icon="ti-run" title="No exercise logged yet" hint="Start moving and your duration, calorie and activity trends will show up here. 🏃" />
        </div>
      ) : (
        <>
          <TrendCard icon="ti-chart-line" title="Your trends" right={<RangeToggle value={range} onChange={setRange} />}>
            <div className="spark-row">
              <div>
                <div className="spark-lbl">Last 7 days</div>
                <div className="spark-val">{Math.round(seriesSum(dailySeries(rows, { days: 7, dateOf: (r) => r.date, valueOf: (r) => r.dur || 0, agg: 'sum' })))}<span> min</span></div>
              </div>
              <Sparkline data={spark7} width={110} height={34} />
            </div>
            <StatRow items={[
              { label: 'This month', value: monthMin, unit: 'min' },
              { label: 'Avg / session', value: avgKcalSession, unit: 'kcal' },
              { label: 'Day streak', value: weekStreak },
            ]} />
            <div className="sub-h" style={{ marginTop: 6 }}>Minutes per day</div>
            <TrendChart type="line" labels={labels} height={180} valueSuffix=" min"
              datasets={[{ label: 'Duration', data: durSeries.map((p) => p.value) }]} />
            <div style={{ marginTop: 10 }}><TrendPill trend={durTrend} /></div>
          </TrendCard>

          <TrendCard icon="ti-flame" title="Calories burned">
            <TrendChart type="line" labels={labels} height={170} valueSuffix=" kcal"
              datasets={[{ label: 'Calories', data: kcalSeries.map((p) => p.value), color: 'var(--amber)' }]} />
          </TrendCard>

          <TrendCard icon="ti-calendar-check" title="Active days per week">
            <TrendChart type="bar" height={160} valueSuffix=" days"
              labels={activeDaysWeekly.map((b) => shortDate(b.key))}
              datasets={[{ label: 'Active days', data: activeDaysWeekly.map((b) => b.value) }]}
              yMax={7} stepSize={1} />
          </TrendCard>

          <TrendCard icon="ti-chart-pie" title="What you've been doing">
            {typeTotal === 0 ? (
              <div className="em">No activity in this range yet</div>
            ) : (
              <>
                <TrendChart type="doughnut" height={190}
                  labels={Object.keys(typeDist).map((k) => k[0].toUpperCase() + k.slice(1))}
                  datasets={[{ label: 'Minutes', data: Object.values(typeDist), colors: Object.keys(typeDist).map((k) => TYPE_COLORS[k]) }]}
                  valueSuffix=" min" />
                <div className="tleg2">
                  {Object.entries(typeDist).filter(([, v]) => v > 0).map(([k, v]) => (
                    <span key={k}><i style={{ background: TYPE_COLORS[k] }} />{k[0].toUpperCase() + k.slice(1)} · {Math.round((v / typeTotal) * 100)}%</span>
                  ))}
                </div>
              </>
            )}
          </TrendCard>
        </>
      ))}

      {/* ---------- history ---------- */}
      {view === 'history' && (
        <div className="card">
          <div className="ct"><i className="ti ti-history" />Previous days</div>
          {pastDays.length === 0 ? (
            <TrendEmpty icon="ti-run" title="Nothing before today" hint="Once you've moved on more than one day, your past sessions collect here. 🏃" />
          ) : (
            pastDays.map((d) => (
              <div key={d.date} className="day-entry">
                <div className="day-head">
                  {longDate(d.date)}
                  <span className="day-sum">{d.mins} min · {d.items.length} session{d.items.length === 1 ? '' : 's'}</span>
                </div>
                <div id="ex-log">
                  {d.items.map((e) => (
                    <div key={e.id} className="ei">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span className={`et ${typeClass[e.type]}`}>{e.type}</span>
                        <span style={{ fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.name}</span>
                      </div>
                      <span style={{ color: 'var(--text2)', fontSize: 'var(--fs-1)' }}>{Math.round(e.dur)} min</span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
