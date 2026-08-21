// scripts/seed-patients.mjs
// One-off: create a physician + a roster of NAMED test patients (the six demo
// characters — Maya, Devon, Aisha, Liam, Sofia, Noah — plus more), all
// auto-confirmed and linked, each with ~30 days of realistic tracking data
// across every table. The physician then sees them all in the panel.
//
//   node scripts/seed-patients.mjs           # all 20 named patients
//   node scripts/seed-patients.mjs 6         # just the six demo characters
//   node scripts/seed-patients.mjs --dry     # preview data, no DB writes
//
// Reads SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env. The service-role key
// bypasses RLS and creates confirmed users, so NO confirmation email is sent —
// the accounts work immediately. `profiles` is written explicitly, so this does
// not depend on the signup trigger being installed.
//
// Emails are name-based (maya.rivera@example.com …), password below. Re-runnable:
// existing test users are reused and their generated data is replaced.

import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { eduResourcesDefault } from '../src/patient/data/medical.js';

// The care-team resource library, mapped to the resources table's columns.
const RESOURCES = eduResourcesDefault.map((r) => ({
  title: r.title, type: r.type, tag: r.tag, author: r.author, url: r.url || '', lang: r.lang || null,
}));

const DRY = process.argv.includes('--dry');
const PASSWORD = 'Password123!';
const PHYSICIAN = { email: 'physician@example.com', name: 'Dr. Alex Morgan' };
const DAYS = 30;

// ---- env -------------------------------------------------------------------
function loadEnv() {
  const out = { ...process.env };
  try {
    for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in out && out[m[1]])) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch { /* rely on process.env */ }
  return out;
}
let db = null;
if (!DRY) {
  const env = loadEnv();
  const URL_ = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!URL_ || !KEY) { console.error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in .env'); process.exit(1); }
  db = createClient(URL_, KEY, { auth: { autoRefreshToken: false, persistSession: false } });
}

// ---- helpers ---------------------------------------------------------------
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const key = (daysAgo) => { const d = new Date(); d.setDate(d.getDate() - daysAgo); return d.toISOString().slice(0, 10); };
const ahead = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
const slug = (name) => name.toLowerCase().replace(/[''’]/g, '').replace(/[^a-z0-9]+/g, '.').replace(/\.+/g, '.').replace(/^\.|\.$/g, '');

const SYMS = ['fatigue', 'vision', 'numbness', 'weakness', 'balance', 'bladder', 'cog', 'pain'];
const SLEEP_Q = ['poor', 'fair', 'good', 'great'];
const EX = [['Walk', 'cardio'], ['Yoga', 'stretch'], ['Cycling', 'cardio'], ['Strength', 'strength'], ['Swim', 'cardio'], ['Balance', 'balance']];
const FOODS = [['Oatmeal', 150, 'whole_grain'], ['Leafy salad', 70, 'veg'], ['Grilled salmon', 280, 'lean_protein'], ['Banana', 105, 'fruit'], ['Almonds', 165, 'nuts_seeds'], ['Lentil soup', 180, 'legumes'], ['Greek yogurt', 100, 'dairy'], ['Fries', 340, 'fried'], ['Soda', 140, 'sugary'], ['White pasta', 320, 'refined_carb']];

// Behaviour archetypes → a spread of scores/flags across the panel.
const ARCH = {
  thriving:   { symBase: 1.4, symTrend: -1.0, sleep: 8.1, mood: 4.2, energy: 7,   active: 0.55, logProb: 0.95 },
  steady:     { symBase: 1.4, symTrend: -0.1, sleep: 7.6, mood: 3.9, energy: 6.3, active: 0.45, logProb: 0.9 },
  declining:  { symBase: 2.3, symTrend: 1.5,  sleep: 6.2, mood: 2.5, energy: 3.6, active: 0.2,  logProb: 0.85, spike: 'vision' },
  disengaged: { symBase: 1.8, symTrend: 0.2,  sleep: 7.0, mood: 3.1, energy: 5,   active: 0.35, logProb: 0.85, stopAgo: 6 },
  sleepless:  { symBase: 1.7, symTrend: 0.3,  sleep: 5.3, mood: 2.4, energy: 4,   active: 0.3,  logProb: 0.92 },
  newbie:     { symBase: 1.5, symTrend: -0.2, sleep: 7.4, mood: 3.6, energy: 6,   active: 0.4,  logProb: 0.7, days: 12 },
};

