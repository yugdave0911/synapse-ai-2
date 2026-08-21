# SYNAPSE

The full SYNAPSE patient companion app — now a proper React codebase — plus a
grounded AI **Knowledge Assistant** that answers questions using only the
documents your care team uploads.

One application, one backend, deployed with `git push`.

## What's inside

**12 tabs**, all ported to React from the original single-file app:

Home · Questions · Symptoms · Calendar · Condition · Therapies · Relapse ·
Education · Emergency · Nutrition · Exercise · **Assistant**

The first 11 are the patient app you already know — the same content, styling,
charts, and logic, now as maintainable components. The **Assistant** tab is new:
a grounded chat over your uploaded documents, with a real-time document library.

## How the Assistant works

```
Browser (React + Vite)
│
├── Assistant ▸ Documents: upload a file ──► Supabase Storage  ─┐
│                          + document row ──► Supabase Postgres │ realtime:
│                                             (documents table) ◄┘ every open
│                                                                  device updates
├── calls /ingest ─────────► Netlify Function: extracts text (PDF/TXT/MD),
│                            splits into chunks, stores in `chunks` table
│
└── Assistant ▸ Ask ───────► Netlify Function /ask:
                             1. full-text search finds the best chunks
                             2. ONLY those chunks go to Claude
                             3. strict prompt: answer from sources or say
                                "I can't find that"
                             4. answer + source citations return to chat
```

The **Anthropic API key never touches the browser** — it lives only in the
Netlify Function environment.

## Data layer (important)

All patient-tab data flows through one file: **`src/lib/store.js`** (plus
`src/lib/patient.js` for the profile + goals).

**All patient data now persists to Supabase** when it's configured, with a
**localStorage fallback** so the app still runs locally. The hooks pick the
shape:
- `useDailyLog` — many rows per day (`nutrition_logs`, `exercise_logs`).
- `useDatedRows` — one row per day (`sleep_logs`, `mood_logs`, `readiness_logs`,
  `symptom_logs`).
- `useRows` — general add/remove lists (`events`, `provider_questions`,
  `resources`); defaults seed once on first empty load.
- `useKeyValueRow` — a single JSON blob (`roadmap_progress`).
- `usePatientProfile` (`src/lib/patient.js`) — the profile + goals row.

`useStore` (pure localStorage) is no longer used by any tab. The server-side AI
Coach reads the relevant tables directly.

Everything is keyed by a single demo `PATIENT_ID` (`src/lib/patient.js`). The
`patient_id` column is already on every table, so adding Supabase Auth later is
a matter of scoping to the logged-in user and tightening the RLS policies — no
data reshape needed.

## AI Health Coach

The **Coach** tab is a warm, goal-aware companion (separate from the strictly
grounded document Assistant). The `/coach` Netlify function reads the patient's
profile, goals, and recent logs — **nutrition, exercise, sleep, mood, and
transition roadmap/readiness** — server-side, builds a compact context, and asks
Claude for **encouragement and habit coaching — never medical advice** (it
defers anything clinical to the care team, and handles low mood with extra care).
Like `/ask`, the Anthropic key lives only in the function.

Model: defaults to `claude-opus-4-8`; set `ANTHROPIC_MODEL=claude-sonnet-4-6`
for a faster, cheaper chat.

## Smart input-assist (log helpers)

The Nutrition and Exercise log forms have a stateless helper (no patient data,
no memory, no actions) behind the `/assist` Netlify function (model
`claude-haiku-4-5-20251001`):

- **Food is database-first.** Typing searches **USDA FoodData Central** for
  autocomplete + real macros (`source: "database"`, `confidence: "high"`). Only
  when USDA can't match a free-text description ("my mom's chicken curry, ~a
  cup") does it fall back to an LLM estimate (`llm_estimate`, low/medium). The
  food provider sits behind one `searchFoods()` function so another API can be
  swapped in.
- **Exercise burn is deterministic.** The LLM *only* classifies the activity
  into a MET category; the calorie number is computed from a MET table
  (`MET × weight_kg × hours`), recomputed live as you edit the duration — never
  produced by the model.

