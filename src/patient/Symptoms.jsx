// src/patient/Symptoms.jsx — daily severity logging with sliders.
//
// REDESIGN: Replaced the 8×5 button grid (40 tap targets) with continuous
// range sliders. Each symptom has its own icon and color for quick recognition.
// The save button is inside the card, not below a long scroll.
//
// For someone with tremor, brain fog, or visual issues, a slider is far
// easier than hitting one of 5 small adjacent buttons.
import { useMemo, useState } from 'react';
import { useDatedRows } from '../lib/store';
import { symFields, symColors } from './data/medical';
import TrendChart from '../components/TrendChart';
import { RangeToggle, TrendPill, StatRow, TrendEmpty, TrendCard, Sparkline, ViewTabs, viewsFor } from '../components/Trend';
import { lastDays, shortDate, dailySeries, trendIndicator, rank } from '../lib/trends';
import ScreenSkeleton from '../components/ScreenSkeleton';
import { useDismiss } from '../lib/useDismiss';

function today() {
  return new Date().toISOString().split('T')[0];
}

// Icon and color per symptom for the slider view.
const SYM_META = {
  fatigue:  { icon: 'ti-activity',    color: '#378ADD' },
  vision:   { icon: 'ti-eye',         color: '#D85A30' },
  numbness: { icon: 'ti-hand-finger', color: '#7F77DD' },
  weakness: { icon: 'ti-barbell',     color: '#E24B4A' },
  balance:  { icon: 'ti-walk',        color: '#1D9E75' },
  bladder:  { icon: 'ti-droplet',     color: '#BA7517' },
  cog:      { icon: 'ti-cloud',       color: '#D4537E' },
  pain:     { icon: 'ti-flame',       color: '#888780' },
};

