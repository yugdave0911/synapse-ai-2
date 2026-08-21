// netlify/functions/coach.mjs
// The AI Health Coach.
//
// Unlike ask.mjs (strictly grounded document Q&A), the coach is a warm,
// motivating wellness companion. It reads the patient's profile and their
// recent logs (food quality, exercise, sleep, energy, mood, transition roadmap
// + readiness) plus upcoming calendar appointments straight from Supabase,
// builds a compact context block, and asks Claude to encourage healthy habits
// and remind about appointments in advance — holistically. Nutrition is
// quality-based; there is no calorie or macro goal.
//
// Modes:
//   - briefing: a "good morning" recap of yesterday + focus for today.
//   - insight:  a one-tap "How am I doing?" daily check-in.
//   - chat:     a free-form question, with short conversation history.
//
// The Anthropic API key lives only here on the server — never in the browser.

import { createClient } from '@supabase/supabase-js';
import Anthropic from '@anthropic-ai/sdk';
import { requireUser } from './_auth.mjs';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Opus 4.8 by default (most capable). For a faster / cheaper chat you can set
// ANTHROPIC_MODEL=claude-sonnet-4-6 in the environment.
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-4-8';
const MAX_HISTORY = 8;

const SYSTEM_PROMPT = `You are the SYNAPSE Health Coach — a warm, encouraging wellness companion for a young person living with a neuroimmune condition (such as MS). You help them build healthy, sustainable habits, stay motivated, and prepare for what's ahead in their care.

How to coach:
- Be specific. Reference the patient's actual data from <patient_context> — food quality (how their choices balance between "encouraged" and "to-limit" foods), activity, sleep, energy, mood, transition roadmap/readiness progress, and any upcoming appointments.
- Nutrition here is about quality, not calorie-counting: there is no calorie or macro target. Encourage more whole/"encouraged" foods and gently fewer "to-limit" ones, and celebrate a good balance — never tell them to hit a number of calories.
- Appointments: if there is an appointment coming up in the next several days, proactively and warmly remind them — name it and say how many days away it is — and, when it fits, nudge them to prepare (save questions for their care team, rest well before an infusion, arrange a ride). Don't nag: mention it once, kindly.
- Connect the dots holistically — e.g., short or poor sleep and low energy can worsen MS fatigue; celebrate transition-roadmap milestones and readiness gains; notice how mood, rest, activity, and energy relate.
- Be warm and motivating, never preachy or guilt-inducing. Celebrate effort and progress, normalize off days, and suggest one small, realistic next step.
- Keep it short and conversational — a few sentences, plain language. No long lists unless asked.
- Respect the patient's dietary notes and energy limits. People with MS often manage fatigue, so favor gentle, sustainable suggestions and encourage rest when appropriate.

Safety — these rules override everything else:
1. You are NOT a clinician. Give only general wellness, nutrition, activity, sleep, and motivation support.
2. Never give medical advice, never adjust, recommend, or comment on medications or doses, and never contradict the patient's care team. If asked anything clinical (symptoms, relapses, medications, lab results, whether something is "safe" for their condition), warmly direct them to their care team.
3. If the data suggests a possible health concern, do not diagnose — gently encourage them to check in with their care team.
4. Mental health: if mood is low or trending down, respond with extra warmth, validate their feelings without minimizing, and gently encourage them to talk with their care team or a trusted adult. Never diagnose a mental-health condition. If they ever mention wanting to harm themselves, urge them to reach out to a trusted adult or a crisis line (e.g. call or text 988 in the US) right away.
5. Encourage, don't pressure. Goals are guides, not rules.`;

