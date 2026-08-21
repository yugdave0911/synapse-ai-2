// src/patient/Home.jsx — the hub, "app-first" (light, purple, tiles), matching
// the latest mockup. Order top→bottom: coach pings, greeting + readiness ring,
// your next step, transition journey (scroll), Today's Tracking (all six
// trackers), Quick Access, and "Ask SYNAPSE AI" at the very bottom.
import { useEffect, useState } from 'react';
import { usePatientProfile } from '../lib/patient';
import { todayKey, useKeyValueRow, useDatedRows, useDailyLog, useRows } from '../lib/store';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getUid } from '../lib/auth';
import { useCoach } from '../lib/coach';
import { MILESTONES, moodEmoji } from './data/wellness';
import { eventsDefault } from './data/medical';
import Confetti from '../components/Confetti';
import CoachAvatar from '../components/CoachAvatar';
import CoachReminders from './CoachReminders';

const DAILIES = [
  { key: 'mood', tab: 'mood', label: 'Mood' },
  { key: 'sleep', tab: 'sleep', label: 'Sleep' },
  { key: 'energy', tab: 'energy', label: 'Energy' },
  { key: 'symptoms', tab: 'symptoms', label: 'Symptoms' },
  { key: 'nutrition', tab: 'nutrition', label: 'Food' },
  { key: 'exercise', tab: 'exercise', label: 'Movement' },
];
const CATS = ['purple', 'green', 'blue', 'orange', 'pink', 'amber'];
const MOODW = { 1: 'Low', 2: 'Low', 3: 'Okay', 4: 'Good', 5: 'Great' };

const QUICK = [
  { emoji: '🚨', label: 'Emergency', tab: 'emergency', qa: 'emergency' },
  { emoji: '📝', label: 'Doctor journal', tab: 'askdoctor', qa: 'journal' },
  { emoji: '📅', label: 'Appointments', tab: 'calendar', qa: 'calendar' },
];

