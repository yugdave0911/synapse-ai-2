// netlify/functions/physician.mjs
// The physician panel's server side.
//
// Two actions:
//   • panel   → the physician's linked patients, each with the recent tracking
//               data the score engine needs (the score itself is computed in the
//               browser from src/lib/score.js — one source of truth).
//   • summary → an AI, clinician-facing read of one patient's last two weeks.
//
// Security: the function runs with the service-role key (bypasses RLS), so it
// must enforce access itself. Every request checks (1) the caller is a
// physician and (2) the patient in question is actually linked to them. It never
// writes to patient data.

import { createClient } from '@supabase/supabase-js';
import Anthropic from '@anthropic-ai/sdk';
import { requireUser } from './_auth.mjs';
import { computeScore } from '../../src/lib/score.js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-4-8';

const SYSTEM_PROMPT = `You are a clinical summarization assistant for SYNAPSE, a self-tracking app used by adolescents with neuroimmune conditions (MS, MOGAD, NMOSD). Your reader is the patient's physician.

Write a concise, factual 2–3 sentence summary of the patient's last two weeks based only on the data provided. Lead with the overall picture, then name the specific drivers — cite actual numbers (symptom burden, sleep hours, mood, energy, logging consistency) and any flags. If a relapse-linked symptom has spiked, say so plainly and note it warrants review. Keep it neutral and clinical: no reassurance, no coaching, no second person.

Hard rules: You do NOT diagnose, stage, or recommend medication changes. You summarize what the tracking shows and, at most, note what may be worth reviewing. If the data is too sparse for a confident read, say so.`;

const sinceKey = (days) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
};

async function requirePhysician(req) {
  const auth = await requireUser(req);
  if (auth.error) return { error: auth.error, status: auth.status };
  if (auth.profile?.role !== 'physician') return { error: 'Physician access only', status: 403 };
  return auth;
}

// Pull one patient's recent tracking into the shape computeScore/summaries want.
async function loadPatientData(ids, days = 30) {
  const since = sinceKey(days);
  const [sym, sleep, mood, energy, ex, nut] = await Promise.all([
    supabase.from('symptom_logs').select('patient_id,log_date,vals').in('patient_id', ids).gte('log_date', since),
    supabase.from('sleep_logs').select('patient_id,log_date,hrs,quality').in('patient_id', ids).gte('log_date', since),
    supabase.from('mood_logs').select('patient_id,log_date,score').in('patient_id', ids).gte('log_date', since),
    supabase.from('energy_logs').select('patient_id,log_date,score').in('patient_id', ids).gte('log_date', since),
    supabase.from('exercise_logs').select('patient_id,log_date,dur,type').in('patient_id', ids).gte('log_date', since),
    supabase.from('nutrition_logs').select('patient_id,log_date').in('patient_id', ids).gte('log_date', since),
  ]);
  const byId = {};
  const ensure = (id) => (byId[id] ||= { symptoms: [], sleep: [], mood: [], energy: [], exercise: [], nutrition: [] });
  for (const r of sym.data || []) ensure(r.patient_id).symptoms.push({ date: r.log_date, vals: r.vals });
  for (const r of sleep.data || []) ensure(r.patient_id).sleep.push({ date: r.log_date, hrs: r.hrs, quality: r.quality });
  for (const r of mood.data || []) ensure(r.patient_id).mood.push({ date: r.log_date, score: r.score });
  for (const r of energy.data || []) ensure(r.patient_id).energy.push({ date: r.log_date, score: r.score });
  for (const r of ex.data || []) ensure(r.patient_id).exercise.push({ date: r.log_date, dur: r.dur, type: r.type });
  for (const r of nut.data || []) ensure(r.patient_id).nutrition.push({ date: r.log_date });
  return byId;
}

