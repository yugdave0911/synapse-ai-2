// src/physician/PatientFocus.jsx — one patient in depth.
//
// The physician's focused view: the derived score and how it was built, the
// AI's plain-language read, the trends that matter clinically (symptoms lead,
// since a rise is the relapse signal), plus what's coming up and what the
// patient has queued to ask.

import { useMemo } from 'react';
import { computeScore, SYMPTOM_KEYS } from '../lib/score';
import TrendChart from '../components/TrendChart';
import { Sparkline, TrendCard } from '../components/Trend';
import { dailySeries, weeklyBuckets, shortDate, seriesAvg } from '../lib/trends';
import { symFields, symColors } from '../patient/data/medical';
import { ScoreDial, Breakdown, FlagPills, PatientAvatar } from './parts';
import { ReminderBanner, fromEvents, relLabel } from '../components/Reminders';
import { todayKey } from '../lib/store';

const sevOf = (r) => SYMPTOM_KEYS.reduce((s, k) => s + (Number(r.vals?.[k]) || 0), 0);
const labelOf = (k) => symFields.find((f) => f.key === k)?.label || k;

const TAG_ICON = { symptom: 'ti-activity', medication: 'ti-pill', test: 'ti-test-pipe', lifestyle: 'ti-heart', other: 'ti-dots' };

