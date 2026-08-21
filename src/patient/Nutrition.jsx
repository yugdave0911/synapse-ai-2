// src/patient/Nutrition.jsx — daily intake log + trends.
//
// NO CALORIE GOAL. Calories are tracked and charted, but never scored against a
// limit: for a teen managing a chronic condition, a red "over budget" ring turns
// eating into failure. What we *do* judge is food QUALITY — every logged item is
// filed under whole grains / leafy greens / fruit / dairy / lean protein (or
// "other"), which gives a far more useful signal than a number.
//
// Keeps the original smart input-assist (USDA database first, AI estimate as a
// fallback); trends and past days sit behind their own tabs.
import { useMemo, useRef, useState } from 'react';
import { useDailyLog, todayKey } from '../lib/store';
import { searchFoods, estimateFood } from '../lib/assist';
import ScreenSkeleton from '../components/ScreenSkeleton';
import TrendChart from '../components/TrendChart';
import { RangeToggle, TrendPill, StatRow, TrendEmpty, TrendCard, ViewTabs, viewsFor } from '../components/Trend';
import { lastDays, shortDate, longDate, dailySeries, weeklyBuckets, trendIndicator, seriesSum } from '../lib/trends';
import { useDismiss } from '../lib/useDismiss';

// The quality vocabulary, in three groups. Every colour clears 4.5:1 against
// WHITE — these are chip fills carrying white text, not just chart swatches.
// Hues stay inside a family per group (greens/earth for encouraged, warm reds
// for limit) so the group reads before the individual category does.
export const GROUPS = {
  encouraged: { label: 'Encouraged', short: 'Encouraged', color: '#4C7340', icon: 'ti-circle-check' },
  limit: { label: 'Limit', short: 'Limit', color: '#A0483A', icon: 'ti-alert-triangle' },
  neutral: { label: 'Neutral', short: 'Neutral', color: '#6E665F', icon: 'ti-minus' },
};

export const QUALITY = [
  // ✅ encouraged
  { key: 'whole_grain', label: 'Whole grain', short: 'Grain', emoji: '🌾', color: '#8A6A1F', group: 'encouraged' },
  { key: 'veg', label: 'Leafy green / vegetable', short: 'Veg', emoji: '🥬', color: '#4C7340', group: 'encouraged' },
  { key: 'lean_protein', label: 'Lean protein', short: 'Protein', emoji: '🍗', color: '#8C5A73', group: 'encouraged' },
  { key: 'fruit', label: 'Fruit', short: 'Fruit', emoji: '🍎', color: '#B4573F', group: 'encouraged' },
  { key: 'nuts_seeds', label: 'Nuts & seeds', short: 'Nuts', emoji: '🥜', color: '#7A5A3C', group: 'encouraged' },
  { key: 'legumes', label: 'Legumes / beans', short: 'Legumes', emoji: '🫘', color: '#6B5E8A', group: 'encouraged' },
  { key: 'healthy_fat', label: 'Healthy fat', short: 'Good fat', emoji: '🥑', color: '#5A7350', group: 'encouraged' },
  { key: 'dairy', label: 'Dairy', short: 'Dairy', emoji: '🧀', color: '#5B6E92', group: 'encouraged' },
  // ⚠️ limit
  { key: 'processed', label: 'Processed / packaged', short: 'Processed', emoji: '🏭', color: '#7A5F52', group: 'limit' },
  { key: 'sugary', label: 'Sugary food or drink', short: 'Sugary', emoji: '🍬', color: '#A63F6B', group: 'limit' },
  { key: 'fried', label: 'Fried food', short: 'Fried', emoji: '🍟', color: '#9C5A22', group: 'limit' },
  { key: 'fatty', label: 'Fatty / saturated', short: 'Fatty', emoji: '🥓', color: '#8F4A44', group: 'limit' },
  { key: 'refined_carb', label: 'Refined carb', short: 'Refined', emoji: '🍞', color: '#87703A', group: 'limit' },
  { key: 'fast_food', label: 'Fast food', short: 'Fast food', emoji: '🍔', color: '#A0483A', group: 'limit' },
  // neutral
  { key: 'other', label: 'Other', short: 'Other', emoji: '🍽️', color: '#6E665F', group: 'neutral' },
];

