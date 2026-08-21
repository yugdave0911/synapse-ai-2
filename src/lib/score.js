// src/lib/score.js
// The physician-facing progress score.
//
// A physician has to be able to trust this number and, when a patient asks,
// explain it. So the SCORE IS COMPUTED HERE, deterministically, from the
// patient's own tracking — not produced by the model. The AI's only job
// (physician.mjs) is to narrate what the number and the flags mean. This mirrors
// the rest of the app: the model classifies or summarizes, the math decides.
//
// Pure and framework-free on purpose: the physician demo runs it in the browser
// over sample data, and the real path can run the exact same function over rows
// pulled from Supabase — one source of truth for the number.

export const SYMPTOM_KEYS = ['fatigue', 'vision', 'numbness', 'weakness', 'balance', 'bladder', 'cog', 'pain'];
// Symptoms most associated with a relapse — a spike here is worth surfacing on
// its own, not just averaged into the burden.
const RELAPSE_KEYS = ['vision', 'weakness', 'balance', 'numbness'];
const SEV_MAX = 4; // per-symptom slider maximum (0–4)

const clamp = (n, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function dayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// The N days ending on `end` (inclusive), oldest first.
function windowDays(end, n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(end);
    d.setDate(end.getDate() - i);
    out.push(dayKey(d));
  }
  return out;
}
const inSet = (rows, set) => rows.filter((r) => set.has(r.date));

// ---- individual health components (each 0–100, higher = better) -------------

function symptomComponent(rows) {
  if (!rows.length) return null;
  // Daily total severity, 0 (nothing) … 32 (every symptom maxed).
  const totals = rows.map((r) => SYMPTOM_KEYS.reduce((s, k) => s + (Number(r.vals?.[k]) || 0), 0));
  const mean = avg(totals);
  // A calm week sits near 0–2; ~10+ is a rough stretch. 100 at 0, ~30 at 10.
  const score = clamp(Math.round(100 - mean * 7));
  return { score, detail: `avg severity ${mean.toFixed(1)}/32 over ${rows.length} day${rows.length === 1 ? '' : 's'}` };
}

function sleepComponent(rows) {
  if (!rows.length) return null;
  const qMap = { poor: 25, fair: 55, good: 80, great: 100 };
  const nightScore = (r) => {
    const h = Number(r.hrs) || 0;
    // 7–9h is the target band; falls to 0 by ~4h short or ~11h long.
    let dur;
    if (h >= 7 && h <= 9) dur = 100;
    else if (h < 7) dur = clamp(((h - 4) / 3) * 100);
    else dur = clamp(100 - (h - 9) * 40);
    const q = qMap[r.quality] ?? 55;
    return 0.65 * dur + 0.35 * q;
  };
  const mean = avg(rows.map(nightScore));
  const hrsAvg = avg(rows.map((r) => Number(r.hrs) || 0));
  return { score: Math.round(mean), detail: `avg ${hrsAvg.toFixed(1)}h over ${rows.length} night${rows.length === 1 ? '' : 's'}` };
}

function moodComponent(rows) {
  if (!rows.length) return null;
  const mean = avg(rows.map((r) => Number(r.score) || 0)); // 1–5
  return { score: Math.round(clamp(((mean - 1) / 4) * 100)), detail: `avg ${mean.toFixed(1)}/5` };
}

function energyComponent(rows) {
  if (!rows.length) return null;
  const mean = avg(rows.map((r) => Number(r.score) || 0)); // 0–10
  return { score: Math.round(clamp(mean * 10)), detail: `avg ${mean.toFixed(1)}/10` };
}

function activityComponent(activeDays, windowLen) {
  if (activeDays == null) return null;
  // No target minutes any more — but movement is protective, so reward cadence.
  // ~every other day (0.45 of days) reads as fully on track.
  const frac = activeDays / windowLen;
  return { score: clamp(Math.round((frac / 0.45) * 100)), detail: `active ${activeDays}/${windowLen} days` };
}

// ---- engagement: are they actually tracking? --------------------------------

function engagementComponent(trackerDates, windowSet, windowLen) {
  // trackerDates: array of Sets (one per tracker) of dates logged in-window.
  const used = trackerDates.filter((s) => s.size > 0);
  const anyDay = new Set();
  let breadthSum = 0;
  for (const key of windowSet) {
    let n = 0;
    for (const s of trackerDates) if (s.has(key)) n++;
    if (n > 0) anyDay.add(key);
    breadthSum += n;
  }
  const consistency = anyDay.size / windowLen;               // days they showed up at all
  const breadth = used.length ? breadthSum / (windowLen * 6) : 0; // how many trackers, of 6
  const score = clamp(Math.round(100 * (0.7 * consistency + 0.3 * breadth)));
  return { score, detail: `logged on ${anyDay.size}/${windowLen} days`, daysLogged: anyDay.size };
}

// ---- flags: the physician's triage cues -------------------------------------

function buildFlags(cur, prev, lastLogDaysAgo) {
  const flags = [];
  const push = (level, label) => flags.push({ level, label });

  if (lastLogDaysAgo == null) push('watch', 'No data logged yet');
  else if (lastLogDaysAgo >= 5) push('watch', `No logs in ${lastLogDaysAgo} days`);
  else if (lastLogDaysAgo >= 3) push('info', `Last log ${lastLogDaysAgo} days ago`);

  // Symptom severity rising vs the prior window.
  if (cur.symMean != null && prev.symMean != null && cur.symMean - prev.symMean >= 3) {
    push('watch', 'Symptoms rising');
  }
  // A relapse-linked symptom at moderate+ severity in the recent window.
  if (cur.relapseSpike) push('watch', `Relapse watch: ${cur.relapseSpike}`);

  if (cur.moodAvg != null && cur.moodAvg <= 2.2) push('watch', 'Low mood');
  if (cur.sleepAvgHrs != null && cur.sleepAvgHrs < 6) push('info', 'Short sleep');
  if (cur.energyAvg != null && cur.energyAvg <= 3) push('info', 'Low energy');
  return flags;
}

