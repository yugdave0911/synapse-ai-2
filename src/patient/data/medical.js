// CLEAN SLATE — the app ships with no prefilled content.
//
// `conditions` and `therapies` previously carried reference libraries (8 disease
// explainers, 5 immunotherapy entries). They were removed so nothing appears in
// the app that a care team hasn't authored for this patient. The Learn tab's
// Conditions/Therapies views render empty states while these are empty; add
// entries back here (same shape as the comments below) to repopulate them.

// Shape: { name, tag, tagClass, desc, types, symptoms, course }
// tagClass ∈ tag-ms | tag-ab | tag-dem | tag-other
export const conditions = [];

// Shape: { name, type, dose, freq, sides: string[], note }
export const therapies = [];

export const relapseSx = [
  {label:"Vision loss or blurring (one or both eyes)", key:"vision"},
  {label:"Eye pain (especially with movement)", key:"eyepain"},
  {label:"Numbness or tingling in limbs or face", key:"numbness"},
  {label:"Weakness in arms or legs", key:"weakness"},
  {label:"Balance or coordination problems", key:"balance"},
  {label:"Bladder or bowel problems (new or worsening)", key:"bladder"},
  {label:"Cognitive changes (brain fog, memory)", key:"cog"},
  {label:"Fatigue significantly worse than usual", key:"fatigue"},
  {label:"Slurred speech or swallowing difficulty", key:"speech"},
  {label:"Facial numbness or weakness", key:"facial"}
];

export const symFields = [
  {key:"fatigue", label:"Fatigue"}, {key:"vision", label:"Vision"},
  {key:"numbness", label:"Numbness/tingling"}, {key:"weakness", label:"Weakness"},
  {key:"balance", label:"Balance"}, {key:"bladder", label:"Bladder/bowel"},
  {key:"cog", label:"Brain fog"}, {key:"pain", label:"Pain"}
];

export const symColors = {fatigue:"#378ADD", vision:"#D85A30", numbness:"#7F77DD", weakness:"#E24B4A", balance:"#1D9E75", bladder:"#BA7517", cog:"#D4537E", pain:"#888780"};

export const eduTagLabels = {ms:"MS", mogad:"MOGAD", nmo:"NMOSD", ae:"AE", diet:"Nutrition", ex:"Exercise", gen:"General"};

export const eduTagClasses = {ms:"etag-ms", mogad:"etag-mogad", nmo:"etag-nmo", ae:"etag-ae", diet:"etag-diet", ex:"etag-ex", gen:"etag-gen"};

export const eduTypeIcon = {pdf:"ti-file-type-pdf", art:"ti-microscope", vid:"ti-player-play", link:"ti-link"};

export const eduTypeClass = {pdf:"pdf", art:"art", vid:"vid", link:"link"};

// Care-team resource library, restored from the pre-clean-slate backup
// (supabase/backup-before-clean-slate-20260720-125645.json). Seeded into a
// patient's `resources` table on first load when it's empty. URLs were blank in
// the backup, so these show as titled reference cards (no open link) until a
// link is added via the Resources tab. Shape: { title, type, tag, author, url, lang }
export const eduResourcesDefault = [
  { title: "Multiple Sclerosis in Children", type: "pdf", tag: "ms", author: "UT Health Austin / Dell Children's (2025)", url: "", lang: null },
  { title: "Autoimmune Encephalitis in Children", type: "pdf", tag: "ae", author: "UT Health Austin / Dell Children's (2025)", url: "", lang: null },
  { title: "MOG Antibody-Associated Disorders in Children", type: "pdf", tag: "mogad", author: "UT Health Austin / Dell Children's (2025)", url: "", lang: null },
  { title: "Neuromyelitis Optica Spectrum Disorders in Children", type: "pdf", tag: "nmo", author: "UT Health Austin / Dell Children's (2025)", url: "", lang: null },
  { title: "Trastornos asociados a la MOG en ninos (Espanol)", type: "pdf", tag: "mogad", author: "UT Health Austin / Dell Children's (2025)", url: "", lang: "es" },
  { title: "Encefalitis autoinmune en los ninos (Espanol)", type: "pdf", tag: "ae", author: "UT Health Austin / Dell Children's (2025)", url: "", lang: "es" },
  { title: "Anti-CD20 therapies in MS: mechanisms and outcomes", type: "art", tag: "ms", author: "Hauser et al., NEJM 2017", url: "", lang: null },
  { title: "MOGAD: diagnosis, pathogenesis, and treatment", type: "art", tag: "mogad", author: "Levy et al., Lancet Neurol 2023", url: "", lang: null },
  { title: "Diet and lifestyle in MS: what the evidence shows", type: "art", tag: "diet", author: "Fitzgerald et al., Neurology 2018", url: "", lang: null },
  { title: "Exercise and MS: benefits and recommendations", type: "pdf", tag: "ex", author: "Your neurology team", url: "", lang: null },
  { title: "Recognizing a relapse - video guide", type: "vid", tag: "ms", author: "MS Society", url: "", lang: null },
];

// No pre-seeded personal data — each account starts empty and fills these in
// (provider questions live in the Calendar tab, events on the calendar).
export const questionsDefault = [];

export const eventsDefault = [];