// Earlier builds used a smaller vocabulary. Without this map every previously
// logged item would silently re-file itself as "Other" and the quality history
// would rewrite itself — so old keys resolve to their new equivalents.
const ALIASES = {
  leafy_greens: 'veg',
  fruits: 'fruit',
  whole_grains: 'whole_grain',
};

const NEUTRAL = QUALITY[QUALITY.length - 1];
const qOf = (k) => QUALITY.find((q) => q.key === (ALIASES[k] || k)) || NEUTRAL;
const groupOf = (k) => qOf(k).group;

export const ENCOURAGED = QUALITY.filter((q) => q.group === 'encouraged');
export const LIMIT = QUALITY.filter((q) => q.group === 'limit');

// Quick picks carry a sensible default category — still editable after logging.
const PRESETS = [
  { name: 'Oatmeal', cal: 150, carb: 27, prot: 5, fat: 3, quality: 'whole_grain' },
  { name: 'Banana', cal: 105, carb: 27, prot: 1, fat: 0, quality: 'fruit' },
  { name: 'Greek yogurt', cal: 100, carb: 6, prot: 17, fat: 0, quality: 'dairy' },
  { name: 'Grilled salmon', cal: 280, carb: 0, prot: 39, fat: 13, quality: 'lean_protein' },
  { name: 'Leafy salad', cal: 70, carb: 8, prot: 3, fat: 4, quality: 'veg' },
  { name: 'Almonds 1oz', cal: 165, carb: 6, prot: 6, fat: 14, quality: 'nuts_seeds' },
  { name: 'Brown rice', cal: 215, carb: 45, prot: 5, fat: 2, quality: 'whole_grain' },
  { name: 'Eggs (2)', cal: 140, carb: 1, prot: 12, fat: 10, quality: 'lean_protein' },
];

function ConfDot({ source, confidence }) {
  if (!source || source === 'manual') return null;
  const color = confidence === 'high' ? 'var(--primary)' : confidence === 'medium' ? 'var(--amber)' : 'var(--text3)';
  const title = source === 'database' ? 'From food database' : `AI estimate (${confidence})`;
  return <span className="conf-dot" style={{ background: color }} title={title} />;
}