Suggestions pre-fill an **editable draft** (shown as "~450 kcal · tap to
adjust") and are never auto-saved. Every saved entry carries `source` and
`confidence` so a future monitoring layer can tell validated values from
estimates; older entries without the fields are treated as `manual`. Set
`USDA_API_KEY` (free) for food search — it falls back to the rate-limited
`DEMO_KEY`.

## Setup (about 20 minutes)

### 1. Supabase (powers the Assistant's document library)

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste all of [`supabase/schema.sql`](supabase/schema.sql), run it.
3. **Project Settings → API**, copy the Project URL, the `anon` key, and the
   `service_role` key (keep that one secret).

### 2. Anthropic API key

Create one at [console.anthropic.com](https://console.anthropic.com).

### 3. Local development

```bash
npm install
cp .env.example .env      # fill in the values from steps 1–2
npm install -g netlify-cli
netlify dev               # serves the app + functions at http://localhost:8888
```

The patient tabs work immediately. The Assistant's Documents view will show a
"not connected" notice until the Supabase keys are set — the rest of the app
runs fine regardless.

### 4. Deploy to Netlify

1. Push this repo to GitHub.
2. Netlify → **Add new site → Import from Git**, pick the repo (build settings
   come from `netlify.toml` automatically).
3. **Site settings → Environment variables**: add all five from `.env.example`
   (the `VITE_` pair and the three server-only ones).
4. Deploy. From now on, `git push` replaces drag-and-drop — with full version
   history (no more "restore from v19").

## Project structure

```
├── index.html                     Entry page (Tabler icons, fonts)
├── src/
│   ├── App.jsx                    Header + 12-tab nav + active tab
│   ├── main.jsx                   React entry
│   ├── styles.css                 Original SYNAPSE CSS + Assistant styling
│   ├── lib/
│   │   ├── store.js               ← localStorage data layer (swap to Supabase here)
│   │   └── supabase.js            Browser Supabase client (safe if unconfigured)
│   ├── patient/                   The 12 tabs
│   │   ├── Home.jsx  Questions.jsx  Symptoms.jsx  Calendar.jsx
│   │   ├── Condition.jsx  Therapy.jsx  Relapse.jsx  Education.jsx
│   │   ├── Emergency.jsx  Nutrition.jsx  Exercise.jsx
│   │   ├── Assistant.jsx          Wraps Chat + SourceLibrary
│   │   ├── Accordion.jsx          Shared expand/collapse
│   │   └── data/medical.js        Conditions, therapies, education, etc.
│   └── components/
│       ├── Chat.jsx               Grounded Q&A surface
│       └── SourceLibrary.jsx      Upload + live document list
├── netlify/functions/
│   ├── ingest.mjs                 File → text → chunks
│   └── ask.mjs                    Retrieval + grounded Claude answer
├── supabase/schema.sql            Tables, search index, realtime, policies
└── netlify.toml                   Build + functions config
```

## Notes from the migration

- The embedded handout PDFs (~1.8 MB of base64 in the old single file) were
  removed from the bundle. Handouts belong **uploaded into the document
  library**, where the Assistant can also answer questions from them — not
  hardcoded into the app. Education-tab entries now link out instead.
- The Supabase client fails safe: if keys aren't set, patient tabs still load
  and only the Documents view shows a notice.

## ⚠️ Security and patient data (read before real-world use)

This starter is intentionally open: anyone with the URL can use the Assistant
and upload documents. Fine for testing with dummy data. Before any real patient
information goes in:

- **Add authentication.** Supabase Auth (email magic links) is ~an hour of
  work; then tighten the RLS policies in `schema.sql` from `using (true)` to
  `using (auth.role() = 'authenticated')`.
- **HIPAA**: free-tier Supabase and standard Anthropic API access are **not**
  covered by a BAA. Both vendors offer HIPAA-eligible plans/agreements — those
  must be in place before PHI is stored or sent through the AI.
- **De-identify**: study IDs, not names.
- Centralized storage likely changes your IRB data-management answers — worth a
  protocol amendment check.

## Roadmap ideas

- [x] Move nutrition/exercise + profile to Supabase (`src/lib/store.js`, `src/lib/patient.js`)
- [x] AI Health Coach grounded in the patient's logs + goals (`netlify/functions/coach.mjs`)
- [x] Smart input-assist: USDA-first food + MET-based exercise burn (`netlify/functions/assist.mjs`)
- [ ] Move the remaining tabs (symptoms, calendar, questions, education) to Supabase
- [ ] Supabase Auth + per-patient scoping (the `patient_id` column is already in place)
- [ ] Streaming coach responses; weekly trend charts from the logged history
- [ ] Vector embeddings (`pgvector`) for semantic retrieval
- [ ] Streaming responses
- [ ] OCR for scanned PDFs in `ingest`
- [x] Re-add Sleep, Mood, Roadmap & Readiness tabs as components (in the More sheet)
- [ ] Re-add the Usage analytics view as a component