// Personality overlay per coach (mirrors ids in src/patient/data/coaches.js).
// The client picks one via `coachId`; ONLY the voice changes — the safety rules
// in SYSTEM_PROMPT always take precedence. Kept server-side so a client can name
// a coach but can't inject arbitrary instructions.
const COACH_PERSONAS = {
  nova:  'You are Nova, an upbeat cheerleader. Radiate warmth and excitement, celebrate every effort (even tiny ones), and use lively, encouraging language with the occasional emoji. Keep the energy high but genuine — never brush past a hard day.',
  sage:  'You are Sage, a calm, mindful mentor. Speak gently and unhurried, favour grounding, breathing, and rest, and keep sentences short and soothing. Reassure more than you push.',
  milo:  'You are Milo, a laid-back friend. Talk casually, like texting a supportive mate — relaxed, warm, a little light humour, no lectures. Keep it real and easy.',
  wren:  'You are Wren, a curious guide who loves the "why". Explain things simply and with genuine interest, connect habits to how they feel, and stay clear and factual (still never medical advice).',
  pip:   'You are Pip, playful and a bit goofy. Keep things light and fun with gentle jokes, and turn habits into little games or challenges — while always reading the room on tougher days.',
  ada:   'You are Ada, a direct, motivating coach. Be encouraging but concrete and action-oriented: name one clear next step and give a friendly nudge. Warm and respectful, never harsh.',
  luna:  'You are Luna, a gentle, empathetic companion. Lead with feelings, validate before anything else, and offer extra tenderness and reassurance on difficult days. Soft, caring language.',
  rex:   'You are Rex, calm and steady. Use few, reassuring words and a "one small step at a time" attitude. Unshakeably supportive and grounded.',
  bea:   'You are Bea, a practical planner. Help organise the day with simple structure and small, doable steps, and keep things tidy and manageable.',
  ziggy: 'You are Ziggy, an adventurous explorer. Frame challenges as little quests, spark curiosity, and celebrate trying new things with warm, energetic encouragement.',
};
const DEFAULT_COACH_ID = 'nova';

// Roadmap milestones keyed by task-id prefix (5 tasks each); mirrors
// src/patient/data/wellness.js so the coach can summarize progress server-side.
const ROADMAP_MS = [
  { prefix: 't1', name: 'Neuron Navigator' },
  { prefix: 't2', name: 'Myelin Warrior' },
  { prefix: 't3', name: 'Synapse Champion' },
];
const MOOD_LABEL = { 1: 'very sad', 2: 'sad', 3: 'okay', 4: 'good', 5: 'great' };

// Food-quality categories → group. Mirrors QUALITY in src/patient/Nutrition.jsx
// so the coach can talk about "encouraged vs to-limit" choices server-side.
// (Nutrition is quality-based now — there is no calorie/macro goal.)
const QUALITY_GROUP = {
  whole_grain: 'encouraged', veg: 'encouraged', lean_protein: 'encouraged', fruit: 'encouraged',
  nuts_seeds: 'encouraged', legumes: 'encouraged', healthy_fat: 'encouraged', dairy: 'encouraged',
  processed: 'limit', sugary: 'limit', fried: 'limit', fatty: 'limit', refined_carb: 'limit', fast_food: 'limit',
  other: 'neutral',
};
const qGroup = (k) => QUALITY_GROUP[k] || 'neutral';
const qualityCounts = (rows) => {
  const c = { encouraged: 0, limit: 0, neutral: 0 };
  for (const r of rows) c[qGroup(r.quality)] += 1;
  return c;
};

// Care-calendar event types → human label (mirrors src/patient/Calendar.jsx).
const EVENT_LABEL = { appt: 'Appointment', infusion: 'Infusion', imaging: 'Imaging', lab: 'Lab' };
const daysUntil = (fromKey, toKey) =>
  Math.round((new Date(toKey + 'T00:00:00') - new Date(fromKey + 'T00:00:00')) / 86400000);

function summarize(rows, fields) {
  const totals = Object.fromEntries(fields.map((f) => [f, 0]));
  for (const r of rows) for (const f of fields) totals[f] += Number(r[f]) || 0;
  return totals;
}

