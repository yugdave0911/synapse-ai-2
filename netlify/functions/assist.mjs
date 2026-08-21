// netlify/functions/assist.mjs
// Stateless smart input-assist for the Nutrition & Exercise log forms.
//
// It is deliberately NOT the Q&A assistant or the coach: no patient data, no
// memory, no actions. Text in → a structured *suggestion* out, which the
// browser drops into the form as an editable draft (never auto-committed).
//
// Design rules baked in here:
//   • Food is DATABASE-FIRST: USDA FoodData Central provides autocomplete +
//     real macros. The LLM is only a fallback for free-text descriptions USDA
//     can't match. The food provider sits behind searchFoods() so another API
//     can be swapped in without touching callers.
//   • Exercise: the LLM ONLY classifies the activity into a MET category. The
//     calorie number is computed deterministically (MET × weight_kg × hours)
//     from the table below — never produced by the model.
//
// Keys (Anthropic + USDA) live here on the server, never in the browser.

import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = 'claude-haiku-4-5-20251001';

// USDA FoodData Central. A free key is available at https://fdc.nal.usda.gov/api-key-signup
// DEMO_KEY works out of the box but is heavily rate-limited.
const USDA_KEY = process.env.USDA_API_KEY || 'DEMO_KEY';
const USDA_SEARCH = 'https://api.nal.usda.gov/fdc/v1/foods/search';

// ---- Food provider (swap this one function to change food databases) -------
async function searchFoods(query, limit = 6) {
  const url =
    `${USDA_SEARCH}?api_key=${USDA_KEY}` +
    `&query=${encodeURIComponent(query)}` +
    `&pageSize=${limit}&dataType=${encodeURIComponent('Foundation,SR Legacy,Branded')}`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`USDA search failed (${res.status})`);
  const data = await res.json();

  const num = (food, n) => {
    const hit = (food.foodNutrients || []).find((x) => String(x.nutrientNumber) === n);
    return hit ? Math.max(0, Math.round(Number(hit.value) || 0)) : null;
  };

  return (data.foods || [])
    .map((f) => {
      const cal = num(f, '208'); // Energy (kcal), per 100 g
      if (cal == null) return null; // skip foods with no usable energy value
      const name = f.brandName ? `${f.description} (${f.brandName})` : f.description;
      return {
        name: titleCase(name),
        per: '100g',
        cal,
        carb: num(f, '205') ?? 0,
        prot: num(f, '203') ?? 0,
        fat: num(f, '204') ?? 0,
        ref: String(f.fdcId),
        source: 'database',
        confidence: 'high',
      };
    })
    .filter(Boolean);
}

function titleCase(s) {
  return String(s)
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 80);
}

// ---- Exercise MET table (deterministic) ------------------------------------
// Approximate METs from the Compendium of Physical Activities. The LLM picks a
// key; the kcal is computed here from MET × weight_kg × hours.
const MET_TABLE = {
  walking_casual:     { met: 2.8, type: 'cardio',   label: 'Casual walk' },
  walking_brisk:      { met: 4.3, type: 'cardio',   label: 'Brisk walk' },
  jogging:            { met: 7.0, type: 'cardio',   label: 'Jogging' },
  running:            { met: 9.8, type: 'cardio',   label: 'Running' },
  hiking:             { met: 6.0, type: 'cardio',   label: 'Hiking' },
  cycling_leisure:    { met: 4.0, type: 'cardio',   label: 'Leisure cycling' },
  cycling_vigorous:   { met: 8.0, type: 'cardio',   label: 'Vigorous cycling' },
  swimming:           { met: 7.0, type: 'cardio',   label: 'Swimming' },
  elliptical:         { met: 5.0, type: 'cardio',   label: 'Elliptical' },
  rowing:             { met: 7.0, type: 'cardio',   label: 'Rowing' },
  stair_climbing:     { met: 8.0, type: 'cardio',   label: 'Stair climbing' },
  dancing:            { met: 5.0, type: 'cardio',   label: 'Dancing' },
  hiit:               { met: 8.0, type: 'cardio',   label: 'HIIT' },
  sports_general:     { met: 6.5, type: 'cardio',   label: 'Sports' },
  strength_training:  { met: 5.0, type: 'strength', label: 'Strength training' },
  yoga:               { met: 2.5, type: 'stretch',  label: 'Yoga' },
  stretching:         { met: 2.3, type: 'stretch',  label: 'Stretching' },
  pilates:            { met: 3.0, type: 'stretch',  label: 'Pilates' },
  balance:            { met: 2.5, type: 'balance',  label: 'Balance work' },
  household:          { met: 3.3, type: 'cardio',   label: 'Household activity' },
  other_light:        { met: 2.5, type: 'cardio',   label: 'Light activity' },
  other_moderate:     { met: 4.5, type: 'cardio',   label: 'Moderate activity' },
  other_vigorous:     { met: 7.0, type: 'cardio',   label: 'Vigorous activity' },
};
const MET_KEYS = Object.keys(MET_TABLE);