export default function PatientFocus({ patient, summary, summaryLoading, onBack }) {
  const s = useMemo(() => computeScore(patient.data), [patient]);

  const series = useMemo(() => {
    const d = patient.data;
    const mk = (rows, valueOf, agg) => dailySeries(rows || [], { days: 30, dateOf: (r) => r.date, valueOf, agg });
    const sym = mk(d.symptoms, sevOf, 'max');
    const sleep = mk(d.sleep, (r) => Number(r.hrs) || 0, 'avg');
    const mood = mk(d.mood, (r) => Number(r.score) || 0, 'avg');
    const energy = mk(d.energy, (r) => Number(r.score) || 0, 'avg');
    const exDates = new Set((d.exercise || []).map((r) => r.date));
    const active = mk(d.exercise || [], () => 1, 'max').map((p) => ({ key: p.key, value: exDates.has(p.key) ? 1 : 0 }));
    return { sym, sleep, mood, energy, activeWeekly: weeklyBuckets(active, 'sum') };
  }, [patient]);

  // Top symptoms over the window (by days present, weighted by severity).
  const topSym = useMemo(() => {
    const acc = {};
    for (const r of patient.data.symptoms || []) {
      for (const k of SYMPTOM_KEYS) { const v = Number(r.vals?.[k]) || 0; if (v > 0) acc[k] = (acc[k] || 0) + v; }
    }
    return Object.entries(acc).sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [patient]);

  const labels = series.sym.map((p) => shortDate(p.key));
  const spark = (ser) => ser.map((p) => p.value);
  const today = todayKey();
  const upcoming = (patient.events || []).filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const reminders = fromEvents(patient.events);

  return (
    <div className="sec active phys-sec focus-sec">
      <button className="focus-back" onClick={onBack}><i className="ti ti-arrow-left" />All patients</button>

      <ReminderBanner items={reminders} />

      {/* identity */}
      <div className="focus-id">
        <PatientAvatar patient={patient} size={54} />
        <div>
          <div className="focus-name">{patient.name}</div>
          <div className="focus-sub">
            {[patient.condition, patient.age ? `${patient.age} yrs` : null, patient.dmt].filter(Boolean).join(' · ') || 'Patient'}
          </div>
        </div>
      </div>

      {/* score + summary */}
      <div className="card focus-score">
        <div className="fs-top">
          <ScoreDial score={s.score} band={s.band} size={104} />
          <div className="fs-meta">
            <span className={`fs-band band-${s.band.tone}`}>{s.band.label}</span>
            <span className="fs-trend">
              <i className={`ti ${s.trend.dir === 'up' ? 'ti-trending-up' : s.trend.dir === 'down' ? 'ti-trending-down' : 'ti-minus'}`} />
              {s.trend.delta > 0 ? '+' : ''}{s.trend.delta} vs prior 2 weeks
            </span>
            <span className="fs-logged">{s.daysLogged}/{s.windowLen} days logged</span>
          </div>
        </div>
        {s.flags.length > 0 && <div className="fs-flags"><FlagPills flags={s.flags} /></div>}

        <div className="ai-summary">
          <div className="ai-summary-h"><i className="ti ti-sparkles" />AI summary</div>
          {summaryLoading
            ? <div className="ai-summary-load"><i className="ti ti-loader spin" />Summarizing recent data…</div>
            : <p>{summary || patient.summary}</p>}
          <div className="ai-summary-note">AI-generated from the last 14 days. Not a diagnosis — clinical judgement is yours.</div>
        </div>
      </div>

      {/* how the score was built */}
      <div className="card">
        <div className="ct"><i className="ti ti-adjustments" />Score breakdown</div>
        <Breakdown components={s.components} />
      </div>

      {/* symptoms — the clinically important one, so it leads and is full-size */}
      <TrendCard icon="ti-activity" title="Symptom severity">
        <div className="sub-h" style={{ marginTop: 0 }}>Daily total across 8 symptoms (0–32)</div>
        {spark(series.sym).some((v) => v != null) ? (
          <>
            <TrendChart type="line" labels={labels} height={180} yMin={0}
              datasets={[{ label: 'Severity', data: spark(series.sym), color: 'var(--amber)' }]} />
            {topSym.length > 0 && (
              <div className="topsym">
                <div className="sub-h">Most reported</div>
                {topSym.map(([k, v]) => (
                  <span key={k} className="topsym-chip"><i style={{ background: symColors[k] }} />{labelOf(k)} · {v}</span>
                ))}
              </div>
            )}
          </>
        ) : <div className="em">No symptoms logged in this window.</div>}
      </TrendCard>

      {/* wellbeing sparkline row */}
      <div className="card">
        <div className="ct"><i className="ti ti-heart-rate-monitor" />Wellbeing</div>
        <div className="foc-sparks">
          <SparkStat label="Sleep" unit="h" series={series.sleep} color="var(--green)" />
          <SparkStat label="Mood" unit="/5" series={series.mood} color="var(--primary)" />
          <SparkStat label="Energy" unit="/10" series={series.energy} color="var(--amber)" />
        </div>
      </div>

      {/* activity */}
      <TrendCard icon="ti-run" title="Active days per week">
        <TrendChart type="bar" height={150} valueSuffix=" days"
          labels={series.activeWeekly.map((b) => shortDate(b.key))}
          datasets={[{ label: 'Active days', data: series.activeWeekly.map((b) => b.value) }]}
          yMax={7} stepSize={1} />
      </TrendCard>

      {/* upcoming */}
      <div className="card">
        <div className="ct"><i className="ti ti-calendar-event" />Upcoming</div>
        {upcoming.length === 0 ? (
          <div className="em">Nothing scheduled.</div>
        ) : (
          <ul className="foc-appts">
            {upcoming.map((e) => (
              <li key={e.id} className="foc-appt">
                <span className={`rem-ic ${e.type}`}><i className="ti ti-calendar-event" /></span>
                <div className="foc-appt-body">
                  <span className="foc-appt-when">{relLabel(e.date)}{e.time ? ` · ${to12(e.time)}` : ''}</span>
                  <span className="foc-appt-title">{e.title}</span>
                  {e.note && <span className="foc-appt-note">{e.note}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* questions the patient wants to raise */}
      {patient.questions && patient.questions.length > 0 && (
        <div className="card">
          <div className="ct"><i className="ti ti-message-question" />Patient’s questions</div>
          <ul className="foc-q">
            {patient.questions.map((q) => (
              <li key={q.id} className="foc-q-row">
                <i className={`ti ${TAG_ICON[q.tag] || 'ti-dots'}`} />
                <span>{q.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function SparkStat({ label, unit, series, color }) {
  const vals = series.map((p) => p.value);
  const avg = seriesAvg(series);
  return (
    <div className="foc-spark">
      <div className="foc-spark-top">
        <span className="foc-spark-lbl">{label}</span>
        <span className="foc-spark-val">{avg == null ? '—' : Math.round(avg * 10) / 10}<em>{unit}</em></span>
      </div>
      <Sparkline data={vals} width={120} height={30} color={color} />
    </div>
  );
}

function to12(t) {
  const [h, m] = t.split(':').map(Number);
  const ampm = h >= 12 ? 'pm' : 'am';
  return `${((h + 11) % 12) + 1}${m ? ':' + String(m).padStart(2, '0') : ''}${ampm}`;
}