export default function Symptoms() {
  const { rows: entries, upsert, loading } = useDatedRows('symEntries', 'symptom_logs');
  const [sliders, setSliders] = useState(() =>
    Object.fromEntries(symFields.map((f) => [f.key, 0]))
  );
  const [date, setDate] = useState(today());
  const [activeKeys, setActiveKeys] = useState(['fatigue']);
  const [saved, setSaved] = useState(false);
  const [view, setView] = useState('log');
  const [range, setRange] = useState(30);
  const [tipDismissed, dismissTip] = useDismiss('symptoms');

  function save() {
    const vals = Object.fromEntries(symFields.map((f) => [f.key, sliders[f.key] || 0]));
    upsert({ date, vals });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  function toggleKey(key) {
    setActiveKeys((keys) =>
      keys.includes(key)
        ? keys.length > 1 ? keys.filter((k) => k !== key) : keys
        : [...keys, key]
    );
  }

  const history = entries.slice().reverse().slice(0, 5);

  // ---------- trend data ----------
  const labelOf = (k) => symFields.find((f) => f.key === k)?.label || k;
  const fmtShort = (k) => new Date(k + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const sevOf = (r) => Object.values(r?.vals || {}).filter((n) => typeof n === 'number').reduce((a, b) => a + b, 0);
  const countOf = (r) => Object.values(r?.vals || {}).filter((n) => n > 0).length;

  const sevSeries = useMemo(
    () => dailySeries(entries, { days: range, dateOf: (r) => r.date, valueOf: sevOf, agg: 'max' }),
    [entries, range],
  );
  const cntSeries = useMemo(
    () => dailySeries(entries, { days: range, dateOf: (r) => r.date, valueOf: countOf, agg: 'max' }),
    [entries, range],
  );
  const sevTrend = useMemo(() => trendIndicator(sevSeries, { higherIsBetter: false }), [sevSeries]);
  const spark7 = useMemo(
    () => dailySeries(entries, { days: 7, dateOf: (r) => r.date, valueOf: sevOf, agg: 'max' }).map((p) => p.value),
    [entries],
  );

  const inRange = useMemo(() => {
    const cutoff = lastDays(range)[0];
    return entries.filter((r) => r.date >= cutoff);
  }, [entries, range]);

  const daysWithSymptoms = inRange.filter((r) => countOf(r) > 0).length;
  const avgSev = (() => {
    const v = sevSeries.map((p) => p.value).filter((x) => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  })();
  const peakSev = (() => {
    const v = sevSeries.map((p) => p.value).filter((x) => x != null);
    return v.length ? Math.max(...v) : null;
  })();

  const topFive = useMemo(() => {
    const c = {};
    for (const r of inRange) for (const [k, v] of Object.entries(r.vals || {})) if (v > 0) c[k] = (c[k] || 0) + 1;
    return rank(c, 5);
  }, [inRange]);

  const topPairs = useMemo(() => {
    const c = {};
    for (const r of inRange) {
      const present = Object.entries(r.vals || {}).filter(([, v]) => v > 0).map(([k]) => k).sort();
      for (let i = 0; i < present.length; i++)
        for (let j = i + 1; j < present.length; j++) {
          const key = `${present[i]}|${present[j]}`;
          c[key] = (c[key] || 0) + 1;
        }
    }
    return rank(c, 4).filter(([, n]) => n >= 2);
  }, [inRange]);

  const heatKeys = useMemo(() => lastDays(Math.min(range, 30)), [range]);
  const heat = useMemo(() => {
    const by = new Map(entries.map((r) => [r.date, r]));
    const out = {};
    for (const f of symFields) {
      out[f.key] = {};
      for (const k of heatKeys) {
        const r = by.get(k);
        out[f.key][k] = r ? (r.vals?.[f.key] ?? 0) : null;
      }
    }
    return out;
  }, [entries, heatKeys]);

  const lastEntry = entries.length ? entries[entries.length - 1] : null;
  const labels = sevSeries.map((p) => shortDate(p.key));

  if (loading) return <ScreenSkeleton chart rows={4} />;

  return (
    <div className="sec active">
      {/* Dismissible tip */}
      {!tipDismissed && (
        <div className="tip tip-dismiss">
          <i className="ti ti-info-circle" />
          <span>Tracking symptoms helps your care team spot patterns and catch relapses early.</span>
          <button className="tip-x" onClick={dismissTip} aria-label="Dismiss">
            <i className="ti ti-x" />
          </button>
        </div>
      )}

      <ViewTabs value={view} onChange={setView} items={viewsFor('ti-pencil-plus')} />

      {view === 'log' && (
      <div className="card">
        <div className="ct"><i className="ti ti-activity" />How are you feeling?</div>
        <div style={{ fontSize: 'var(--fs-2)', color: 'var(--text2)', marginBottom: 12 }}>Slide any symptom that's present today.</div>

        {/* Slider-based severity input */}
        <div className="sym-slider-list">
          {symFields.map((f) => {
            const v = sliders[f.key] || 0;
            const meta = SYM_META[f.key] || { icon: 'ti-circle', color: 'var(--text3)' };
            return (
              <div key={f.key} className="sym-slider-row">
                <div className="sym-slider-head">
                  <span className="sym-slider-name">
                    <i className={`ti ${meta.icon}`} style={{ color: meta.color, fontSize: 'var(--fs-4)' }} />
                    {f.label}
                  </span>
                  <span className="sym-slider-val" style={{ color: v > 0 ? meta.color : 'var(--text3)' }}>{v}</span>
                </div>
                <input
                  type="range" min="0" max="4" step="1" value={v}
                  onChange={(e) => setSliders((prev) => ({ ...prev, [f.key]: parseInt(e.target.value) }))}
                  style={{ accentColor: meta.color }}
                />
              </div>
            );
          })}
        </div>

        <div className="sev-cap"><span>0 · none</span><span>4 · severe</span></div>

        <div style={{ display: 'flex', gap: 8, marginTop: 14, alignItems: 'center' }}>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ flex: 1 }} />
          <button className="bp2" onClick={save} style={{ width: 'auto', padding: '12px 20px' }}>
            <i className="ti ti-check" /> Save
          </button>
        </div>
        {saved && (
          <div style={{ fontSize: 'var(--fs-2)', color: 'var(--green)', marginTop: 8, fontWeight: 600 }}>
            <i className="ti ti-check" /> Entry saved!
          </div>
        )}
      </div>
      )}

      {view === 'trends' && (
        entries.length === 0 ? (
          <div className="card">
            <div className="ct"><i className="ti ti-chart-line" />Your trends</div>
            <TrendEmpty icon="ti-activity" title="No symptoms logged yet" hint="Log a few days and you'll see how your symptoms move over time — the pattern is what helps your team spot a relapse early. 📈" />
          </div>
        ) : (
        <>
          <TrendCard icon="ti-pulse" title="Overall" right={<RangeToggle value={range} onChange={setRange} />}>
            <div className="spark-row">
              <div>
                <div className="spark-lbl">Most recent log</div>
                <div className="spark-val">{lastEntry ? fmtShort(lastEntry.date) : '—'}<span> · {lastEntry ? `${countOf(lastEntry)} active` : ''}</span></div>
              </div>
              <Sparkline data={spark7} width={110} height={34} />
            </div>
            <StatRow items={[
              { label: 'Days w/ symptoms', value: daysWithSymptoms },
              { label: 'Avg severity', value: avgSev == null ? '—' : avgSev.toFixed(1) },
              { label: 'Peak severity', value: peakSev == null ? '—' : peakSev },
            ]} />
            <div style={{ margin: '4px 0 12px' }}><TrendPill trend={sevTrend} /></div>
            <div className="sub-h" style={{ marginTop: 0 }}>Total severity per day</div>
            <TrendChart type="line" labels={labels} height={175} valueSuffix=" pts"
              datasets={[{ label: 'Severity', data: sevSeries.map((p) => p.value) }]} />
            <div className="sub-h" style={{ marginTop: 14 }}>How many symptoms per day</div>
            <TrendChart type="line" labels={labels} height={150} stepSize={1} valueSuffix=""
              datasets={[{ label: 'Symptoms', data: cntSeries.map((p) => p.value), color: 'var(--amber)' }]} />
          </TrendCard>

          <TrendCard icon="ti-chart-bar" title="Most common symptoms">
            {topFive.length === 0 ? (
              <div className="em">Nothing recorded in this range</div>
            ) : (
              <TrendChart type="bar" height={165} valueSuffix=" days"
                labels={topFive.map(([k]) => labelOf(k))}
                datasets={[{ label: 'Days present', data: topFive.map(([, v]) => v), colors: topFive.map(([k]) => symColors[k]) }]}
                stepSize={1} />
            )}
          </TrendCard>

          <TrendCard icon="ti-grid-dots" title="Occurrence map">
            <div className="hm-wrap">
              <div className="hm">
                {symFields.map((f) => (
                  <div className="hm-row" key={f.key}>
                    <span className="hm-lbl">{f.label}</span>
                    <div className="hm-cells">
                      {heatKeys.map((k) => {
                        const v = heat[f.key]?.[k] ?? null;
                        return (
                          <span key={k} className="hm-cell"
                            title={`${f.label} · ${fmtShort(k)} · ${v == null ? 'no entry' : `severity ${v}`}`}
                            style={{ background: v == null ? 'var(--bg3)' : v === 0 ? 'var(--bg2)' : symColors[f.key], opacity: v == null || v === 0 ? 1 : 0.3 + (v / 4) * 0.7 }} />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="hm-scale">
              <span>Milder</span>
              <i style={{ opacity: 0.35 }} /><i style={{ opacity: 0.55 }} /><i style={{ opacity: 0.75 }} /><i style={{ opacity: 1 }} />
              <span>Severe</span>
            </div>
          </TrendCard>

          {topPairs.length > 0 && (
            <TrendCard icon="ti-affiliate" title="Often together">
              <div className="cluster-list">
                {topPairs.map(([pair, n]) => {
                  const [a, b] = pair.split('|');
                  return (
                    <div className="cluster-row" key={pair}>
                      <span className="cluster-pair">
                        <i style={{ background: symColors[a] }} />{labelOf(a)}
                        <em>+</em>
                        <i style={{ background: symColors[b] }} />{labelOf(b)}
                      </span>
                      <b>{n} day{n === 1 ? '' : 's'}</b>
                    </div>
                  );
                })}
              </div>
              <p className="cluster-note">Symptoms that showed up on the same day. Patterns like these are useful to mention to your care team.</p>
            </TrendCard>
          )}
        </>
        )
      )}

      {view === 'history' && (
      <div className="card">
        <div className="ct"><i className="ti ti-history" />Recent entries</div>
        <div id="sym-history">
          {history.length === 0 ? (
            <div className="em">No entries yet</div>
          ) : (
            history.map((e, i) => {
              const d = new Date(e.date + 'T00:00:00');
              const ds = `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
              const top = symFields
                .filter((f) => e.vals[f.key] > 0)
                .sort((a, b) => e.vals[b.key] - e.vals[a.key])
                .slice(0, 4);
              return (
                <div key={i} className="hist-entry">
                  <div className="hist-date">{ds}</div>
                  <div className="hist-chips">
                    {top.length ? (
                      top.map((f) => (
                        <span key={f.key} className="sym-chip">
                          <i style={{ background: symColors[f.key] }} />
                          {f.label} {e.vals[f.key]}
                        </span>
                      ))
                    ) : (
                      <span style={{ color: 'var(--text3)', fontSize: 'var(--fs-1)' }}>All 0</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
      )}
    </div>
  );
}