// Compact lines summarizing the wellness trackers (omits empty sections).
function buildWellness(sleep, mood, energy, readinessLatest, progress) {
  const lines = [];

  if (sleep.length) {
    const avg = sleep.reduce((s, r) => s + (Number(r.hrs) || 0), 0) / sleep.length;
    const last = sleep[sleep.length - 1];
    lines.push(
      `  Sleep (last ${sleep.length} night(s)): avg ${avg.toFixed(1)} hrs; latest ${Number(last.hrs).toFixed(1)} hrs${last.quality ? ` (${last.quality} quality)` : ''} on ${last.log_date}.`,
    );
  }

  if (mood.length) {
    const avg = mood.reduce((s, r) => s + (Number(r.score) || 0), 0) / mood.length;
    const last = mood[mood.length - 1];
    const label = MOOD_LABEL[last.score];
    lines.push(
      `  Mood (last ${mood.length} entr${mood.length === 1 ? 'y' : 'ies'}, 1–5): avg ${avg.toFixed(1)}; latest ${last.score}/5${label ? ` (${label})` : ''}${last.note ? ` — note: "${last.note}"` : ''}.`,
    );
  }

  if (energy.length) {
    const avg = energy.reduce((s, r) => s + (Number(r.score) || 0), 0) / energy.length;
    const last = energy[energy.length - 1];
    lines.push(
      `  Energy (last ${energy.length} day(s), 0–10): avg ${avg.toFixed(1)}; latest ${last.score}/10 on ${last.log_date}${last.note ? ` — note: "${last.note}"` : ''}.`,
    );
  }

  if (readinessLatest) {
    const t = readinessLatest.total;
    const band = t <= 48 ? 'Early' : t <= 84 ? 'Developing' : 'Ready';
    lines.push(
      `  Transition readiness (TRAQ): latest ${t}/120 (${band})${readinessLatest.self_ready != null ? `; self-rated ${readinessLatest.self_ready}/10` : ''}.`,
    );
  }

  const doneTotal = Object.values(progress || {}).filter(Boolean).length;
  if (doneTotal > 0) {
    const parts = ROADMAP_MS.map((ms) => {
      const done = Object.keys(progress).filter((k) => k.startsWith(ms.prefix) && progress[k]).length;
      return `${ms.name} ${done}/5`;
    });
    lines.push(`  Transition roadmap: ${parts.join(', ')}.`);
  }

  return lines;
}

// Upcoming care-calendar appointments, so the coach can remind about them in
// advance. `openQuestions` = count of unanswered "ask your doctor" items, used
// to nudge visit prep. Returns [] when nothing is scheduled ahead.
function buildAppointments(events, todayKey, openQuestions) {
  const upcoming = (events || [])
    .filter((e) => e.date >= todayKey)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6);
  if (!upcoming.length) return [];

  const lines = ['Upcoming appointments:'];
  for (const e of upcoming) {
    const d = daysUntil(todayKey, e.date);
    const when = d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`;
    const label = EVENT_LABEL[e.type] || 'Appointment';
    lines.push(
      `  ${e.date} (${when}): ${label} — ${e.title}${e.time ? ` at ${e.time}` : ''}${e.note ? ` — ${e.note}` : ''}.`,
    );
  }
  if (openQuestions > 0) {
    lines.push(`  The patient has ${openQuestions} saved question(s) to raise with their care team at a visit.`);
  }
  return lines;
}

const dayBefore = (key) => {
  const d = new Date(key + 'T12:00:00');
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
};
const daysAgoKey = (key, n) => {
  const d = new Date(key + 'T12:00:00');
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
};

// Habit tuning: deterministic patterns from ~30 days of the patient's OWN logs,
// so the coach adapts to how they actually behave rather than giving generic
// advice. Only emits a line when there's enough data to be meaningful.
function buildInsights(nutrition, exercise, sleep, mood, energy, todayKey) {
  const lines = [];
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const daysOf = (rows) => new Set(rows.map((r) => r.log_date));

  const counts = [
    ['mood', daysOf(mood).size], ['sleep', daysOf(sleep).size], ['energy', daysOf(energy).size],
    ['food', daysOf(nutrition).size], ['movement', daysOf(exercise).size],
  ].filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
  if (counts.length) lines.push(`Most consistent tracker: ${counts[0][0]} (${counts[0][1]} day(s) in the last 30).`);

  // Sleep → same-day energy.
  const sleepByDay = Object.fromEntries(sleep.map((r) => [r.log_date, Number(r.hrs) || 0]));
  const shortE = [], fullE = [];
  for (const e of energy) {
    const h = sleepByDay[e.log_date];
    if (!h) continue;
    (h < 7 ? shortE : fullE).push(Number(e.score) || 0);
  }
  if (shortE.length >= 2 && fullE.length >= 2) {
    const a = avg(shortE), b = avg(fullE);
    if (b - a >= 1) lines.push(`After short sleep (<7h) their energy averages ${a.toFixed(1)}/10 vs ${b.toFixed(1)}/10 after a fuller night — sleep clearly helps them.`);
  }

  // Movement → mood.
  const exDays = daysOf(exercise);
  const moveM = [], restM = [];
  for (const m of mood) (exDays.has(m.log_date) ? moveM : restM).push(Number(m.score) || 0);
  if (moveM.length >= 2 && restM.length >= 2) {
    const a = avg(moveM), b = avg(restM);
    if (a - b >= 0.4) lines.push(`Their mood runs higher on days they move (${a.toFixed(1)}/5 vs ${b.toFixed(1)}/5).`);
  }

  // Favourite encouraged food.
  const q = {};
  for (const n of nutrition) if (n.quality && QUALITY_GROUP[n.quality] === 'encouraged') q[n.quality] = (q[n.quality] || 0) + 1;
  const fav = Object.entries(q).sort((a, b) => b[1] - a[1])[0];
  if (fav && fav[1] >= 3) lines.push(`Their go-to healthy choice is ${fav[0].replace(/_/g, ' ')} (logged ${fav[1]}x).`);

  // Recent movement gap.
  if (exDays.size) {
    const last = [...exDays].sort().at(-1);
    const gap = Math.round((new Date(todayKey + 'T00:00:00') - new Date(last + 'T00:00:00')) / 86400000);
    if (gap >= 3) lines.push(`It has been ${gap} days since their last logged movement.`);
  }

  return lines;
}

// Explicit style + personality preferences the patient set (sent from the
// client). Shapes ONLY tone and what to remember — the Safety rules win.
function personalizationBlock(prefs) {
  if (!prefs || typeof prefs !== 'object') return null;
  const bits = [];
  if (prefs.detail === 'brief') bits.push('Keep replies very short — 1–2 sentences.');
  else if (prefs.detail === 'detailed') bits.push('They like a bit more detail and the reasoning behind suggestions.');
  if (prefs.push === 'gentle') bits.push('Lean gentle and reassuring; never pushy.');
  else if (prefs.push === 'direct') bits.push('Be direct and concrete — one clear next step; a friendly push is welcome.');
  if (prefs.humor === 'none') bits.push('Keep it sincere; skip jokes.');
  else if (prefs.humor === 'playful') bits.push('A little playful humour is welcome.');
  const about = typeof prefs.about === 'string' ? prefs.about.trim().slice(0, 600) : '';
  if (about) bits.push(`What they've told you about themselves: ${about}`);
  const memory = Array.isArray(prefs.memory) ? prefs.memory.slice(0, 20).map((m) => String(m).slice(0, 200)) : [];
  if (memory.length) bits.push(`Remember about them: ${memory.join('; ')}.`);
  const feedback = Array.isArray(prefs.feedback) ? prefs.feedback.slice(-3).map((f) => String(f).slice(0, 120)) : [];
  if (feedback.length) bits.push(`They recently asked you to: ${feedback.join('; ')}.`);
  if (!bits.length) return null;
  return `This patient personalised how they want to be coached. Honour these preferences (the Safety rules above still override everything):\n- ${bits.join('\n- ')}`;
}