// The named roster. The first six are the demo characters (same names /
// conditions / therapies / trajectories, and their specific appointments +
// questions). The rest fill the panel out for volume testing.
const ROSTER = [
  { name: 'Maya Rivera', condition: 'MS', dmt: 'Ocrelizumab', arch: 'thriving',
    events: [{ date: ahead(1), time: '14:00', type: 'infusion', title: 'Ocrelizumab infusion', note: 'City Neurology — 6-month dose' }, { date: ahead(12), time: '09:30', type: 'appt', title: 'Neurology follow-up', note: 'Dr. Chen' }],
    questions: [{ text: 'The afternoon fatigue is much better — is it okay to add a second workout day?', tag: 'lifestyle' }] },
  { name: 'Devon Karim', condition: 'MOGAD', dmt: 'IVIG (monthly)', arch: 'declining',
    events: [{ date: ahead(2), time: '11:00', type: 'appt', title: 'Urgent neurology review', note: 'New visual symptoms' }, { date: ahead(9), time: '08:00', type: 'imaging', title: 'MRI brain + orbits', note: 'With and without contrast' }],
    questions: [{ text: 'My right eye went blurry on Tuesday and it hasn’t fully cleared.', tag: 'symptom' }, { text: 'Is the tiredness a side effect of the IVIG or the MOGAD itself?', tag: 'medication' }] },
  { name: 'Aisha Bello', condition: 'NMOSD', dmt: 'Eculizumab', arch: 'steady',
    events: [{ date: ahead(6), time: '15:30', type: 'lab', title: 'Bloodwork — CBC + LFTs', note: 'Fasting not required' }], questions: [] },
  { name: 'Liam O’Connor', condition: 'MS', dmt: 'Dimethyl fumarate', arch: 'disengaged',
    events: [{ date: ahead(20), time: '10:00', type: 'appt', title: 'Neurology follow-up', note: 'Dr. Osei' }], questions: [] },
  { name: 'Sofia Marchetti', condition: 'MS', dmt: 'Natalizumab', arch: 'sleepless',
    events: [{ date: ahead(3), time: '13:00', type: 'infusion', title: 'Natalizumab infusion', note: 'Monthly dose' }, { date: ahead(4), time: '16:00', type: 'appt', title: 'Counselling session', note: 'Adolescent psychology' }],
    questions: [{ text: 'I can’t fall asleep and I’m exhausted all day. Anything that helps?', tag: 'lifestyle' }] },
  { name: 'Noah Thompson', condition: 'MOGAD', dmt: 'Rituximab', arch: 'newbie',
    events: [{ date: ahead(8), time: '09:00', type: 'appt', title: 'New-patient intake', note: 'Transition clinic' }],
    questions: [{ text: 'How do I use the app to track a flare if one happens?', tag: 'other' }] },
  // additional named patients (generic appointments/questions)
  { name: 'Ava Nguyen', condition: 'MS', dmt: 'Fingolimod', arch: 'steady' },
  { name: 'Ethan Cohen', condition: 'MOGAD', dmt: 'Prednisone taper', arch: 'declining' },
  { name: 'Zara Haddad', condition: 'NMOSD', dmt: 'Satralizumab', arch: 'thriving' },
  { name: 'Kai Larsson', condition: 'MS', dmt: 'Natalizumab', arch: 'disengaged' },
  { name: 'Nadia Osei', condition: 'MS', dmt: 'Ocrelizumab', arch: 'sleepless' },
  { name: 'Marcus Silva', condition: 'MOGAD', dmt: 'Rituximab', arch: 'newbie' },
  { name: 'Priya Patel', condition: 'NMOSD', dmt: 'Eculizumab', arch: 'steady' },
  { name: 'Leo Kowalski', condition: 'MS', dmt: 'Dimethyl fumarate', arch: 'thriving' },
  { name: 'Amara Diallo', condition: 'MOGAD', dmt: 'IVIG (monthly)', arch: 'declining' },
  { name: 'Owen Reyes', condition: 'MS', dmt: 'Fingolimod', arch: 'steady' },
  { name: 'Yuki Tanaka', condition: 'NMOSD', dmt: 'Satralizumab', arch: 'sleepless' },
  { name: 'Ines Moreau', condition: 'MS', dmt: 'Ocrelizumab', arch: 'disengaged' },
  { name: 'Diego Costa', condition: 'MOGAD', dmt: 'Rituximab', arch: 'thriving' },
  { name: 'Hana Kim', condition: 'MS', dmt: 'Natalizumab', arch: 'newbie' },
];