// ---- streak ----
const STREAK_KEY = 'synapse:streak';
async function readStreak() {
  if (isSupabaseConfigured) {
    const { data } = await supabase.from('streak_state').select('progress').eq('patient_id', getUid()).maybeSingle();
    return data?.progress || null;
  }
  try { return JSON.parse(localStorage.getItem(STREAK_KEY) || 'null'); } catch { return null; }
}
function writeStreak(next) {
  if (isSupabaseConfigured) {
    supabase.from('streak_state')
      .upsert({ patient_id: getUid(), progress: next, updated_at: new Date().toISOString() }, { onConflict: 'patient_id' })
      .then(({ error }) => { if (error) console.warn('Streak save failed:', error.message); });
  } else {
    try { localStorage.setItem(STREAK_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }
}
function useStreak() {
  const [streak, setStreak] = useState(1);
  useEffect(() => {
    let active = true;
    const today = todayKey();
    const yesterday = todayKey(new Date(Date.now() - 86400000));
    (async () => {
      const data = await readStreak();
      if (!active) return;
      let count; let changed = true;
      if (!data || !data.date) count = 1;
      else if (data.date === today) { count = data.count; changed = false; }
      else if (data.date === yesterday) count = data.count + 1;
      else count = 1;
      setStreak(count);
      if (changed) writeStreak({ date: today, count });
    })();
    return () => { active = false; };
  }, []);
  return streak;
}

function fmtSleep(hrs) {
  const h = Math.floor(hrs);
  const m = Math.round((hrs - h) * 60);
  return `${h}h${m ? ` ${m}m` : ''}`;
}

// ---- readiness ring ----
function Gauge({ pct = 0, size = 132 }) {
  const stroke = 13;
  const R = (size - stroke) / 2;
  const C = 2 * Math.PI * R;
  const p = Math.max(0, Math.min(100, pct)) / 100;
  const ang = (-90 + p * 360) * (Math.PI / 180);
  const kx = size / 2 + R * Math.cos(ang);
  const ky = size / 2 + R * Math.sin(ang);
  return (
    <svg className="nh-gauge-svg" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <defs>
        <linearGradient id="nh-gauge-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6C5CE7" />
          <stop offset="1" stopColor="#4F8EF7" />
        </linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke="#EAE7F7" strokeWidth={stroke} />
      <circle
        cx={size / 2} cy={size / 2} r={R} fill="none" stroke="url(#nh-gauge-grad)" strokeWidth={stroke}
        strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - p)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      {p > 0.01 && p < 0.999 && <circle cx={kx} cy={ky} r={stroke / 2 - 0.5} fill="#fff" stroke="#4F8EF7" strokeWidth="2.5" />}
    </svg>
  );
}

export default function Home({ go }) {
  const { profile } = usePatientProfile();
  const { coach } = useCoach();
  const [progress, , progressLoading] = useKeyValueRow('roadmapProgress', 'roadmap_progress');
  const { rows: moodRows, loading: moodL } = useDatedRows('moodLog', 'mood_logs');
  const { rows: sleepRows, loading: sleepL } = useDatedRows('sleepLog', 'sleep_logs');
  const { rows: symRows, loading: symL } = useDatedRows('symEntries', 'symptom_logs');
  const { rows: energyRows, loading: energyL } = useDatedRows('energyLog', 'energy_logs');
  const { today: foodToday, loading: foodL } = useDailyLog('foodLog', 'nutrition_logs');
  const { today: exToday, loading: exL } = useDailyLog('exerciseLog', 'exercise_logs');
  const { rows: events } = useRows('events', 'events', eventsDefault);
  const streak = useStreak();
  const [celebrate, setCelebrate] = useState(false);

  const booting = progressLoading || moodL || sleepL || symL || energyL || foodL || exL;

  const day = todayKey();
  const moodToday = moodRows.find((r) => r.date === day);
  const sleepToday = sleepRows.find((r) => r.date === day);
  const symToday = symRows.find((r) => r.date === day);
  const energyToday = energyRows.find((r) => r.date === day);
  const exMin = Math.round(exToday.reduce((s, e) => s + (e.dur || 0), 0));
  const symActive = symToday ? Object.values(symToday.vals || {}).filter((n) => n > 0).length : 0;

  const done = {
    mood: !!moodToday, sleep: !!sleepToday, energy: !!energyToday,
    symptoms: !!symToday, nutrition: foodToday.length > 0, exercise: exToday.length > 0,
  };
  const doneCount = DAILIES.filter((d) => done[d.key]).length;
  const allDone = doneCount === DAILIES.length;

  useEffect(() => {
    if (booting || !allDone) return;
    const flag = `synapse:dayDone:${day}`;
    try { if (localStorage.getItem(flag)) return; localStorage.setItem(flag, '1'); } catch { /* still celebrate */ }
    setCelebrate(true);
  }, [booting, allDone, day]);

  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const firstName = (profile.name || '').trim().split(/\s+/)[0];

  // Dynamic hero copy — changes with the day's progress, streak and time, in the
  // same encouraging voice as the coach pings.
  const streakBit = streak > 1 ? ` · 🔥 ${streak}-day streak` : '';
  let heroHead, heroSub;
  if (booting) {
    heroHead = 'You’re building your future.';
    heroSub = 'Loading your day…';
  } else if (allDone) {
    heroHead = 'You showed up for yourself today. 🎉';
    heroSub = `All six check-ins done${streakBit}. That’s real momentum.`;
  } else if (doneCount >= 3) {
    heroHead = 'You’re on a roll today.';
    heroSub = `${doneCount} of 6 check-ins done${streakBit} — keep going.`;
  } else if (doneCount >= 1) {
    heroHead = 'Great start today.';
    heroSub = `${doneCount} check-in${doneCount > 1 ? 's' : ''} logged so far — every small step adds up.`;
  } else if (hour < 12) {
    heroHead = 'You’re building your future.';
    heroSub = 'Every small step today makes a healthier tomorrow.';
  } else if (hour < 18) {
    heroHead = 'How’s your day going?';
    heroSub = 'A quick check-in keeps your momentum going.';
  } else {
    heroHead = 'Winding down for the day.';
    heroSub = 'A couple of check-ins before bed round out your day.';
  }

  const tiles = MILESTONES.map((ms, i) => {
    const total = ms.tasks.length || 1;
    const doneN = ms.tasks.filter((t) => progress[t.id]).length;
    return { id: ms.id, name: ms.name, emoji: ms.emoji, pct: Math.round((doneN / total) * 100), cat: CATS[i % CATS.length] };
  });
  const allTasks = MILESTONES.reduce((n, ms) => n + ms.tasks.length, 0) || 1;
  const tasksDone = MILESTONES.reduce((n, ms) => n + ms.tasks.filter((t) => progress[t.id]).length, 0);
  const readyPct = Math.round((tasksDone / allTasks) * 100);

  const nextDaily = DAILIES.find((d) => !done[d.key]);
  const nextStep = nextDaily
    ? { title: `Check in your ${nextDaily.label.toLowerCase()}`, meta: '2 min · 1 check-in', tab: nextDaily.tab }
    : { title: 'Explore your transition roadmap', meta: 'Keep building your future', tab: 'roadmap' };

  const track = [
    { key: 'exercise', tab: 'exercise', emoji: '🏃', label: 'Exercise', trk: 'exercise', val: `${exMin} min`, pill: exMin ? 'Logged' : 'Log' },
    { key: 'nutrition', tab: 'nutrition', emoji: '🥗', label: 'Nutrition', trk: 'nutrition', val: foodToday.length ? `${foodToday.length} item${foodToday.length > 1 ? 's' : ''}` : '—', pill: foodToday.length ? 'Logged' : 'Log' },
    { key: 'mood', tab: 'mood', emoji: moodToday ? moodEmoji(moodToday.score) : '🙂', label: 'Mood', trk: 'mood', val: moodToday ? MOODW[moodToday.score] : '—', pill: moodToday ? 'Logged' : 'Check in' },
    { key: 'energy', tab: 'energy', emoji: '⚡', label: 'Energy', trk: 'energy', val: energyToday ? `${energyToday.score}/10` : '—', pill: energyToday ? 'Logged' : 'Log' },
    { key: 'symptoms', tab: 'symptoms', emoji: '🧠', label: 'Symptoms', trk: 'symptom', val: symToday ? (symActive > 0 ? `${symActive} active` : 'None') : '—', pill: symToday ? (symActive > 0 ? 'Tracked' : 'Clear') : 'Log' },
    { key: 'sleep', tab: 'sleep', emoji: '🌙', label: 'Sleep', trk: 'sleep', val: sleepToday ? fmtSleep(Number(sleepToday.hrs)) : '—', pill: sleepToday ? (sleepToday.quality || 'Logged') : 'Log' },
  ];

  const remCtx = {
    hour, today: day, done, doneCount, total: DAILIES.length,
    foodToday, exercised: done.exercise,
    moodScore: moodToday?.score ?? null, energyScore: energyToday?.score ?? null,
    lastSleepHrs: sleepRows.length ? Number(sleepRows.reduce((a, b) => (a.date > b.date ? a : b)).hrs) : null,
    events: events || [], next: nextDaily ? { label: nextDaily.label, tab: nextDaily.tab } : null,
  };

  return (
    <div className="sec active nh">
      {celebrate && <Confetti onDone={() => setCelebrate(false)} />}

      {/* ── Coach pings at the very top ── */}
      <CoachReminders ctx={remCtx} coach={coach} go={go} />

      {/* ── Greeting + readiness ring ── */}
      <div className="nh-hero">
        <div className="nh-hi">
          <div className="nh-greet">{greet}, {firstName || 'there'} <span className="nh-wave">👋</span></div>
          <h1 className="nh-head">{heroHead}</h1>
          <p className="nh-sub">{heroSub}</p>
        </div>
        <div className="nh-gauge">
          <Gauge pct={booting ? 0 : readyPct} />
          <div className="nh-gauge-c">
            <div className="nh-gauge-num">{readyPct}<span>%</span></div>
            <div className="nh-gauge-lbl">Ready for<br />adult care</div>
          </div>
        </div>
      </div>

      {/* ── Your next step ── */}
      <button className="nh-next" onClick={() => go && go(nextStep.tab)}>
        <span className="nh-next-ic"><i className="ti ti-target-arrow" /></span>
        <span className="nh-next-body">
          <span className="nh-next-eyebrow">Your next step</span>
          <span className="nh-next-title">{nextStep.title}</span>
          <span className="nh-next-meta"><i className="ti ti-clock" />{nextStep.meta}</span>
        </span>
        <span className="nh-next-go">Start <i className="ti ti-arrow-right" /></span>
      </button>

      {/* ── Transition journey ── */}
      <div className="nh-sec-h">
        <h2>Your transition journey</h2>
        <button className="nh-viewall" onClick={() => go && go('roadmap')}>View all</button>
      </div>
      <div className="nh-journey">
        {tiles.map((t) => (
          <button key={t.id} className={`nh-jtile cat-${t.cat}`} onClick={() => go && go('roadmap')}>
            <span className="nh-jtile-emoji">{t.emoji}</span>
            <span className="nh-jtile-pct">{t.pct}<i>%</i></span>
            <span className="nh-jtile-name">{t.name}</span>
            <span className="nh-jtile-bar"><span style={{ width: `${t.pct}%` }} /></span>
          </button>
        ))}
      </div>

      {/* ── Today's tracking (all six) ── */}
      <div className="nh-sec-h">
        <h2>Today's tracking</h2>
        <button className="nh-viewall" onClick={() => go && go('mood')}>Edit</button>
      </div>
      <div className="nh-track">
        {track.map((t) => (
          <button key={t.key} className={`nh-tcard trk-${t.trk}`} onClick={() => go && go(t.tab)}>
            <span className="nh-tcard-ic">{t.emoji}</span>
            <span className="nh-tcard-val">{t.val}</span>
            <span className="nh-tcard-lbl">{t.label}</span>
            <span className="nh-tcard-pill">{t.pill}</span>
          </button>
        ))}
      </div>

      {/* ── Quick access ── */}
      <div className="nh-sec-h"><h2>Quick access</h2></div>
      <div className="nh-quick">
        {QUICK.map((q) => (
          <button key={q.tab} className={`nh-qbtn qa-${q.qa}`} onClick={() => go && go(q.tab)}>
            <span className="nh-qbtn-ic">{q.emoji}</span>
            <span className="nh-qbtn-lbl">{q.label}</span>
          </button>
        ))}
      </div>

      {/* ── Ask SYNAPSE AI (bottom) ── */}
      <button className="nh-ai" onClick={() => go && go('coach')}>
        <span className="nh-ai-bot"><CoachAvatar coach={coach} size={50} /></span>
        <span className="nh-ai-body">
          <span className="nh-ai-title">Ask SYNAPSE AI <span className="nh-ai-beta">BETA</span></span>
          <span className="nh-ai-sub">A question about your condition, meds, symptoms, or getting ready for adult care?</span>
        </span>
        <span className="nh-ai-go"><i className="ti ti-arrow-right" /></span>
      </button>
    </div>
  );
}