export default function Nutrition() {
  const { today: foods, history, addToday, removeById, loading } = useDailyLog('foodLog', 'nutrition_logs');
  const [form, setForm] = useState({ name: '', cal: '', carb: '', prot: '', fat: '', quality: 'other' });
  const [range, setRange] = useState(30);
  const [tipDismissed, dismissTip] = useDismiss('nutrition');
  const [view, setView] = useState('log');

  const [matches, setMatches] = useState([]);
  const [acOpen, setAcOpen] = useState(false);
  const [estBusy, setEstBusy] = useState(false);
  const [draft, setDraft] = useState(null);
  const [hint, setHint] = useState('');
  const timer = useRef(null);

  const cals = foods.reduce((s, f) => s + (f.cal || 0), 0);
  const carbs = foods.reduce((s, f) => s + (f.carb || 0), 0);
  const prot = foods.reduce((s, f) => s + (f.prot || 0), 0);
  const fat = foods.reduce((s, f) => s + (f.fat || 0), 0);

  const goodToday = foods.filter((f) => groupOf(f.quality) === 'encouraged').length;
  const limitToday = foods.filter((f) => groupOf(f.quality) === 'limit').length;
  const qualityToday = foods.length ? Math.round((goodToday / foods.length) * 100) : null;

  // ---------- trend data ----------
  const rows = useMemo(
    () => Object.entries(history || {}).flatMap(([d, arr]) => (arr || []).map((r) => ({ ...r, date: d }))),
    [history],
  );

  const calSeries = useMemo(
    () => dailySeries(rows, { days: range, dateOf: (r) => r.date, valueOf: (r) => r.cal || 0, agg: 'sum' }),
    [rows, range],
  );
  const macroSeries = useMemo(() => {
    const mk = (f) => dailySeries(rows, { days: range, dateOf: (r) => r.date, valueOf: f, agg: 'sum' });
    return {
      carb: mk((r) => (r.carb || 0) * 4),
      prot: mk((r) => (r.prot || 0) * 4),
      fat: mk((r) => (r.fat || 0) * 9),
    };
  }, [rows, range]);

  // Encouraged and Limit as a share of everything logged that day. Both are
  // plotted so the two lines can be read against each other — "more good" and
  // "less bad" are different stories and a single score hides which one moved.
  const groupSeries = useMemo(() => {
    const keys = lastDays(range);
    const byDay = new Map(keys.map((k) => [k, []]));
    for (const r of rows) if (byDay.has(r.date)) byDay.get(r.date).push(r);
    const pct = (arr, g) => Math.round((arr.filter((f) => groupOf(f.quality) === g).length / arr.length) * 100);
    const enc = [];
    const lim = [];
    for (const k of keys) {
      const arr = byDay.get(k);
      enc.push({ key: k, value: arr.length ? pct(arr, 'encouraged') : null });
      lim.push({ key: k, value: arr.length ? pct(arr, 'limit') : null });
    }
    return { enc, lim };
  }, [rows, range]);
  const qualitySeries = groupSeries.enc;

  // Per-category counts, plus the three group totals for the pie.
  const dist = useMemo(() => {
    const c = Object.fromEntries(QUALITY.map((q) => [q.key, 0]));
    const cutoff = lastDays(range)[0];
    for (const r of rows) if (r.date >= cutoff) c[qOf(r.quality).key]++;
    return c;
  }, [rows, range]);
  const distTotal = Object.values(dist).reduce((a, b) => a + b, 0);

  const groupDist = useMemo(() => {
    const c = { encouraged: 0, limit: 0, neutral: 0 };
    for (const q of QUALITY) c[q.group] += dist[q.key] || 0;
    return c;
  }, [dist]);

  const weekly = useMemo(() => weeklyBuckets(calSeries, 'sum'), [calSeries]);
  const qualityTrend = useMemo(() => trendIndicator(qualitySeries, { higherIsBetter: true }), [qualitySeries]);

  const daysLogged = calSeries.filter((p) => p.value != null).length;
  const avgCal = daysLogged ? Math.round(seriesSum(calSeries) / daysLogged) : 0;
  const avgQuality = (() => {
    const v = qualitySeries.map((p) => p.value).filter((x) => x != null);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  })();

  const labels = calSeries.map((p) => shortDate(p.key));
  const hasTrendData = rows.length > 0;

  // ---------- history ----------
  // Past days only; today is already the whole Log tab, so repeating it here
  // would just be the same list twice.
  const pastDays = useMemo(() => {
    const day = todayKey();
    return Object.entries(history || {})
      .filter(([d, arr]) => d !== day && (arr || []).length)
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([d, arr]) => {
        const good = arr.filter((f) => groupOf(f.quality) === 'encouraged').length;
        return {
          date: d,
          items: arr,
          cal: Math.round(arr.reduce((s, f) => s + (f.cal || 0), 0)),
          quality: Math.round((good / arr.length) * 100),
        };
      });
  }, [history]);

  // ---------- input assist ----------
  function onName(value) {
    setForm((f) => ({ ...f, name: value }));
    clearTimeout(timer.current);
    if (value.trim().length < 2) { setMatches([]); setAcOpen(false); return; }
    timer.current = setTimeout(async () => {
      const res = await searchFoods(value.trim());
      setMatches(res);
      setAcOpen(res.length > 0);
    }, 300);
  }
  function applyMatch(m) {
    setForm((f) => ({ ...f, name: m.name, cal: String(m.cal), carb: String(m.carb), prot: String(m.prot), fat: String(m.fat) }));
    setDraft({ source: 'database', confidence: 'high' });
    setHint(`~${m.cal} kcal${m.per === '100g' ? ' · per 100g' : ''} · tap to adjust`);
    setAcOpen(false);
  }
  async function runEstimate() {
    const text = form.name.trim();
    if (!text || estBusy) return;
    setEstBusy(true); setAcOpen(false);
    const s = await estimateFood(text);
    setEstBusy(false);
    if (!s) { setHint('Could not estimate — enter values by hand.'); return; }
    setForm((f) => ({ ...f, name: s.name, cal: String(s.cal), carb: String(s.carb), prot: String(s.prot), fat: String(s.fat) }));
    setDraft({ source: s.source, confidence: s.confidence });
    setHint(`~${s.cal} kcal · estimate · tap to adjust`);
  }
  function setMacro(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setDraft(null); setHint('');
  }
  function add() {
    if (!form.name.trim()) return;
    addToday({
      name: form.name.trim(),
      cal: parseFloat(form.cal) || 0,
      carb: parseFloat(form.carb) || 0,
      prot: parseFloat(form.prot) || 0,
      fat: parseFloat(form.fat) || 0,
      quality: form.quality || 'other',
      source: draft?.source || 'manual',
      confidence: draft?.confidence || 'manual',
    });
    setForm({ name: '', cal: '', carb: '', prot: '', fat: '', quality: 'other' });
    setDraft(null); setHint(''); setMatches([]);
  }

  if (loading) return <ScreenSkeleton chart rows={3} />;

  const macroCal = { carb: carbs * 4, prot: prot * 4, fat: fat * 9 };
  const macroTotal = macroCal.carb + macroCal.prot + macroCal.fat || 1;

  return (
    <div className="sec active">
      {!tipDismissed && (
        <div className="tip tip-dismiss">
          <i className="ti ti-info-circle" />Anti-inflammatory eating may help with MS symptoms — omega-3s, leafy greens, whole grains. There's no calorie target here; quality matters more than a number.
          <button className="tip-x" onClick={dismissTip} aria-label="Dismiss"><i className="ti ti-x" /></button>
        </div>
      )}

      {/* ---------- today: the at-a-glance summary stays above the tabs, so
           switching to Trends never hides where you are right now ---------- */}
      <div className="card">
        <div className="ct"><i className="ti ti-flame" />Today's intake</div>

        <div className="kcal-hero">
          <div className="kcal-num">{Math.round(cals)}<span>kcal</span></div>
          <div className="kcal-sub">{foods.length} item{foods.length === 1 ? '' : 's'} logged today</div>
        </div>

        {/* macro split — proportion, not progress toward a goal */}
        <div className="macro-split" aria-label="Macro split">
          <span style={{ width: `${(macroCal.carb / macroTotal) * 100}%`, background: 'var(--primary)' }} />
          <span style={{ width: `${(macroCal.prot / macroTotal) * 100}%`, background: 'var(--green)' }} />
          <span style={{ width: `${(macroCal.fat / macroTotal) * 100}%`, background: 'var(--amber)' }} />
        </div>
        <div className="tleg2">
          <span><i style={{ background: 'var(--primary)' }} />Carbs {Math.round(carbs)}g</span>
          <span><i style={{ background: 'var(--green)' }} />Protein {Math.round(prot)}g</span>
          <span><i style={{ background: 'var(--amber)' }} />Fat {Math.round(fat)}g</span>
        </div>

        {qualityToday != null && (
          <div className="qual-today">
            <div className="qual-bar">
              <span style={{ width: `${qualityToday}%`, background: GROUPS.encouraged.color }} />
              <span style={{ width: `${Math.round((limitToday / foods.length) * 100)}%`, background: GROUPS.limit.color }} />
            </div>
            <div className="qual-txt">
              <b>{goodToday}</b> encouraged{limitToday > 0 ? <> · <b>{limitToday}</b> to limit</> : ''} of {foods.length} today
            </div>
          </div>
        )}
      </div>

      <ViewTabs value={view} onChange={setView} items={viewsFor('ti-salad')} />

      {view === 'log' && (
      <div className="card">
        <div className="ct"><i className="ti ti-plus" />Log food</div>

        <div className="sub-h" style={{ marginTop: 0 }}>Quick add</div>
        <div className="tr qa">
          {PRESETS.map((p) => (
            <button key={p.name} className="tp" onClick={() => addToday({ ...p, source: 'database', confidence: 'high' })}>
              <i className="ti ti-plus" />{p.name}
            </button>
          ))}
        </div>

        <div className="sub-h" style={{ marginTop: 14 }}>Food log</div>
        <div className="fl">
          {foods.length === 0 ? (
            <div className="em">No foods logged yet today</div>
          ) : (
            foods.map((f) => {
              const q = qOf(f.quality);
              return (
                <div key={f.id} className="fi">
                  <span className="fi-name">
                    {f.name}
                    <span className="q-chip" style={{ background: q.color }}>{q.short}</span>
                  </span>
                  <span className="fi-cal">
                    <ConfDot source={f.source} confidence={f.confidence} />{Math.round(f.cal)} kcal
                  </span>
                  <i className="ti ti-x" onClick={() => removeById(f.id)} style={{ cursor: 'pointer', color: 'var(--text3)', fontSize: 'var(--fs-5)' }} />
                </div>
              );
            })
          )}
        </div>

        <div className="sub-h" style={{ marginTop: 12 }}>Add custom food</div>
        <div className="fg">
          <div className="fu ac-wrap">
            <input
              type="text" placeholder="Food item — start typing to search"
              value={form.name} onChange={(e) => onName(e.target.value)}
              onFocus={() => matches.length && setAcOpen(true)}
              onBlur={() => setTimeout(() => setAcOpen(false), 150)}
            />
            {acOpen && (
              <ul className="ac-menu">
                {matches.map((m) => (
                  <li key={m.ref} className="ac-item" onMouseDown={() => applyMatch(m)}>
                    <span className="ac-name">{m.name}</span>
                    <span className="ac-macros">{m.cal} kcal{m.per === '100g' ? ' /100g' : ''}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <input type="number" placeholder="Calories (kcal)" min="0" value={form.cal} onChange={(e) => setMacro('cal', e.target.value)} />
          <input type="number" placeholder="Carbs (g)" min="0" value={form.carb} onChange={(e) => setMacro('carb', e.target.value)} />
          <input type="number" placeholder="Protein (g)" min="0" value={form.prot} onChange={(e) => setMacro('prot', e.target.value)} />
          <input type="number" placeholder="Fat (g)" min="0" value={form.fat} onChange={(e) => setMacro('fat', e.target.value)} />

          {/* Fifteen categories is a lot of buttons, so they're banded by group.
              The heading carries the judgement; the button itself just names a
              food, which keeps "Fried food" from reading as a telling-off. */}
          <div className="fu">
            <div className="sub-h" style={{ marginTop: 2 }}>What kind of food is it?</div>
            {['encouraged', 'limit', 'neutral'].map((g) => (
              <div className={`q-band q-band--${g}`} key={g}>
                <div className="q-band-h">
                  <i className={`ti ${GROUPS[g].icon}`} style={{ color: GROUPS[g].color }} />
                  {GROUPS[g].label}
                </div>
                <div className="q-pick">
                  {QUALITY.filter((q) => q.group === g).map((q) => (
                    <button
                      key={q.key}
                      className={`q-opt ${form.quality === q.key ? 'on' : ''}`}
                      style={form.quality === q.key ? { background: q.color, borderColor: q.color } : undefined}
                      onClick={() => setForm((f) => ({ ...f, quality: q.key }))}
                      aria-pressed={form.quality === q.key}
                    >
                      <span aria-hidden="true">{q.emoji}</span> {q.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {form.name.trim() && draft?.source !== 'database' && (
            <button className="bs fu assist-est" onClick={runEstimate} disabled={estBusy}>
              <i className="ti ti-sparkles" />{estBusy ? 'Estimating…' : "Can't find it? Estimate from description"}
            </button>
          )}
          {hint && (
            <div className="fu assist-hint">
              <i className="ti ti-info-circle" /><span>{hint}</span>
              {draft && <span className={`conf-chip ${draft.confidence}`}>{draft.source === 'database' ? 'Database' : 'Estimate'} · {draft.confidence}</span>}
            </div>
          )}
          <button className="bp2 fu" onClick={add}><i className="ti ti-plus" /> Add food</button>
        </div>
      </div>
      )}

      {/* ---------- trends ---------- */}
      {view === 'trends' && (!hasTrendData ? (
        <div className="card">
          <div className="ct"><i className="ti ti-chart-line" />Your trends</div>
          <TrendEmpty icon="ti-salad" title="No meals logged yet" hint="Log a few days of food and your calorie and quality trends will appear here. 🥗" />
        </div>
      ) : (
        <>
          <TrendCard icon="ti-chart-line" title="Your trends" right={<RangeToggle value={range} onChange={setRange} />}>
            <StatRow items={[
              { label: 'Days logged', value: daysLogged },
              { label: 'Avg / day', value: avgCal, unit: 'kcal' },
              { label: 'Quality', value: avgQuality == null ? '—' : avgQuality, unit: avgQuality == null ? '' : '%' },
            ]} />
            <div className="sub-h" style={{ marginTop: 6 }}>Daily calories, by macro</div>
            <TrendChart
              type="bar" stacked labels={labels} height={190} valueSuffix=" kcal"
              hideLegend={false}
              datasets={[
                { label: 'Carbs', data: macroSeries.carb.map((p) => p.value), color: 'var(--primary)' },
                { label: 'Protein', data: macroSeries.prot.map((p) => p.value), color: 'var(--green)' },
                { label: 'Fat', data: macroSeries.fat.map((p) => p.value), color: 'var(--amber)' },
              ]}
            />
          </TrendCard>

          <TrendCard icon="ti-award" title="Diet quality" right={<TrendPill trend={qualityTrend} />}>
            <div className="sub-h" style={{ marginTop: 0 }}>Encouraged vs limit, share of each day</div>
            <TrendChart
              type="line" labels={labels} height={180} yMin={0} yMax={100} stepSize={25} valueSuffix="%"
              hideLegend={false}
              datasets={[
                { label: 'Encouraged', data: groupSeries.enc.map((p) => p.value), color: GROUPS.encouraged.color },
                { label: 'Limit', data: groupSeries.lim.map((p) => p.value), color: GROUPS.limit.color, fill: false },
              ]}
            />

            <div className="sub-h" style={{ marginTop: 14 }}>What you've been eating</div>
            {distTotal === 0 ? (
              <div className="em">Nothing categorised in this range yet</div>
            ) : (
              <>
                <TrendChart
                  type="doughnut" height={190}
                  labels={Object.keys(groupDist).map((g) => GROUPS[g].label)}
                  datasets={[{
                    label: 'Items',
                    data: Object.keys(groupDist).map((g) => groupDist[g]),
                    colors: Object.keys(groupDist).map((g) => GROUPS[g].color),
                  }]}
                />
                <div className="tleg2">
                  {Object.keys(groupDist).filter((g) => groupDist[g] > 0).map((g) => (
                    <span key={g}>
                      <i style={{ background: GROUPS[g].color }} />
                      {GROUPS[g].label} · {Math.round((groupDist[g] / distTotal) * 100)}%
                    </span>
                  ))}
                </div>

                {/* The group pie answers "how am I doing"; this answers "on
                    what", which is the part you can actually act on. */}
                <div className="sub-h" style={{ marginTop: 16 }}>By category</div>
                <ul className="q-breakdown">
                  {QUALITY.filter((q) => dist[q.key] > 0)
                    .sort((a, b) => dist[b.key] - dist[a.key])
                    .map((q) => (
                      <li key={q.key} className="q-brow">
                        <span className="q-brow-l">
                          <span aria-hidden="true">{q.emoji}</span>
                          {q.label}
                        </span>
                        <span className="q-brow-bar">
                          <span style={{ width: `${(dist[q.key] / distTotal) * 100}%`, background: q.color }} />
                        </span>
                        <span className="q-brow-n">{dist[q.key]}</span>
                      </li>
                    ))}
                </ul>
              </>
            )}
          </TrendCard>

          <TrendCard icon="ti-calendar-stats" title="Weekly totals">
            <TrendChart
              type="bar" height={160} valueSuffix=" kcal"
              labels={weekly.map((b) => shortDate(b.key))}
              datasets={[{ label: 'Calories', data: weekly.map((b) => b.value) }]}
            />
          </TrendCard>
        </>
      ))}

      {/* ---------- history ---------- */}
      {view === 'history' && (
        <div className="card">
          <div className="ct"><i className="ti ti-history" />Previous days</div>
          {pastDays.length === 0 ? (
            <TrendEmpty icon="ti-salad" title="Nothing before today" hint="Once you've logged on more than one day, your past meals collect here. 🥗" />
          ) : (
            pastDays.map((d) => (
              <div key={d.date} className="day-entry">
                <div className="day-head">
                  {longDate(d.date)}
                  <span className="day-sum">{d.cal} kcal · {d.quality}% quality</span>
                </div>
                <div className="fl">
                  {d.items.map((f) => {
                    const q = qOf(f.quality);
                    return (
                      <div key={f.id} className="fi">
                        <span className="fi-name">
                          {f.name}
                          <span className="q-chip" style={{ background: q.color }}>{q.short}</span>
                        </span>
                        <span className="fi-cal">{Math.round(f.cal)} kcal</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