const COUNT = (() => { const n = parseInt(process.argv.find((a) => /^\d+$/.test(a)), 10); return n ? Math.min(n, ROSTER.length) : ROSTER.length; })();

function generate(seed, archKey) {
  const arch = ARCH[archKey];
  const r = rng(seed);
  const j = (a) => (r() - 0.5) * 2 * a;
  const days = arch.days ?? DAYS;
  const out = { symptom_logs: [], sleep_logs: [], mood_logs: [], energy_logs: [], exercise_logs: [], nutrition_logs: [] };
  for (let i = days - 1; i >= 0; i--) {
    const t = 1 - i / (days - 1);
    if (arch.stopAgo != null && i < arch.stopAgo) continue;
    if (r() > arch.logProb) continue;
    const d = key(i);
    const burden = clamp(arch.symBase + arch.symTrend * t + j(0.5), 0, 4);
    const vals = {};
    for (const s of SYMS) { const w = s === 'fatigue' ? 1 : s === 'cog' ? 0.8 : s === 'pain' ? 0.6 : 0.4; vals[s] = Math.round(clamp(burden * w + j(0.5), 0, 4)); }
    if (arch.spike && i === 2) { vals[arch.spike] = 4; vals.fatigue = Math.max(vals.fatigue, 3); }
    out.symptom_logs.push({ log_date: d, vals });
    const hrs = Math.round(clamp(arch.sleep + j(1.1), 3.5, 10.5) * 10) / 10;
    out.sleep_logs.push({ log_date: d, hrs, quality: SLEEP_Q[clamp(Math.round((hrs - 4.5) / 1.6 + j(0.5)), 0, 3)], bedtime: '22:30', waketime: '07:00' });
    out.mood_logs.push({ log_date: d, score: Math.round(clamp(arch.mood - arch.symTrend * 0.4 * t + j(0.8), 1, 5)) });
    out.energy_logs.push({ log_date: d, score: Math.round(clamp(arch.energy - arch.symTrend * 0.6 * t + j(1.5), 0, 10)) });
    if (r() < arch.active) { const [nm, ty] = pick(r, EX); out.exercise_logs.push({ log_date: d, name: nm, type: ty, dur: 15 + Math.round(r() * 35), intensity: 3 + Math.round(r() * 5) }); }
    const meals = 1 + Math.round(r() * 2);
    for (let m = 0; m < meals; m++) { const [nm, cal, q] = pick(r, FOODS); out.nutrition_logs.push({ log_date: d, name: nm, cal, carb: Math.round(cal * 0.12), prot: Math.round(cal * 0.08), fat: Math.round(cal * 0.04), quality: q }); }
  }
  return out;
}

// readiness + roadmap for everyone; events/questions default when the roster
// entry doesn't specify its own.
function extras(seed) {
  const r = rng(seed + 999);
  const events = [
    { date: ahead(2 + Math.floor(r() * 8)), time: pick(r, ['09:00', '11:00', '14:00', '15:30']), type: pick(r, ['appt', 'infusion']), title: pick(r, ['Neurology follow-up', 'Infusion', 'Clinic review']), note: 'City Neurology' },
    { date: ahead(12 + Math.floor(r() * 14)), time: '08:30', type: pick(r, ['imaging', 'lab']), title: pick(r, ['MRI brain + orbits', 'Bloodwork — CBC + LFTs']), note: null },
  ];
  const total = 40 + Math.floor(r() * 70);
  const readiness = [{ log_date: key(3), total, scores: {}, domains: {}, self_ready: 3 + Math.floor(r() * 7) }];
  const progress = {}; for (const p of ['t1', 't2', 't3']) for (let k = 1; k <= 5; k++) if (r() < 0.5) progress[`${p}-${k}`] = true;
  return { events, readiness, progress };
}

