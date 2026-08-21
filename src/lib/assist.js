// src/lib/assist.js
// Thin browser client for the smart input-assist function. Stateless: text in,
// structured suggestion out. All calls fail soft (return empty/null) so the
// forms keep working — and stay fully usable by hand — if the function or its
// upstream APIs are unavailable.

const ENDPOINT = '/.netlify/functions/assist';

async function call(body) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

/** Database-first food autocomplete. Returns [] on any failure. */
export async function searchFoods(query) {
  try {
    const { matches } = await call({ kind: 'food', mode: 'search', query });
    return matches || [];
  } catch {
    return [];
  }
}

/** LLM fallback for free-text food the database can't match. null on failure. */
export async function estimateFood(text) {
  try {
    const { suggestion } = await call({ kind: 'food', mode: 'estimate', text });
    return suggestion || null;
  } catch {
    return null;
  }
}

/**
 * Classify an exercise into a MET category (LLM) and return a deterministic
 * burn estimate. The server computes kcal from MET × weight × duration; we also
 * return `met` so the client can recompute kcal live as the duration changes.
 * null on failure.
 */
export async function classifyExercise({ text, weightKg, durationMin }) {
  try {
    const { suggestion } = await call({
      kind: 'exercise',
      text,
      weight_kg: weightKg,
      duration_min: durationMin,
    });
    return suggestion || null;
  } catch {
    return null;
  }
}

/** Deterministic MET formula (mirrors the server) for live recompute. */
export const metKcal = (met, weightKg, durMin) =>
  Math.max(0, Math.round(met * weightKg * (durMin / 60)));
