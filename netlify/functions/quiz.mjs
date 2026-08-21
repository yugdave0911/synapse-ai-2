// netlify/functions/quiz.mjs
// Generates a short, factual multiple-choice quiz that a patient must pass to
// earn a Roadmap milestone badge. This is an EDUCATION surface, not advice:
//
//   • Questions cover well-established, consensus health knowledge appropriate
//     for a teen/young-adult patient — never the individual's private treatment
//     decisions (for those, the correct answer is always "ask my care team").
//   • Strong guardrails (see SYSTEM_PROMPT): nothing scary, nothing that
//     contradicts or replaces the clinical team, age-appropriate and encouraging.
//   • Each question ships with exactly one correct option and a short, friendly
//     explanation so a wrong answer becomes a learning moment.
//
// JWT-gated (requireUser): the patient's condition personalizes the topic so
// the questions are relevant to their actual diagnosis.

import { createClient } from '@supabase/supabase-js';
import Anthropic from '@anthropic-ai/sdk';
import { requireUser } from './_auth.mjs';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
// Sonnet keeps quiz facts solid while staying cheaper than the coach's Opus.
const MODEL = process.env.QUIZ_MODEL || 'claude-sonnet-4-6';

const NUM_Q = 5;

const SYSTEM_PROMPT = `You are the SYNAPSE Quiz Coach. You write short, friendly, FACTUALLY CORRECT multiple-choice quizzes that help a teen or young-adult patient with a neuroimmune condition (such as multiple sclerosis) learn to own their health. The quiz unlocks a fun "milestone badge".

NON-NEGOTIABLE RULES:
1. Accuracy first. Use ONLY well-established, broadly accepted medical and health-literacy facts. If a fact is uncertain, contested, or evolving, do not quiz on it. Never invent statistics, drug names, or mechanisms.
2. General education only — never the patient's private case. Do NOT write questions whose answer depends on this specific person's dose, schedule, scan results, or clinician's plan. For anything individual, the CORRECT answer should be to ask/tell their care team.
3. Safety & tone. Age-appropriate, encouraging, and calm. No frightening, graphic, or fatalistic content. Never imply the patient is to blame for their illness. Nothing that would discourage taking prescribed treatment or contacting their team.
4. No advice that competes with clinicians. Reinforce: take medication as prescribed, report new/worsening symptoms, and bring questions to the care team.
5. Each question: a clear stem, exactly 4 options, EXACTLY ONE correct, with the other three being plausible-but-wrong (not silly). Add a short (1–2 sentence) kid-friendly explanation of why the answer is right.
6. Plain language. Short sentences. Define jargon when you must use it.

Output ONLY a JSON object, no prose, in exactly this shape:
{"questions":[{"q":string,"options":[string,string,string,string],"answer":<0-3 index of the correct option>,"explain":string}]}`;

function buildUser(topic, condition) {
  const dx = condition && condition.trim() ? condition.trim() : 'a neuroimmune condition like multiple sclerosis';
  return `Write ${NUM_Q} multiple-choice questions for this milestone.

Milestone topic: ${topic}
Patient's condition (for relevance only — keep questions general, not about their personal plan): ${dx}

Return the JSON object now.`;
}

function sanitize(raw) {
  if (!raw || !Array.isArray(raw.questions)) return null;
  const out = [];
  for (const item of raw.questions) {
    if (!item || typeof item.q !== 'string') continue;
    const options = Array.isArray(item.options) ? item.options.map((o) => String(o)).filter(Boolean) : [];
    if (options.length !== 4) continue;
    const answer = Number(item.answer);
    if (!Number.isInteger(answer) || answer < 0 || answer > 3) continue;
    out.push({
      id: `q${out.length + 1}`,
      q: String(item.q).slice(0, 400),
      options: options.map((o) => o.slice(0, 200)),
      answer,
      explain: typeof item.explain === 'string' ? item.explain.slice(0, 400) : '',
    });
    if (out.length === NUM_Q) break;
  }
  return out.length >= 3 ? out : null; // need a real quiz, not one stray question
}

export default async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  try {
    const auth = await requireUser(req);
    if (auth.error) return Response.json({ error: auth.error }, { status: auth.status });

    const { topic } = await req.json();
    if (!topic || !String(topic).trim()) {
      return Response.json({ error: 'topic is required' }, { status: 400 });
    }

    // The patient's actual condition (server-side, not trusted from the client)
    // so questions are relevant to their diagnosis.
    let condition = '';
    const { data: pp } = await supabase
      .from('patient_profile')
      .select('condition')
      .eq('patient_id', auth.uid)
      .maybeSingle();
    condition = pp?.condition || '';

    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1400,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: buildUser(String(topic), condition) }],
    });

    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('No JSON in model response');

    const questions = sanitize(JSON.parse(match[0]));
    if (!questions) throw new Error('Quiz could not be generated cleanly — please try again.');

    return Response.json({ questions, pass: Math.max(3, questions.length - 1) });
  } catch (err) {
    console.error(err);
    return Response.json({ error: String(err.message || err) }, { status: 500 });
  }
};