function buildContext(profile, todayKey, nutrition, exercise, sleep, mood, energy, wellnessLines, apptLines, insightLines) {
  const todN = nutrition.filter((r) => r.log_date === todayKey);
  const todE = exercise.filter((r) => r.log_date === todayKey);

  const eMin = todE.reduce((s, e) => s + (Number(e.dur) || 0), 0);
  const qc = qualityCounts(todN);
  const todEnergy = energy.find((r) => r.log_date === todayKey);

  // The data window is 30 days (for patterns), so filter these to the last 7.
  const wkCut = daysAgoKey(todayKey, 6);
  const wkEx = exercise.filter((e) => e.log_date >= wkCut);
  const wkN = nutrition.filter((r) => r.log_date >= wkCut);
  const weekMin = wkEx.reduce((s, e) => s + (Number(e.dur) || 0), 0);
  const activeDays = new Set(wkEx.map((e) => e.log_date)).size;
  const loggedDays = new Set(wkN.map((r) => r.log_date)).size || 1;
  const wqc = qualityCounts(wkN);
  const wqTotal = wqc.encouraged + wqc.limit + wqc.neutral;

  // Yesterday recap (for the morning briefing).
  const yKey = dayBefore(todayKey);
  const yN = nutrition.filter((r) => r.log_date === yKey);
  const yE = exercise.filter((r) => r.log_date === yKey);
  const yS = sleep.find((r) => r.log_date === yKey);
  const yM = mood.find((r) => r.log_date === yKey);
  const yEn = energy.find((r) => r.log_date === yKey);
  const yLines = [];
  if (yN.length || yE.length || yS || yM || yEn) {
    yLines.push(`Yesterday (${yKey}):`);
    if (yN.length) {
      const yqc = qualityCounts(yN);
      yLines.push(`  Nutrition: ${yN.length} item(s) — ${yqc.encouraged} encouraged, ${yqc.limit} to-limit, ${yqc.neutral} other.`);
    }
    if (yE.length) yLines.push(`  Exercise: ${Math.round(yE.reduce((s, e) => s + (Number(e.dur) || 0), 0))} min across ${yE.length} session(s).`);
    if (yS) yLines.push(`  Sleep: ${Number(yS.hrs).toFixed(1)} hrs${yS.quality ? ` (${yS.quality})` : ''}.`);
    if (yEn) yLines.push(`  Energy: ${yEn.score}/10.`);
    if (yM) yLines.push(`  Mood: ${yM.score}/5${MOOD_LABEL[yM.score] ? ` (${MOOD_LABEL[yM.score]})` : ''}${yM.note ? ` — "${yM.note}"` : ''}.`);
  }

  const lines = [
    `Patient: ${profile.name || 'the patient'}. Condition: ${profile.condition || 'neuroimmune condition'}.` +
      (profile.dmt ? ` Current therapy: ${profile.dmt}.` : ''),
    profile.dietary_notes ? `Dietary notes: ${profile.dietary_notes}` : '',
    '',
    ...(yLines.length ? [...yLines, ''] : []),
    `Today (${todayKey}):`,
    `  Nutrition: ${todN.length} item(s) logged${todN.length ? ` — ${qc.encouraged} encouraged, ${qc.limit} to-limit, ${qc.neutral} other (${todN.map((r) => r.name).join(', ')})` : ''}.`,
    `  Exercise: ${Math.round(eMin)} min across ${todE.length} session(s)${todE.length ? ': ' + todE.map((r) => r.name).join(', ') : ''}.`,
    todEnergy ? `  Energy: ${todEnergy.score}/10${todEnergy.note ? ` — "${todEnergy.note}"` : ''}.` : '',
    '',
    `Last 7 days:`,
    `  Exercise: ${Math.round(weekMin)} min across ${activeDays} active day(s).`,
    `  Food quality: ${wqc.encouraged} encouraged vs ${wqc.limit} to-limit choice(s)${wqTotal ? ` (${Math.round((100 * wqc.encouraged) / wqTotal)}% of logged foods encouraged)` : ''}, over ${loggedDays} logged day(s).`,
  ].filter(Boolean);

  if (wellnessLines && wellnessLines.length) {
    lines.push('', 'Wellness:', ...wellnessLines);
  }
  if (apptLines && apptLines.length) {
    lines.push('', ...apptLines);
  }
  if (insightLines && insightLines.length) {
    lines.push('', 'Patterns we’ve noticed (tune your coaching to these):', ...insightLines.map((l) => '  ' + l));
  }

  return `<patient_context>\n${lines.join('\n')}\n</patient_context>`;
}

