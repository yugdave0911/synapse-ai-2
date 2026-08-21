// src/components/TrendChart.jsx — the single Chart.js wrapper every trend uses.
//
// Why one component: four tabs had hand-rolled Chart.js blocks that each set
// their own colours, fonts and grid, so they drifted apart and none of them read
// the theme. This one pulls ink/grid/accent from the CSS tokens at build time,
// so light/dark and any palette change flow through automatically.
//
// Gaps are real: `spanGaps:false` means a day with no entry leaves a break in
// the line rather than implying a zero.
import { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';

function tokens() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n, f) => (cs.getPropertyValue(n) || '').trim() || f;
  return {
    ink: v('--text2', '#71655D'),
    faint: v('--text3', '#8A7E75'),
    grid: v('--border', 'rgba(72,55,44,0.11)'),
    accent: v('--primary', '#A84E3B'),
    fill: v('--chart-fill', 'rgba(201,111,91,.14)'),
    card: v('--bg', '#FFFCF7'),
    cs,
  };
}

// A canvas is not the DOM: `var(--primary)` is not a valid fillStyle, and
// Chart.js doesn't complain — it just paints black. Callers naturally reach for
// tokens, so resolve them here, at the one boundary between CSS and canvas.
const VAR_RE = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/;
function literal(c, cs, fallback) {
  if (typeof c !== 'string') return c ?? fallback;
  const m = c.trim().match(VAR_RE);
  if (!m) return c;
  const val = (cs.getPropertyValue(m[1]) || '').trim();
  return val || (m[2] || '').trim() || fallback;
}

/**
 * type      'line' | 'bar' | 'doughnut'
 * labels    string[]
 * datasets  [{ label, data, color?, fill? }]
 * height    px
 * yMax/yMin optional axis clamps
 * stacked   stack bars
 * hideLegend  single-series charts name themselves in the card title
 */
export default function TrendChart({
  type = 'line',
  labels = [],
  datasets = [],
  height = 180,
  yMin,
  yMax,
  stepSize,
  stacked = false,
  hideLegend = true,
  valueSuffix = '',
}) {
  const canvasRef = useRef(null);
  const chartRef = useRef(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const t = tokens();
    if (chartRef.current) chartRef.current.destroy();

    const ds = datasets.map((d, i) => {
      const color = literal(d.color, t.cs, t.accent) || t.accent;
      if (type === 'doughnut') {
        return {
          label: d.label,
          data: d.data,
          backgroundColor: d.colors ? d.colors.map((c) => literal(c, t.cs, t.accent)) : [color],
          borderColor: t.card,
          borderWidth: 2,
        };
      }
      if (type === 'bar') {
        return {
          label: d.label,
          data: d.data,
          backgroundColor: color,
          borderRadius: 4,
          borderSkipped: false,
          maxBarThickness: 26,
        };
      }
      return {
        label: d.label,
        data: d.data,
        borderColor: color,
        backgroundColor: d.fill === false ? 'transparent' : (i === 0 ? t.fill : 'transparent'),
        fill: d.fill !== false,
        tension: 0.34,
        borderWidth: 2,
        pointRadius: labels.length > 31 ? 0 : 3,
        pointHoverRadius: 5,
        pointBackgroundColor: color,
        spanGaps: false,
      };
    });

    chartRef.current = new Chart(canvasRef.current.getContext('2d'), {
      type,
      data: { labels, datasets: ds },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: type === 'doughnut' ? 'nearest' : 'index', intersect: false },
        plugins: {
          legend: hideLegend
            ? { display: false }
            : {
                display: true,
                position: 'bottom',
                labels: { color: t.ink, boxWidth: 10, boxHeight: 10, usePointStyle: true, font: { size: 11 } },
              },
          tooltip: {
            backgroundColor: t.card,
            titleColor: v0(t.ink),
            bodyColor: t.ink,
            borderColor: t.grid,
            borderWidth: 1,
            padding: 10,
            displayColors: type === 'doughnut',
            callbacks: {
              label: (c) => {
                const raw = c.parsed?.y ?? c.parsed;
                if (raw == null) return 'No entry';
                const n = Math.round(raw * 10) / 10;
                return `${c.dataset.label ? c.dataset.label + ': ' : ''}${n}${valueSuffix}`;
              },
            },
          },
        },
        scales:
          type === 'doughnut'
            ? {}
            : {
                y: {
                  min: yMin,
                  max: yMax,
                  stacked,
                  beginAtZero: yMin == null,
                  ticks: { color: t.ink, font: { size: 11 }, stepSize, precision: 0 },
                  grid: { color: t.grid, drawTicks: false },
                  border: { display: false },
                },
                x: {
                  stacked,
                  ticks: {
                    color: t.faint,
                    font: { size: 10 },
                    maxRotation: 0,
                    autoSkip: true,
                    maxTicksLimit: 6,
                  },
                  grid: { display: false },
                  border: { color: t.grid },
                },
              },
      },
    });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [type, labels, datasets, yMin, yMax, stepSize, stacked, hideLegend, valueSuffix]);

  return (
    <div className="cw" style={{ height }}>
      <canvas ref={canvasRef} role="img" aria-label={datasets[0]?.label || 'Trend chart'} />
    </div>
  );
}

// Chart.js wants a solid title colour; the ink token already is one.
function v0(x) {
  return x;
}