const metKcal = (met, weightKg, durMin) =>
  Math.max(0, Math.round(met * weightKg * (durMin / 60)));

// MET → the app's 1-10 intensity field, for parity with manual entries.
const metToIntensity = (met) => (met < 3 ? 3 : met <= 6 ? 5 : 8);

// ---- LLM helpers -----------------------------------------------------------
async function llmJSON(system, user, maxTokens = 256) {
  const res = await anthropic.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: user }],
  });
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('No JSON in model response');
  return JSON.parse(match[0]);
}

async function estimateFood(text) {
  const out = await llmJSON(
    `You estimate the nutrition of a described food or meal portion. Reply with ONLY a JSON object, no prose:
{"name": string, "cal": number, "carb": number, "prot": number, "fat": number, "confidence": "low" | "medium"}
Numbers are rough estimates (grams for macros, kcal for cal) for the WHOLE described portion. Use "low" confidence when the description is vague; "medium" when it's fairly specific. Never claim precision you don't have.`,
    text
  );
  const n = (v) => Math.max(0, Math.round(Number(v) || 0));
  return {
    name: titleCase(out.name || text),
    cal: n(out.cal),
    carb: n(out.carb),
    prot: n(out.prot),
    fat: n(out.fat),
    source: 'llm_estimate',
    confidence: out.confidence === 'medium' ? 'medium' : 'low',
  };
}

async function classifyExercise(text, weightKg, durMin) {
  const out = await llmJSON(
    `You classify a described physical activity into ONE category key for a MET-based calorie estimate. Reply with ONLY JSON, no prose:
{"category": <one key from the list>, "name": string}
Allowed keys: ${MET_KEYS.join(', ')}.
Pick the closest match. If genuinely unsure, use other_light / other_moderate / other_vigorous by how strenuous it sounds. "name" is a short, cleaned display name for the activity.`,
    text,
    128
  );
  const key = MET_KEYS.includes(out.category) ? out.category : 'other_moderate';
  const { met, type, label } = MET_TABLE[key];
  const isOther = key.startsWith('other_');
  return {
    name: titleCase(out.name || label),
    category: key,
    met,
    type,
    intensity: metToIntensity(met),
    kcal: metKcal(met, weightKg, durMin),
    label,
    source: 'llm_estimate',
    confidence: isOther ? 'low' : 'medium',
  };
}

// ---- Handler ---------------------------------------------------------------
export default async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  try {
    const body = await req.json();
    const kind = body.kind;

    if (kind === 'food') {
      if (body.mode === 'search') {
        const query = (body.query || '').trim();
        if (query.length < 2) return Response.json({ matches: [] });
        // The food database is best-effort: if it's unavailable (e.g. the USDA
        // rate limit), don't fail the request — return no matches so the form
        // stays usable and the user can fall back to "Estimate from description".
        try {
          return Response.json({ matches: await searchFoods(query) });
        } catch (err) {
          console.warn('Food search unavailable:', err.message);
          return Response.json({ matches: [], unavailable: true });
        }
      }
      if (body.mode === 'estimate') {
        const text = (body.text || '').trim();
        if (!text) return Response.json({ error: 'text required' }, { status: 400 });
        return Response.json({ suggestion: await estimateFood(text) });
      }
      return Response.json({ error: 'unknown food mode' }, { status: 400 });
    }

    if (kind === 'exercise') {
      const text = (body.text || '').trim();
      if (!text) return Response.json({ error: 'text required' }, { status: 400 });
      const weightKg = Number(body.weight_kg) > 0 ? Number(body.weight_kg) : 70;
      const durMin = Number(body.duration_min) > 0 ? Number(body.duration_min) : 30;
      return Response.json({ suggestion: await classifyExercise(text, weightKg, durMin) });
    }

    return Response.json({ error: 'unknown kind' }, { status: 400 });
  } catch (err) {
    console.error(err);
    return Response.json({ error: String(err.message || err) }, { status: 500 });
  }
};
