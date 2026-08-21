// src/patient/Education.jsx — the Learn hub.
//
// REDESIGN: Replaced 5-segment control (which truncated on mobile and included
// two always-empty tabs) with a grid of tappable tiles. The AI assistant gets
// the hero position. "Conditions" and "Therapies" are hidden until populated.
import { useState } from 'react';
import Assistant from './Assistant';
import Condition from './Condition';
import Therapy from './Therapy';
import Library from './Library';
import { conditions, therapies } from './data/medical';

const SECTIONS = [
  { key: 'ask',     label: 'Ask your assistant', sub: 'Questions answered from your care team\'s documents', icon: 'ti-message-chatbot', Comp: Assistant, hero: true },
  { key: 'library', label: 'Library',            sub: 'Documents, handouts & links',  icon: 'ti-books', Comp: Library },
];

// Only show Conditions / Therapies if the care team has populated them.
if (conditions.length > 0) {
  SECTIONS.push({ key: 'conditions', label: 'Conditions', sub: 'Your diagnoses', icon: 'ti-brain', Comp: Condition });
}
if (therapies.length > 0) {
  SECTIONS.push({ key: 'therapies', label: 'Therapies', sub: 'Your treatments', icon: 'ti-pill', Comp: Therapy });
}

export default function Education() {
  const [section, setSection] = useState('ask');
  const Current = (SECTIONS.find((s) => s.key === section) || SECTIONS[0]).Comp;

  return (
    <div className="sec active">
      {/* Grid tile navigation */}
      <div className="edu-nav-grid">
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            className={`edu-tile ${section === s.key ? 'active' : ''} ${s.hero ? 'edu-tile--hero' : ''}`}
            onClick={() => setSection(s.key)}
          >
            <i className={`ti ${s.icon}`} />
            <span className="edu-tile-name">{s.label}</span>
            {s.sub && <span className="edu-tile-sub">{s.sub}</span>}
          </button>
        ))}
      </div>
      <Current />
    </div>
  );
}
