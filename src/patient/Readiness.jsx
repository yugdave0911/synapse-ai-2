// src/patient/Readiness.jsx — TRAQ transition-readiness assessment.
// Redesigned for progressive disclosure so the screen stays short:
//   • a compact score hero (always visible),
//   • a segmented sub-nav: Assess · Insights · History,
//   • the 12 questions grouped into 5 single-select domain accordions — you open
//     one domain at a time instead of scrolling one giant form.
import { useEffect, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import { useDatedRows, todayKey } from '../lib/store';
import { TR_DOMAINS, TR_NUM_Q, TR_MAX, traqBand } from './data/wellness';
import ScreenSkeleton from '../components/ScreenSkeleton';

const fmtDate = (iso) => {
  const d = new Date(iso + 'T00:00:00');
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
};

// Flatten domains → questions with a stable global index.
const FLAT = (() => {
  let gi = 0;
  return TR_DOMAINS.map((d) => ({
    ...d,
    questions: d.questions.map((q) => ({ text: q, idx: gi++ })),
  }));
})();

const VIEWS = [
  { key: 'assess', label: 'Assess', icon: 'ti-list-check' },
  { key: 'insights', label: 'Insights', icon: 'ti-chart-donut' },
  { key: 'history', label: 'History', icon: 'ti-history' },
];

export default function Readiness() {
  const { rows: entries, upsert, loading } = useDatedRows('traqEntries', 'readiness_logs');
  const [scores, setScores] = useState(() => new Array(TR_NUM_Q).fill(0));
  const [selfReady, setSelfReady] = useState(0);
  const [date, setDate] = useState(todayKey());
  const [saved, setSaved] = useState(false);
  const [view, setView] = useState('assess');
  const [openDomain, setOpenDomain] = useState(0);
  const canvasRef = useRef(null);
  const chartRef = useRef(null);

  const total = scores.reduce((s, v) => s + v, 0);
  const band = traqBand(total);
  const setScore = (idx, v) => setScores((prev) => prev.map((x, i) => (i === idx ? v : x)));
  const domainScore = (d) => d.questions.reduce((s, q) => s + scores[q.idx], 0);
  const answeredCount = scores.filter((v) => v > 0).length;

  function save() {
    const domains = {};
    FLAT.forEach((d) => { domains[d.name] = domainScore(d); });
    upsert({ date, total, scores: scores.slice(), domains, self_ready: selfReady });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  function clearAnswers() {
    setScores(new Array(TR_NUM_Q).fill(0));
    setSelfReady(0);
  }

  // Trend chart — only built while the Insights view is active.
  useEffect(() => {
    if (view !== 'insights' || !canvasRef.current) return;
    const recent = entries.slice(-14);
    const labels = recent.length ? recent.map((e) => fmtDate(e.date).slice(0, -5)) : ['No data yet'];
    if (chartRef.current) chartRef.current.destroy();
    const css = getComputedStyle(document.documentElement);
    const ink = css.getPropertyValue('--text2').trim() || '#666';
    const coral = css.getPropertyValue('--accent').trim() || '#C96F5B';
    const chartFill = css.getPropertyValue('--chart-fill').trim() || 'rgba(201,111,91,.14)';
    const gridLine = css.getPropertyValue('--border').trim() || 'rgba(72,55,44,.11)';
    chartRef.current = new Chart(canvasRef.current.getContext('2d'), {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Total', data: recent.length ? recent.map((e) => e.total) : [0],
          borderColor: coral, backgroundColor: chartFill,
          pointBackgroundColor: coral, pointBorderColor: coral,
          tension: 0.38, fill: true, pointRadius: 3, pointHoverRadius: 5, borderWidth: 2.25,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { min: 0, max: TR_MAX, ticks: { stepSize: 30, font: { size: 11 }, color: ink }, grid: { color: gridLine } },
          x: { ticks: { font: { size: 10 }, maxRotation: 45, color: ink }, grid: { display: false } },
        },
      },
    });
    return () => { if (chartRef.current) { chartRef.current.destroy(); chartRef.current = null; } };
  }, [entries, view]);

  const history = entries.slice().reverse().slice(0, 7);
  const RING = 62;

  if (loading) return <ScreenSkeleton chart rows={3} />;

  return (
    <div className="sec active">
      <div className="tip">
        <i className="ti ti-info-circle" />The <strong>&nbsp;TRAQ</strong>&nbsp;— rate how independently you can manage your own care across 5 areas.
      </div>

      {/* Score hero */}
      <div className="card rd-hero">
        <div className="ring-wrap rd-ring">
          <svg width="112" height="112" viewBox="0 0 150 150">
            <circle cx="75" cy="75" r={RING} fill="none" stroke="var(--bg3)" strokeWidth="12" />
            <circle cx="75" cy="75" r={RING} fill="none" stroke={band.color} strokeWidth="12" strokeLinecap="round"
              strokeDasharray={2 * Math.PI * RING} strokeDashoffset={2 * Math.PI * RING * (1 - total / TR_MAX)}
              transform="rotate(-90 75 75)" style={{ transition: 'stroke-dashoffset .4s ease' }} />
          </svg>
          <div className="ring-center">
            <div className="ring-num">{total}</div>
            <div className="ring-lbl">of {TR_MAX}</div>
          </div>
        </div>
        <div className="rd-hero-meta">
          <span className="conf-chip" style={{ color: band.color, marginLeft: 0 }}>{band.label}</span>
          <div className="rd-hero-answered">{answeredCount}/{TR_NUM_Q} rated</div>
          <div className="rd-hero-bands">0–48 Early · 49–84 Developing · 85–120 Ready</div>
        </div>
      </div>

      {/* Sub-nav */}
      <div className="seg">
        {VIEWS.map((v) => (
          <button key={v.key} className={`seg-btn ${view === v.key ? 'active' : ''}`} onClick={() => setView(v.key)}>
            <i className={`ti ${v.icon}`} /><span>{v.label}</span>
          </button>
        ))}
      </div>

      {/* ---- Assess ---- */}
      {view === 'assess' && (
        <>
          <div className="rd-lead">Rate each from <strong>0</strong> (not at all) to <strong>10</strong> (fully on my own). Tap an area to open it.</div>

          {FLAT.map((d, di) => {
            const open = openDomain === di;
            const sc = domainScore(d);
            const max = d.questions.length * 10;
            return (
              <div key={d.name} className={`rd-acc ${open ? 'open' : ''}`} style={{ '--dc': d.color }}>
                <button className="rd-acc-head" onClick={() => setOpenDomain(open ? -1 : di)}>
                  <span className="rd-acc-ic"><i className={`ti ${d.icon}`} /></span>
                  <span className="rd-acc-name">{d.name}</span>
                  <span className="rd-acc-score">{sc}/{max}</span>
                  <i className="ti ti-chevron-down rd-acc-chev" />
                </button>
                {open && (
                  <div className="rd-acc-body">
                    {d.questions.map((q) => (
                      <div key={q.idx} className="tr-q">
                        <div className="tr-qt">
                          <span className="tr-num" style={{ background: d.color }}>{q.idx + 1}</span>{q.text}
                        </div>
                        <div className="tr-srow">
                          <span className="tr-end">0</span>
                          <input type="range" min="0" max="10" step="1" value={scores[q.idx]} onChange={(e) => setScore(q.idx, parseInt(e.target.value))} />
                          <span className="tr-end">10</span>
                          <span className="tr-val" style={{ '--dc': d.color }}>{scores[q.idx]}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          <div className="card" style={{ marginTop: 12 }}>
            <div className="ct"><i className="ti ti-star" />Self-rating <span style={{ fontSize: 'var(--fs-1)', fontWeight: 600, color: 'var(--text3)', marginLeft: 'auto' }}>not scored</span></div>
            <div style={{ fontSize: 'var(--fs-3)', fontWeight: 500, marginBottom: 10 }}>How ready do you feel to move to adult healthcare?</div>
            <div className="tr-srow">
              <span className="tr-end">0</span>
              <input type="range" min="0" max="10" step="1" value={selfReady} onChange={(e) => setSelfReady(parseInt(e.target.value))} />
              <span className="tr-end">10</span>
              <span className="tr-val" style={{ color: 'var(--primary)' }}>{selfReady}</span>
            </div>
          </div>

          <div className="rd-save">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <button className="bp2" style={{ width: 'auto', padding: '12px 18px' }} onClick={save}><i className="ti ti-device-floppy" /> Save</button>
          </div>
          {saved && <div className="save-msg"><i className="ti ti-check" /> Assessment saved!</div>}
          <div style={{ paddingBottom: 8 }}>
            <button className="bs" onClick={clearAnswers}><i className="ti ti-eraser" /> Clear current answers</button>
          </div>
        </>
      )}

      {/* ---- Insights ---- */}
      {view === 'insights' && (
        <>
          <div className="card">
            <div className="ct"><i className="ti ti-layout-list" />Domain breakdown</div>
            {FLAT.map((d) => {
              const sc = domainScore(d);
              const max = d.questions.length * 10;
              return (
                <div key={d.name} style={{ marginBottom: 10 }}>
                  <div className="cr2"><span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text)' }}><i className={`ti ${d.icon}`} style={{ color: d.color, fontSize: 'var(--fs-4)' }} />{d.name}</span><span>{sc}/{max}</span></div>
                  <div className="bw"><div className="bf" style={{ width: `${(sc / max) * 100}%`, background: d.color }} /></div>
                </div>
              );
            })}
          </div>

          <div className="card">
            <div className="ct"><i className="ti ti-chart-line" />Readiness over time</div>
            <div style={{ fontSize: 'var(--fs-1)', color: 'var(--text2)', marginBottom: 6 }}>{entries.length ? `Last ${Math.min(entries.length, 14)} assessments` : 'Save an entry to see your trend.'}</div>
            <div className="cw"><canvas ref={canvasRef} role="img" aria-label="Readiness trend" /></div>
          </div>
        </>
      )}

      {/* ---- History ---- */}
      {view === 'history' && (
        <div className="card">
          <div className="ct"><i className="ti ti-history" />Assessment history</div>
          {history.length === 0 ? (
            <div className="em">No entries yet — save one from the Assess tab.</div>
          ) : (
            history.map((e, i) => (
              <div key={i} className="row">
                <span className="rl2">{fmtDate(e.date)}</span>
                <span className="rv">{e.total}/{TR_MAX} · {traqBand(e.total).label}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
