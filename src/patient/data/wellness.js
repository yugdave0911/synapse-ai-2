// src/patient/data/wellness.js
// Static content + helpers for the wellness/transition tabs (Sleep, Mood,
// Roadmap, Readiness). Ported from the original single-file SYNAPSE app.

// ── Roadmap: transition milestones (sequential unlock) ──────────────────────
export const MILESTONES = [
  {
    id: 'ms1', emoji: '🧠', level: 'Milestone 1', name: 'Neuron Navigator', color: '#6c5ce7',
    subtitle: 'Understand your diagnosis and treatment so you can take ownership of your health story.',
    quizTopic: 'Understanding your diagnosis and treatment basics: what a neuroimmune condition / multiple sclerosis is in simple terms, what the immune system and myelin do, what disease-modifying treatments (DMTs) and infusions are generally for, and why taking treatment as prescribed and reading reliable education matters.',
    tasks: [
      { id: 't1a', text: 'I can name my diagnosis and explain what it means.' },
      { id: 't1b', text: 'I know why I take my medication and what it does.' },
      { id: 't1c', text: 'I understand what happens during my infusion or treatment visits.' },
      { id: 't1d', text: 'I can explain my condition to a friend or family member in simple terms.' },
      { id: 't1e', text: 'I have read at least one educational resource about my condition.' },
    ],
  },
  {
    id: 'ms2', emoji: '⚡', level: 'Milestone 2', name: 'Myelin Warrior', color: '#0891b2',
    subtitle: 'Tune in to your body, track how you feel, and build healthy habits that protect your brain.',
    quizTopic: 'Listening to your body and healthy habits: recognizing when symptoms change or worsen, what a relapse/flare can look like in general and the importance of reporting it to the care team, and how sleep, nutrition, exercise, and mood support brain health for someone with a neuroimmune condition.',
    tasks: [
      { id: 't2a', text: 'I can recognize when my symptoms are changing or worsening.' },
      { id: 't2b', text: 'I track my mood, sleep, and energy levels regularly.' },
      { id: 't2c', text: 'I make effort to eat well and limit processed and fried foods.' },
      { id: 't2d', text: 'I exercise or stay active on a regular basis.' },
      { id: 't2e', text: 'I know what a relapse looks like and what to do if I think I have one.' },
    ],
  },
  {
    id: 'ms3', emoji: '🔬', level: 'Milestone 3', name: 'Synapse Champion', color: '#059669',
    subtitle: 'Take full control of your healthcare as an independent adult patient.',
    quizTopic: 'Becoming an independent adult patient: scheduling your own appointments, speaking with your doctor and describing symptoms yourself, managing medications and refills, the basics of how health insurance works, and being prepared for a health emergency (who to call, keeping contacts handy).',
    tasks: [
      { id: 't3a', text: 'I can schedule my own medical appointments.' },
      { id: 't3b', text: 'I bring my own questions to visits and speak with my doctor independently.' },
      { id: 't3c', text: 'I manage my own medications and refills without reminders.' },
      { id: 't3d', text: 'I understand my health insurance and how to use it.' },
      { id: 't3e', text: 'I have my emergency contacts saved and know who to call in a health crisis.' },
    ],
  },
];

// ── Readiness: TRAQ domains → 12 questions (rated 0–10) ─────────────────────
export const TR_DOMAINS = [
  {
    name: 'Managing Medications', icon: 'ti-pill', color: '#6c5ce7',
    questions: [
      'I can fill or refill my own prescriptions.',
      'I know what my medications are for and when to take them.',
    ],
  },
  {
    name: 'Appointment Keeping', icon: 'ti-calendar-event', color: '#2563eb',
    questions: [
      'I can call to make my own medical appointments.',
      'I know when my next appointment is and can get there on my own.',
    ],
  },
  {
    name: 'Disease Knowledge', icon: 'ti-brain', color: '#0891b2',
    questions: [
      'I can explain my diagnosis including what type and when it was diagnosed.',
      'I understand how my condition affects my body and why my treatment is important.',
      'I keep track of my symptoms and notice when something new or different is happening.',
    ],
  },
  {
    name: 'Talking with Providers', icon: 'ti-messages', color: '#059669',
    questions: [
      'I can talk to my doctor or nurse by myself without a parent in the room.',
      'I can describe my symptoms and concerns clearly to my health care team.',
    ],
  },
  {
    name: 'Emergency Preparedness', icon: 'ti-alert-triangle', color: '#d97706',
    questions: [
      'I take care of my daily health needs on my own (diet, sleep, exercise).',
      'I know what to do if I think I am having a relapse or new symptoms.',
      'I have my doctors contact information and know how to reach them in an emergency.',
    ],
  },
];

export const TR_NUM_Q = TR_DOMAINS.reduce((n, d) => n + d.questions.length, 0); // 12
export const TR_MAX = TR_NUM_Q * 10; // 120

// 0–120 interpretation bands.
export function traqBand(total) {
  if (total <= 48) return { label: 'Early', color: 'var(--amber)' };
  if (total <= 84) return { label: 'Developing', color: 'var(--primary)' };
  return { label: 'Ready', color: 'var(--green)' };
}

// ── Mood faces (1–5) ────────────────────────────────────────────────────────
export const MOOD_FACES = [
  { score: 1, emoji: '😢', label: 'Very sad' },
  { score: 2, emoji: '😔', label: 'Sad' },
  { score: 3, emoji: '😐', label: 'Okay' },
  { score: 4, emoji: '🙂', label: 'Good' },
  { score: 5, emoji: '😄', label: 'Great' },
];
export const moodEmoji = (score) => (MOOD_FACES.find((m) => m.score === score) || {}).emoji || '';

// ── Sleep: duration (handles overnight wrap) + feedback band ────────────────
export function sleepDuration(bedtime, waketime) {
  if (!bedtime || !waketime) return null;
  const [bh, bm] = bedtime.split(':').map(Number);
  const [wh, wm] = waketime.split(':').map(Number);
  let mins = wh * 60 + wm - (bh * 60 + bm);
  if (mins <= 0) mins += 24 * 60; // woke the next day
  return Math.round((mins / 60) * 10) / 10;
}

export function sleepFeedback(hrs) {
  if (hrs == null) return null;
  if (hrs < 6) return { tone: 'danger', text: 'Very short — less than 6 hours can worsen MS fatigue and cognition.' };
  if (hrs < 7) return { tone: 'warn', text: 'Below recommended — aim for at least 7–8 hours per night.' };
  if (hrs <= 10) return { tone: 'good', text: `Good duration — ${hrs.toFixed(1)} hours is within the healthy 8–10 hr range.` };
  return { tone: 'warn', text: 'Longer than usual — fine occasionally, but consistent oversleeping can signal fatigue.' };
}

export const SLEEP_QUALITY = [
  { key: 'poor', emoji: '😴', label: 'Poor' },
  { key: 'fair', emoji: '😐', label: 'Fair' },
  { key: 'good', emoji: '🙂', label: 'Good' },
  { key: 'great', emoji: '😊', label: 'Great' },
];