export default async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  try {
    const auth = await requirePhysician(req);
    if (auth.error) return Response.json({ error: auth.error }, { status: auth.status });
    const physId = auth.uid;

    const { action = 'panel', patientId } = await req.json();

    // The physician's linked patients (id + display fields).
    const { data: linked } = await supabase
      .from('profiles').select('id, full_name').eq('physician_id', physId).eq('role', 'patient');
    const ids = (linked || []).map((p) => p.id);

    // ---- PANEL ----
    if (action === 'panel') {
      if (!ids.length) return Response.json({ patients: [] });
      const [{ data: profiles }, { data: events }, { data: questions }, dataById] = await Promise.all([
        supabase.from('patient_profile').select('patient_id, name, condition, dmt').in('patient_id', ids),
        supabase.from('events').select('*').in('patient_id', ids),
        supabase.from('doctor_questions').select('*').in('patient_id', ids),
        loadPatientData(ids),
      ]);
      const profMap = Object.fromEntries((profiles || []).map((p) => [p.patient_id, p]));
      const nameMap = Object.fromEntries((linked || []).map((p) => [p.id, p.full_name]));

      const patients = ids.map((id) => ({
        id,
        name: profMap[id]?.name || nameMap[id] || 'Patient',
        initials: initialsOf(profMap[id]?.name || nameMap[id] || 'P'),
        condition: profMap[id]?.condition || null,
        dmt: profMap[id]?.dmt || null,
        hue: hashHue(id),
        data: dataById[id] || { symptoms: [], sleep: [], mood: [], energy: [], exercise: [], nutrition: [] },
        events: (events || []).filter((e) => e.patient_id === id),
        questions: (questions || []).filter((q) => q.patient_id === id),
      }));
      return Response.json({ patients });
    }

    // ---- SUMMARY ----
    if (action === 'summary') {
      if (!patientId || !ids.includes(patientId)) {
        return Response.json({ error: 'Patient not in your panel' }, { status: 403 });
      }
      const [{ data: prof }, dataById] = await Promise.all([
        supabase.from('patient_profile').select('name, condition, dmt').eq('patient_id', patientId).maybeSingle(),
        loadPatientData([patientId]),
      ]);
      const data = dataById[patientId] || {};
      const score = computeScore(data);
      const context = summaryContext(prof, score, data);

      const resp = await anthropic.messages.create({
        model: MODEL,
        max_tokens: 400,
        system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: context }],
      });
      const summary = resp.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      return Response.json({ summary, score: score.score });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err) {
    console.error('physician fn error:', err);
    return Response.json({ error: String(err.message || err) }, { status: 500 });
  }
};

function initialsOf(name) {
  const p = String(name).trim().split(/\s+/);
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase() || 'P';
}
function hashHue(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 10;
}

// Compact, factual digest for the model — the numbers are already decided.
function summaryContext(prof, score, data) {
  const c = Object.fromEntries(score.components.map((x) => [x.key, x]));
  const lines = [
    `Patient: ${prof?.name || 'unknown'}${prof?.condition ? `, ${prof.condition}` : ''}${prof?.dmt ? `, on ${prof.dmt}` : ''}.`,
    `Computed progress score: ${score.score}/100 (${score.band.label}), trend ${score.trend.delta >= 0 ? '+' : ''}${score.trend.delta} vs the prior two weeks.`,
    `Logging: ${score.daysLogged}/${score.windowLen} days in the window.`,
    `Component scores (0–100): symptoms ${c.symptoms?.score ?? 'n/a'} (${c.symptoms?.detail}), sleep ${c.sleep?.score ?? 'n/a'} (${c.sleep?.detail}), mood ${c.mood?.score ?? 'n/a'} (${c.mood?.detail}), energy ${c.energy?.score ?? 'n/a'} (${c.energy?.detail}), activity ${c.activity?.score ?? 'n/a'} (${c.activity?.detail}).`,
    score.flags.length ? `Flags: ${score.flags.map((f) => f.label).join('; ')}.` : 'No flags raised.',
  ];
  return `<patient_data>\n${lines.join('\n')}\n</patient_data>\n\nWrite the physician-facing summary.`;
}