// ---- one window → { score, components } -------------------------------------

const HEALTH_WEIGHTS = { symptoms: 35, sleep: 15, mood: 15, energy: 10, activity: 25 };
const LABELS = {
  symptoms: 'Symptoms', sleep: 'Sleep', mood: 'Mood', energy: 'Energy',
  activity: 'Activity', engagement: 'Engagement',
};

function scoreWindow(data, windowDates) {
  const set = new Set(windowDates);
  const len = windowDates.length;

  const sym = inSet(data.symptoms || [], set);
  const sleep = inSet(data.sleep || [], set);
  const mood = inSet(data.mood || [], set);
  const energy = inSet(data.energy || [], set);
  const exDates = new Set(inSet(data.exercise || [], set).map((r) => r.date));

  const comp = {
    symptoms: symptomComponent(sym),
    sleep: sleepComponent(sleep),
    mood: moodComponent(mood),
    energy: energyComponent(energy),
    activity: activityComponent(exDates.size, len),
  };

  const engagement = engagementComponent(
    [
      new Set(sym.map((r) => r.date)),
      new Set(sleep.map((r) => r.date)),
      new Set(mood.map((r) => r.date)),
      new Set(energy.map((r) => r.date)),
      exDates,
      new Set(inSet(data.nutrition || [], set).map((r) => r.date)),
    ],
    set, len,
  );

  // Health = weighted average over whatever components have data.
  let wSum = 0, sSum = 0;
  for (const k of Object.keys(HEALTH_WEIGHTS)) {
    if (comp[k]) { wSum += HEALTH_WEIGHTS[k]; sSum += comp[k].score * HEALTH_WEIGHTS[k]; }
  }
  const hasHealth = wSum > 0;
  const health = hasHealth ? sSum / wSum : null;

  // Final: engagement is always known; health carries the weight when present.
  const final = hasHealth ? Math.round(0.25 * engagement.score + 0.75 * health) : engagement.score;

  // Extras used for flags.
  const symTotals = sym.map((r) => SYMPTOM_KEYS.reduce((s, k) => s + (Number(r.vals?.[k]) || 0), 0));
  let relapseSpike = null;
  for (const r of sym) {
    for (const k of RELAPSE_KEYS) {
      if ((Number(r.vals?.[k]) || 0) >= 3) { relapseSpike = k; break; }
    }
    if (relapseSpike) break;
  }

  return {
    final,
    engagement,
    components: comp,
    hasHealth,
    stats: {
      symMean: symTotals.length ? avg(symTotals) : null,
      moodAvg: mood.length ? avg(mood.map((r) => Number(r.score) || 0)) : null,
      sleepAvgHrs: sleep.length ? avg(sleep.map((r) => Number(r.hrs) || 0)) : null,
      energyAvg: energy.length ? avg(energy.map((r) => Number(r.score) || 0)) : null,
      relapseSpike,
    },
  };
}

function bandFor(score) {
  if (score >= 80) return { key: 'thriving', label: 'On track', tone: 'good' };
  if (score >= 60) return { key: 'steady', label: 'Steady', tone: 'good' };
  if (score >= 40) return { key: 'attention', label: 'Needs attention', tone: 'warn' };
  return { key: 'risk', label: 'At risk', tone: 'bad' };
}

function lastLogDaysAgo(data, end) {
  let latest = null;
  for (const key of ['symptoms', 'sleep', 'mood', 'energy', 'exercise', 'nutrition']) {
    for (const r of data[key] || []) if (!latest || r.date > latest) latest = r.date;
  }
  if (!latest) return null;
  const d = new Date(latest + 'T00:00:00');
  return Math.round((new Date(dayKey(end) + 'T00:00:00') - d) / 86400000);
}

/**
 * Compute the progress score for a patient.
 *
 *   computeScore({ symptoms, sleep, mood, energy, exercise, nutrition }, { days, end })
 *
 * Each input is an array of rows already normalized to a `date` field
 * ("YYYY-MM-DD"); every field is optional. `days` is the window length
 * (default 14); `end` is the reference "today" (default now).
 *
 * Returns { score, band, trend, components, flags, daysLogged, lastLogDaysAgo }.
 */
export function computeScore(data = {}, { days = 14, end = new Date() } = {}) {
  const cur = scoreWindow(data, windowDays(end, days));
  const prevEnd = new Date(end);
  prevEnd.setDate(end.getDate() - days);
  const prev = scoreWindow(data, windowDays(prevEnd, days));

  const delta = cur.final - prev.final;
  const dir = delta >= 3 ? 'up' : delta <= -3 ? 'down' : 'flat';

  const ago = lastLogDaysAgo(data, end);
  const flags = buildFlags(cur.stats, prev.stats, ago);

  const components = [
    { key: 'engagement', label: LABELS.engagement, weight: 25, available: true, ...cur.engagement },
    ...Object.keys(HEALTH_WEIGHTS).map((k) => ({
      key: k,
      label: LABELS[k],
      weight: HEALTH_WEIGHTS[k],
      available: !!cur.components[k],
      score: cur.components[k]?.score ?? null,
      detail: cur.components[k]?.detail ?? 'no data yet',
    })),
  ];

  return {
    score: cur.final,
    band: bandFor(cur.final),
    trend: { dir, delta, prev: prev.final },
    hasHealth: cur.hasHealth,
    components,
    flags,
    daysLogged: cur.engagement.daysLogged,
    windowLen: days,
    lastLogDaysAgo: ago,
  };
}