// ---- supabase --------------------------------------------------------------
async function getOrCreateUser(email, meta) {
  const { data, error } = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: meta });
  if (data?.user) return data.user.id;
  if (error && !/already|exist|registered/i.test(error.message || '')) throw error;
  for (let page = 1; page <= 5; page++) {
    const { data: list } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    const u = list?.users?.find((x) => x.email?.toLowerCase() === email.toLowerCase());
    if (u) return u.id;
    if (!list?.users?.length || list.users.length < 1000) break;
  }
  throw new Error(`could not create or find ${email}`);
}
async function replaceRows(table, patientId, rows) {
  await db.from(table).delete().eq('patient_id', patientId);
  if (rows.length) { const { error } = await db.from(table).insert(rows.map((r) => ({ patient_id: patientId, ...r }))); if (error) throw new Error(`${table}: ${error.message}`); }
}

// ---- run -------------------------------------------------------------------
async function main() {
  if (DRY) {
    console.log(`DRY RUN — ${COUNT} named patients, no DB writes.\n`);
    ROSTER.slice(0, COUNT).forEach((p, i) => {
      const data = generate(i * 101 + 13, p.arch);
      const counts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));
      const x = extras(i);
      console.log(`${slug(p.name).padEnd(20)} ${p.condition.padEnd(6)} ${p.arch.padEnd(11)}`, counts, `events:${(p.events || x.events).length} q:${(p.questions || []).length} resources:${RESOURCES.length}`);
    });
    return;
  }

  console.log(`Seeding 1 physician + ${COUNT} named patients (${DAYS}d each)…\n`);
  const physId = await getOrCreateUser(PHYSICIAN.email, { role: 'physician', full_name: PHYSICIAN.name });
  await db.from('profiles').upsert({ id: physId, role: 'physician', full_name: PHYSICIAN.name, email: PHYSICIAN.email }, { onConflict: 'id' });
  console.log(`✓ physician  ${PHYSICIAN.email}  (${PASSWORD})\n`);

  for (let i = 0; i < COUNT; i++) {
    const p = ROSTER[i];
    const email = `${slug(p.name)}@example.com`;
    const id = await getOrCreateUser(email, { role: 'patient', full_name: p.name, physician_email: PHYSICIAN.email });
    await db.from('profiles').upsert({ id, role: 'patient', full_name: p.name, email, physician_id: physId }, { onConflict: 'id' });
    await db.from('patient_profile').upsert({ patient_id: id, name: p.name, condition: p.condition, dmt: p.dmt, weight_kg: 55 + Math.round(rng(i + 3)() * 25) }, { onConflict: 'patient_id' });

    const data = generate(i * 101 + 13, p.arch);
    for (const table of Object.keys(data)) await replaceRows(table, id, data[table]);
    const x = extras(i);
    await replaceRows('events', id, (p.events || x.events).map((e) => ({ ...e })));
    await replaceRows('doctor_questions', id, (p.questions || []).map((q) => ({ asked: false, created_at: new Date().toISOString(), ...q })));
    await replaceRows('readiness_logs', id, x.readiness);
    await replaceRows('resources', id, RESOURCES);
    await db.from('roadmap_progress').upsert({ patient_id: id, progress: x.progress, updated_at: new Date().toISOString() }, { onConflict: 'patient_id' });

    console.log(`✓ ${email.padEnd(28)} ${p.name.padEnd(20)} ${p.condition.padEnd(6)} ${p.arch}`);
  }

  console.log(`\nDone. Sign in as the physician to see the panel:`);
  console.log(`   ${PHYSICIAN.email}  /  ${PASSWORD}`);
  console.log(`Patients use their name, e.g. ${slug(ROSTER[0].name)}@example.com  (same password)`);
}

main().catch((e) => { console.error('\n✗ seed failed:', e.message || e); process.exit(1); });
