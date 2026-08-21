// src/lib/reminders.js
// Contextual coach reminders: deterministic, time-of-day + what's-logged nudges
// voiced by the chosen coach ("it's lunchtime, let's get some greens", "close to
// bedtime…", "you're one away from finishing today", "infusion is tomorrow").
//
// Pure + client-side: they surface whenever the app is open. Whether they show
// at all is a per-user opt-in (default on), stored like the coach choice so the
// toggle is reactive across the picker, the intro, and Profile.
import { useSyncExternalStore } from 'react';
import { getUid } from './auth';

// ---- opt-in preference (reactive) ----
const keyFor = () => `synapse:remindersOn:${getUid()}`;
let cur = null;
const listeners = new Set();

function read() {
  if (cur == null) {
    let v = null;
    try { v = localStorage.getItem(keyFor()); } catch { /* ignore */ }
    cur = v == null ? '1' : v; // default ON (absence = on); only an explicit '0' disables
  }
  return cur;
}
export function setRemindersEnabled(on) {
  cur = on ? '1' : '0';
  try { localStorage.setItem(keyFor(), cur); } catch { /* ignore */ }
  listeners.forEach((l) => l());
}
function subscribe(l) { listeners.add(l); return () => listeners.delete(l); }
export function useRemindersEnabled() {
  return useSyncExternalStore(subscribe, read, () => '1') === '1';
}
export function remindersEnabled() { return read() === '1'; }

// ---- the rules ----
const EVENT_LABEL = { appt: 'appointment', infusion: 'infusion', imaging: 'imaging scan', lab: 'lab' };
const ENCOURAGED_KEYS = new Set(['whole_grain', 'veg', 'lean_protein', 'fruit', 'nuts_seeds', 'legumes', 'healthy_fat', 'dairy']);

const timeLabel = (t) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ampm = h >= 12 ? 'pm' : 'am';
  return ` at ${((h + 11) % 12) + 1}${m ? ':' + String(m).padStart(2, '0') : ''}${ampm}`;
};
const nextDayKey = (key) => {
  const d = new Date(key + 'T00:00:00');
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
};

/**
 * Build the ordered list of reminders relevant right now. Highest priority first;
 * the UI shows the top undismissed one. Each: { id, kind, text, icon, tab, cta }.
 *
 * ctx: { hour, today, done, doneCount, total, foodToday, exercised,
 *        moodScore, energyScore, lastSleepHrs, events, next:{label,tab} }
 */
export function buildReminders(ctx = {}) {
  const {
    hour = new Date().getHours(), today, done = {}, doneCount = 0, total = 6,
    foodToday = [], exercised = false, moodScore = null, energyScore = null,
    lastSleepHrs = null, events = [], next = null,
  } = ctx;

  const out = [];
  const push = (kind, text, icon, tab, cta) => out.push({ id: `rem:${kind}:${today}`, kind, text, icon, tab, cta });

  const encouraged = foodToday.filter((f) => ENCOURAGED_KEYS.has(f.quality)).length;

  // Appointments — today first, then tomorrow.
  const appts = (events || []).filter((e) => EVENT_LABEL[e.type]);
  const todayAppt = appts.find((e) => e.date === today);
  const tomAppt = appts.find((e) => e.date === nextDayKey(today));
  if (todayAppt) {
    push('appt-today', `Heads up — your ${EVENT_LABEL[todayAppt.type]} “${todayAppt.title}” is today${timeLabel(todayAppt.time)}.`, 'ti-calendar-event', 'calendar', 'View');
  } else if (tomAppt) {
    push('appt-tomorrow', `Don’t forget — your ${EVENT_LABEL[tomAppt.type]} “${tomAppt.title}” is tomorrow. Anything to prep or ask about?`, 'ti-calendar-event', 'calendar', 'View');
  }

  // A tough day → offer calm (supportive, high up).
  if ((moodScore != null && moodScore <= 2) || (energyScore != null && energyScore <= 3)) {
    push('calm', `Looks like today’s been a tough one. A few calm minutes might help — I’m right here.`, 'ti-yoga', 'mind', 'Open Calm');
  }

  // Mealtime → encouraged foods, if none logged in this window's meal yet.
  const meal = hour >= 6 && hour < 10 ? 'breakfast' : hour >= 11 && hour < 14 ? 'lunch' : hour >= 17 && hour < 20 ? 'dinner' : null;
  if (meal && encouraged === 0) {
    const msg = meal === 'breakfast'
      ? `Morning! A breakfast with some whole grains or fruit is a great way to start. 🥣`
      : meal === 'lunch'
      ? `It’s around lunchtime — let’s try to work in some leafy greens or a fruit. 🥗`
      : `Dinnertime — how about a veggie or some lean protein on the plate? 🍽️`;
    push('meal', msg, 'ti-salad', 'nutrition', 'Log food');
  }

  // Bedtime wind-down → recommend a Calm technique (breathing) to help sleep.
  if (hour >= 20 && hour < 24) {
    const tail = (lastSleepHrs != null && lastSleepHrs > 0 && lastSleepHrs < 7)
      ? ` Last night was about ${Math.round(lastSleepHrs)}h — a few slow breaths can help you get a fuller one.`
      : '';
    push('bed', `It’s getting close to bedtime — a calming breathing exercise can help you wind down and drift off.${tail} 😴🧘`, 'ti-moon', 'mind', 'Open Calm');
  }

  // Movement, if none yet, during the day.
  if (!exercised && hour >= 10 && hour < 19) {
    push('move', `A little movement — even a short walk at your pace — could feel great today. 🚶`, 'ti-run', 'exercise', 'Log movement');
  }

  // Almost done with the day's check-ins.
  const remaining = total - doneCount;
  if (doneCount > 0 && remaining > 0 && remaining <= 2 && hour >= 13) {
    push('almost', `You’re so close — just ${remaining} more to finish today’s check-ins!${next?.label ? ` How about ${next.label.toLowerCase()}?` : ''}`, 'ti-flame', next?.tab || 'mood', 'Finish up');
  }

  // Nothing logged yet, later in the day.
  if (doneCount === 0 && hour >= 11) {
    push('start', `Haven’t checked in yet today — start with whatever feels easiest. 🌱`, 'ti-checkbox', next?.tab || 'mood', 'Check in');
  }

  return out;
}
