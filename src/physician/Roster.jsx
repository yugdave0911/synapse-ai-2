// src/physician/Roster.jsx — the panel view: every patient at a glance.
//
// Each row runs the real score engine over that patient's data, so the number,
// trend and flags are all derived, never hand-set. Default sort surfaces the
// patients who need attention first — that's what a busy clinic wants on top.

import { useMemo, useState } from 'react';
import { computeScore } from '../lib/score';
import { ScoreChip, FlagPills, PatientAvatar } from './parts';
import { relLabel } from '../components/Reminders';
import { todayKey } from '../lib/store';

const SORTS = [
  { key: 'attention', label: 'Needs attention' },
  { key: 'score', label: 'Highest score' },
  { key: 'name', label: 'Name' },
];

function nextAppt(events) {
  const today = todayKey();
  return (events || []).filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0] || null;
}

export default function Roster({ patients, onSelect }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('attention');

  const scored = useMemo(
    () => patients.map((p) => ({ patient: p, score: computeScore(p.data), appt: nextAppt(p.events) })),
    [patients],
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let rows = needle
      ? scored.filter((r) => r.patient.name.toLowerCase().includes(needle) || r.patient.condition.toLowerCase().includes(needle))
      : scored.slice();
    rows.sort((a, b) => {
      if (sort === 'name') return a.patient.name.localeCompare(b.patient.name);
      if (sort === 'score') return b.score.score - a.score.score;
      // attention: lowest score first, but push watch-flagged patients above ties
      const wa = a.score.flags.some((f) => f.level === 'watch') ? 1 : 0;
      const wb = b.score.flags.some((f) => f.level === 'watch') ? 1 : 0;
      if (wa !== wb) return wb - wa;
      return a.score.score - b.score.score;
    });
    return rows;
  }, [scored, q, sort]);

  const needAttention = scored.filter((r) => r.score.score < 60 || r.score.flags.some((f) => f.level === 'watch')).length;
  const avg = scored.length ? Math.round(scored.reduce((s, r) => s + r.score.score, 0) / scored.length) : 0;

  return (
    <div className="sec active phys-sec">
      <div className="phys-stats">
        <div className="pstat"><div className="pstat-n">{patients.length}</div><div className="pstat-l">Patients</div></div>
        <div className="pstat"><div className="pstat-n">{avg}</div><div className="pstat-l">Avg score</div></div>
        <div className={`pstat ${needAttention ? 'pstat-warn' : ''}`}>
          <div className="pstat-n">{needAttention}</div><div className="pstat-l">Need attention</div>
        </div>
      </div>

      <div className="phys-controls">
        <div className="phys-search">
          <i className="ti ti-search" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search patients" aria-label="Search patients" />
        </div>
        <div className="rng phys-sort" role="tablist" aria-label="Sort">
          {SORTS.map((s) => (
            <button key={s.key} role="tab" aria-selected={sort === s.key}
              className={`rng-b ${sort === s.key ? 'on' : ''}`} onClick={() => setSort(s.key)}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <ul className="roster">
        {filtered.map(({ patient, score, appt }) => (
          <li key={patient.id}>
            <button className="roster-row" onClick={() => onSelect(patient.id)}>
              <PatientAvatar patient={patient} />
              <div className="roster-main">
                <div className="roster-top">
                  <span className="roster-name">{patient.name}</span>
                  <ScoreChip score={score.score} band={score.band} trend={score.trend} />
                </div>
                <div className="roster-meta">
                  <span className="roster-cond">{[patient.condition, patient.age].filter(Boolean).join(' · ') || 'Patient'}</span>
                  {appt && <span className="roster-appt"><i className="ti ti-calendar-event" />{relLabel(appt.date)}</span>}
                </div>
                {score.flags.length > 0 && <FlagPills flags={score.flags} max={2} />}
              </div>
              <i className="ti ti-chevron-right roster-arrow" />
            </button>
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="trend-empty" style={{ padding: '26px 12px' }}>
            <i className="ti ti-users" /><b>No matches</b><span>No patients match “{q}”.</span>
          </li>
        )}
      </ul>
    </div>
  );
}
