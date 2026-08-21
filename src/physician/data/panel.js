// src/physician/data/panel.js
// The physician demo's patient panel.
//
// Six synthetic teens with distinct trajectories, each with ~30 days of the same
// self-tracking a real patient produces. The point is that the roster is
// immediately, believably populated — scores, trends and flags all come from
// running the REAL score engine (src/lib/score.js) over this data, so nothing
// here is hand-set to a number; change the data and the score moves with it.
//
// Deterministic on purpose: a seeded RNG means the same patient scores the same
// on every render, so the roster doesn't reshuffle as you look at it.

// Small seeded PRNG (mulberry32) — reproducible "randomness".
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
function key(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dateIn(daysAhead) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const SYMS = ['fatigue', 'vision', 'numbness', 'weakness', 'balance', 'bladder', 'cog', 'pain'];
const SLEEP_Q = ['poor', 'fair', 'good', 'great'];

// Build one patient's 30-day dataset from a behaviour profile.
// p: {
//   seed, days, logProb, stopAgo?, symBase, symTrend, symSpike?,
//   sleepMean, moodMean, energyMean, activeProb
// }
function generate(p) {
  const r = rng(p.seed);
  const jitter = (amt) => (r() - 0.5) * 2 * amt;
  const data = { symptoms: [], sleep: [], mood: [], energy: [], exercise: [], nutrition: [] };
  const days = p.days ?? 30;

  for (let i = days - 1; i >= 0; i--) {
    // i = days ago. Progress 0 (oldest) → 1 (today) for trend ramps.
    const t = 1 - i / (days - 1);
    // A disengaged patient stops logging `stopAgo` days back.
    if (p.stopAgo != null && i < p.stopAgo) continue;
    if (r() > (p.logProb ?? 0.9)) continue; // some days simply not logged
    const d = key(i);

    // Symptoms: base + linear trend over the window + noise, per-symptom weights.
    const burden = clamp(p.symBase + p.symTrend * t + jitter(0.5), 0, 4);
    const vals = {};
    for (const s of SYMS) {
      // fatigue & cog carry most of the burden; others lighter.
      const w = s === 'fatigue' ? 1 : s === 'cog' ? 0.8 : s === 'pain' ? 0.6 : 0.4;
      let v = Math.round(clamp(burden * w + jitter(0.5), 0, 4));
      vals[s] = v;
    }
    // Optional relapse-style spike in the last week (vision/weakness).
    if (p.symSpike && i <= 5 && i === p.symSpike.dayAgo) {
      vals[p.symSpike.key] = 4;
      vals.fatigue = Math.max(vals.fatigue, 3);
    }
    data.symptoms.push({ date: d, vals });

    // Sleep
    const hrs = clamp(p.sleepMean + jitter(1.1), 3.5, 10.5);
    const qi = clamp(Math.round((hrs - 4.5) / 1.6 + jitter(0.6)), 0, 3);
    data.sleep.push({ date: d, hrs: Math.round(hrs * 10) / 10, quality: SLEEP_Q[qi] });

    // Mood 1–5, Energy 0–10 (mood dips can trend with symTrend)
    data.mood.push({ date: d, score: Math.round(clamp(p.moodMean - p.symTrend * 0.4 * t + jitter(0.8), 1, 5)) });
    data.energy.push({ date: d, score: Math.round(clamp(p.energyMean - p.symTrend * 0.6 * t + jitter(1.6), 0, 10)) });

    // Activity — some days a session
    if (r() < (p.activeProb ?? 0.4)) {
      data.exercise.push({ date: d, dur: 15 + Math.round(r() * 35), type: 'cardio' });
    }
    // Nutrition — logged most days they show up
    if (r() < 0.8) data.nutrition.push({ date: d, cal: 300 + Math.round(r() * 500) });
  }
  return data;
}

// ---- the six patients --------------------------------------------------------

const RAW = [
  {
    id: 'demo-maya', name: 'Maya Rivera', age: 16, condition: 'MS', dmt: 'Ocrelizumab',
    hue: 8,
    gen: { seed: 101, logProb: 0.95, symBase: 1.6, symTrend: -1.1, sleepMean: 8.1, moodMean: 4, energyMean: 7, activeProb: 0.55 },
    events: [
      { date: dateIn(1), time: '14:00', type: 'infusion', title: 'Ocrelizumab infusion', note: 'City Neurology — 6-month dose' },
      { date: dateIn(12), time: '09:30', type: 'appt', title: 'Neurology follow-up', note: 'Dr. Chen' },
    ],
    questions: [
      { text: 'The afternoon fatigue is much better — is it okay to add a second workout day?', tag: 'lifestyle' },
    ],
    summary:
      'Maya is doing well and trending up: symptom burden has roughly halved over the past two weeks, sleep is consistently in the healthy range, and mood is stable-to-good. Engagement is excellent. Infusion is due tomorrow — worth confirming she has a ride and post-infusion plan.',
  },
  {
    id: 'demo-devon', name: 'Devon Karim', age: 15, condition: 'MOGAD', dmt: 'IVIG (monthly)',
    hue: 0,
    gen: { seed: 202, logProb: 0.85, symBase: 2.4, symTrend: 1.6, sleepMean: 6.0, moodMean: 2.4, energyMean: 3.5, activeProb: 0.2, symSpike: { key: 'vision', dayAgo: 2 } },
    events: [
      { date: dateIn(2), time: '11:00', type: 'appt', title: 'Urgent neurology review', note: 'New visual symptoms' },
      { date: dateIn(9), time: '08:00', type: 'imaging', title: 'MRI brain + orbits', note: 'With and without contrast' },
    ],
    questions: [
      { text: 'My right eye went blurry on Tuesday and it hasn’t fully cleared.', tag: 'symptom' },
      { text: 'Is the tiredness a side effect of the IVIG or the MOGAD itself?', tag: 'medication' },
    ],
    summary:
      'Devon needs attention. Symptom burden is climbing over the window and includes a recent blurred-vision episode (severity 4) two days ago — a possible relapse signal for MOGAD. Sleep is short (~6h), mood and energy are low, and activity has dropped off. An urgent review is already on the calendar for two days out; consider whether it should be sooner.',
  },
  {
    id: 'demo-aisha', name: 'Aisha Bello', age: 17, condition: 'NMOSD', dmt: 'Eculizumab',
    hue: 5,
    gen: { seed: 303, logProb: 0.9, symBase: 1.4, symTrend: -0.2, sleepMean: 7.6, moodMean: 4, energyMean: 6.5, activeProb: 0.45 },
    events: [
      { date: dateIn(6), time: '15:30', type: 'lab', title: 'Bloodwork — CBC + LFTs', note: 'Fasting not required' },
    ],
    questions: [],
    summary:
      'Aisha is steady. Symptoms are low and flat, sleep and mood are solid, and she logs reliably. No red flags this window. Routine labs are due in six days.',
  },
  {
    id: 'demo-liam', name: 'Liam O’Connor', age: 14, condition: 'MS', dmt: 'Dimethyl fumarate',
    hue: 3,
    gen: { seed: 404, logProb: 0.85, symBase: 1.9, symTrend: 0.2, sleepMean: 7.0, moodMean: 3.2, energyMean: 5, activeProb: 0.35, stopAgo: 6 },
    events: [
      { date: dateIn(20), time: '10:00', type: 'appt', title: 'Neurology follow-up', note: 'Dr. Osei' },
    ],
    questions: [],
    summary:
      'Liam’s data goes quiet six days ago — nothing logged since. Up to that point his numbers were middling but stable. The gap itself is the story here: worth a nudge to re-engage, and the score reflects lower confidence until he’s logging again.',
  },
  {
    id: 'demo-sofia', name: 'Sofia Marchetti', age: 16, condition: 'MS', dmt: 'Natalizumab',
    hue: 6,
    gen: { seed: 505, logProb: 0.92, symBase: 1.8, symTrend: 0.4, sleepMean: 5.4, moodMean: 2.3, energyMean: 4, activeProb: 0.3 },
    events: [
      { date: dateIn(3), time: '13:00', type: 'infusion', title: 'Natalizumab infusion', note: 'Monthly dose' },
      { date: dateIn(4), time: '16:00', type: 'appt', title: 'Counselling session', note: 'Adolescent psychology' },
    ],
    questions: [
      { text: 'I can’t fall asleep and I’m exhausted all day. Anything that helps?', tag: 'lifestyle' },
    ],
    summary:
      'Sofia’s sleep is the concern — averaging ~5.4h with poor quality, and mood has drifted low alongside it. Symptoms are only mildly up, so this reads more as sleep and mood than a relapse. A counselling session and her monthly infusion are both coming up this week.',
  },
  {
    id: 'demo-noah', name: 'Noah Thompson', age: 15, condition: 'MOGAD', dmt: 'Rituximab',
    hue: 9,
    gen: { seed: 606, days: 12, logProb: 0.7, symBase: 1.5, symTrend: -0.3, sleepMean: 7.4, moodMean: 3.6, energyMean: 6, activeProb: 0.4 },
    events: [
      { date: dateIn(8), time: '09:00', type: 'appt', title: 'New-patient intake', note: 'Transition clinic' },
    ],
    questions: [
      { text: 'How do I use the app to track a flare if one happens?', tag: 'other' },
    ],
    summary:
      'Noah is newly onboarded — only about two weeks of data so far, and a bit sparse. Early numbers look reasonable and slightly improving, but there isn’t enough yet for a confident read. Encourage consistent daily logging ahead of the intake visit.',
  },
];

function initials(name) {
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase();
}

// Materialize: attach generated tracking data + a stable avatar look.
export const PANEL = RAW.map((r) => ({
  id: r.id,
  name: r.name,
  initials: initials(r.name),
  age: r.age,
  condition: r.condition,
  dmt: r.dmt,
  hue: r.hue,
  data: generate(r.gen),
  events: r.events.map((e, i) => ({ id: `${r.id}-ev-${i}`, ...e })),
  questions: r.questions.map((q, i) => ({
    id: `${r.id}-q-${i}`, asked: false, created_at: key(2 + i), ...q,
  })),
  summary: r.summary,
}));

export const findPatient = (id) => PANEL.find((p) => p.id === id);