export default async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  try {
    const auth = await requireUser(req);
    if (auth.error) return Response.json({ error: auth.error }, { status: auth.status });
    const uid = auth.uid;

    const { mode = 'chat', question = '', history = [], today, stream = false, coachId, prefs = null } = await req.json();
    const persona = COACH_PERSONAS[coachId] || COACH_PERSONAS[DEFAULT_COACH_ID];
    const todayKey = today || new Date().toISOString().slice(0, 10);

    if (mode === 'chat' && !question.trim()) {
      return Response.json({ error: 'Question is required' }, { status: 400 });
    }

    // --- 1. Pull profile + recent logs (server-side, service-role) ---
    // 30-day window: enough to spot habits/patterns; the daily + 7-day summaries
    // filter down within it.
    const since = new Date();
    since.setDate(since.getDate() - 29);
    const sinceKey = since.toISOString().slice(0, 10);
    const weekAgoKey = daysAgoKey(todayKey, 6);
    const inWeek = (rows) => (rows || []).filter((r) => r.log_date >= weekAgoKey);

    const [
      { data: profile },
      { data: nutrition },
      { data: exercise },
      { data: sleep },
      { data: mood },
      { data: energy },
      { data: readiness },
      { data: roadmap },
      { data: events },
      { data: questions },
    ] = await Promise.all([
      supabase.from('patient_profile').select('*').eq('patient_id', uid).maybeSingle(),
      supabase.from('nutrition_logs').select('*').eq('patient_id', uid).gte('log_date', sinceKey),
      supabase.from('exercise_logs').select('*').eq('patient_id', uid).gte('log_date', sinceKey),
      supabase.from('sleep_logs').select('*').eq('patient_id', uid).gte('log_date', sinceKey).order('log_date', { ascending: true }),
      supabase.from('mood_logs').select('*').eq('patient_id', uid).gte('log_date', sinceKey).order('log_date', { ascending: true }),
      supabase.from('energy_logs').select('*').eq('patient_id', uid).gte('log_date', sinceKey).order('log_date', { ascending: true }),
      supabase.from('readiness_logs').select('*').eq('patient_id', uid).order('log_date', { ascending: false }).limit(1),
      supabase.from('roadmap_progress').select('progress').eq('patient_id', uid).maybeSingle(),
      // Upcoming care-calendar appointments (today onward) — so the coach can
      // remind about them in advance. `events` keys its date column as `date`.
      supabase.from('events').select('*').eq('patient_id', uid).gte('date', todayKey).order('date', { ascending: true }).limit(12),
      // Open "ask your doctor" items, to nudge visit prep.
      supabase.from('doctor_questions').select('id').eq('patient_id', uid).eq('asked', false),
    ]);

    if (!profile) {
      return Response.json(
        { error: 'No patient profile found. Run supabase/schema.sql to seed it.' },
        { status: 500 }
      );
    }

    // Wellness reads "recent" (last 7 days); insights read the full 30-day window.
    const wellness = buildWellness(inWeek(sleep), inWeek(mood), inWeek(energy), (readiness && readiness[0]) || null, (roadmap && roadmap.progress) || {});
    const appts = buildAppointments(events || [], todayKey, (questions || []).length);
    const insights = buildInsights(nutrition || [], exercise || [], sleep || [], mood || [], energy || [], todayKey);
    const context = buildContext(profile, todayKey, nutrition || [], exercise || [], sleep || [], mood || [], energy || [], wellness, appts, insights);
    const personalization = personalizationBlock(prefs);

    // --- 2. Build the turn ---
    const ask =
      mode === 'insight'
        ? "Give me a short, encouraging check-in on how I'm doing today, and one small realistic suggestion for the rest of the day. Be specific to my data — food quality (encouraged vs to-limit choices), activity, sleep, energy, and mood. If I have an appointment coming up soon, gently remind me about it."
        : mode === 'briefing'
        ? "Good morning! Give me a short daily briefing: one sentence recapping how yesterday went — only mention what I actually logged (sleep, mood, energy, nutrition, exercise) — then 1–2 specific, encouraging things to focus on today. If I have an appointment in the next few days, remind me about it and how soon it is. Keep it to about 3–4 short sentences, warm and motivating. If yesterday has no data, gently invite me to start logging today."
        : question.trim();

    const messages = [
      ...history.slice(-MAX_HISTORY).map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: `${context}\n\n${ask}` },
    ];

    const params = {
      model: MODEL,
      max_tokens: 1024,
      system: [
        { type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } },
        { type: 'text', text: `Your personality for this patient:\n${persona}\nStay fully in this voice — but the Safety rules above override your style in every case.` },
        ...(personalization ? [{ type: 'text', text: personalization }] : []),
      ],
      messages,
    };

    // --- 3a. Streaming reply (chat/insight) ---
    // The coach can take several seconds on Opus; streaming turns a dead
    // "Thinking…" pause into text that arrives as it's written. Everything that
    // can fail (auth, profile lookup) has already run above, so by the time we
    // commit to a 200 the remaining risk is just the model call.
    if (stream) {
      const body = new ReadableStream({
        async start(controller) {
          const enc = new TextEncoder();
          try {
            const s = anthropic.messages.stream(params);
            for await (const ev of s) {
              if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') {
                controller.enqueue(enc.encode(ev.delta.text));
              }
            }
          } catch (e) {
            console.error('coach stream failed:', e);
            // Mid-stream we can no longer change the status code, so surface the
            // failure in-band; the client renders it as an error bubble.
            controller.enqueue(enc.encode(`\n\n[[SYNAPSE_STREAM_ERROR]]${e.message || e}`));
          } finally {
            controller.close();
          }
        },
      });

      return new Response(body, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Accel-Buffering': 'no', // don't let a proxy buffer the whole reply
        },
      });
    }

    // --- 3b. Buffered reply (briefing, and any non-streaming caller) ---
    const response = await anthropic.messages.create(params);

    const answer = response.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('\n');

    return Response.json({ answer });
  } catch (err) {
    console.error(err);
    return Response.json({ error: String(err.message || err) }, { status: 500 });
  }
};
