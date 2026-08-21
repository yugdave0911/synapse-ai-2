// src/physician/PhysicianApp.jsx — the physician experience.
//
// A separate shell from the patient app: a physician doesn't have daily
// trackers, they have a panel. Two states — the roster (all patients) and a
// focused single-patient dashboard.
//
// Two data sources behind one UI:
//   • demo  → the baked-in sample panel (src/physician/data/panel.js), so the
//             feature is fully demoable with no accounts or backend.
//   • real  → a signed-in physician's actual linked patients, fetched from the
//             physician.mjs function (which also writes the AI summary).

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../lib/auth';
import { getToken } from '../lib/auth';
import { PANEL, findPatient } from './data/panel';
import Roster from './Roster';
import PatientFocus from './PatientFocus';
import { ReminderBell, fromEvents } from '../components/Reminders';
import ScreenSkeleton from '../components/ScreenSkeleton';
import SourceLibrary from '../components/SourceLibrary';

export default function PhysicianApp({ demo = false }) {
  const { profile, signOut } = useAuth();
  const [tab, setTab] = useState('patients'); // 'patients' | 'materials'
  const [selected, setSelected] = useState(null);

  // --- data ---
  const [patients, setPatients] = useState(demo ? PANEL : null);
  const [loadErr, setLoadErr] = useState(null);
  const [summaries, setSummaries] = useState({}); // patientId -> text (real path)
  const [summaryLoading, setSummaryLoading] = useState(false);

  // Real path: pull the physician's actual panel once.
  useEffect(() => {
    if (demo) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch('/.netlify/functions/physician', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
          body: JSON.stringify({ action: 'panel' }),
        });
        const json = await res.json();
        if (!active) return;
        if (!res.ok) { setLoadErr(json.error || 'Could not load your panel.'); setPatients([]); return; }
        setPatients(json.patients || []);
      } catch (e) {
        if (active) { setLoadErr(String(e.message || e)); setPatients([]); }
      }
    })();
    return () => { active = false; };
  }, [demo]);

  // Real path: fetch the AI summary when a patient is focused (once each).
  useEffect(() => {
    if (demo || !selected || summaries[selected]) return;
    let active = true;
    setSummaryLoading(true);
    (async () => {
      try {
        const res = await fetch('/.netlify/functions/physician', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
          body: JSON.stringify({ action: 'summary', patientId: selected }),
        });
        const json = await res.json();
        if (active && res.ok) setSummaries((m) => ({ ...m, [selected]: json.summary }));
      } finally {
        if (active) setSummaryLoading(false);
      }
    })();
    return () => { active = false; };
  }, [demo, selected, summaries]);

  const current = useMemo(
    () => (patients ? patients.find((p) => p.id === selected) : null),
    [patients, selected],
  );

  // Panel-wide reminders (every patient's upcoming appointments, labelled).
  const reminderItems = useMemo(() => {
    if (!patients) return [];
    return patients
      .flatMap((p) => fromEvents(p.events || [], { sub: () => p.name }))
      .sort((a, b) => (a.date === b.date ? (a.time || '').localeCompare(b.time || '') : a.date.localeCompare(b.date)));
  }, [patients]);

  const who = profile?.full_name || (demo ? 'Dr. Demo' : 'Physician');

  return (
    <div className="app phys-app">
      <div className="app-main">
        <div className="hdr phys-hdr">
          <div className="brand">
            <span className="brand-mark"><i className="ti ti-stethoscope" /></span>
            <div>
              <div className="brand-name">SYNAPSE <span className="phys-tag">Clinician</span></div>
              <div className="brand-sub">{who}{demo && <span className="demo-badge">Demo</span>}</div>
            </div>
          </div>
          <ReminderBell items={reminderItems} />
          <button
            className="phys-exit"
            onClick={() => { if (demo) window.location.href = '/'; else signOut(); }}
            title={demo ? 'Exit demo' : 'Sign out'}
          >
            <i className={`ti ${demo ? 'ti-logout-2' : 'ti-logout'}`} />
            <span>{demo ? 'Exit demo' : 'Sign out'}</span>
          </button>
        </div>

        {/* Materials (physician-uploaded documents) needs a real signed-in
            physician, so the switcher only shows off the demo. */}
        {!demo && (
          <nav className="phys-nav" aria-label="Physician sections">
            <button className={`phys-nav-b ${tab === 'patients' ? 'on' : ''}`} onClick={() => setTab('patients')}>
              <i className="ti ti-users" />Patients
            </button>
            <button className={`phys-nav-b ${tab === 'materials' ? 'on' : ''}`} onClick={() => setTab('materials')}>
              <i className="ti ti-files" />Materials
            </button>
          </nav>
        )}

        <div className="con">
          {tab === 'materials' && !demo ? (
            <div className="sec active phys-sec"><SourceLibrary /></div>
          ) : (
            <div className="screen" key={selected || 'roster'}>
              {!patients ? (
                <ScreenSkeleton rows={4} />
              ) : loadErr ? (
                <div className="sec active phys-sec">
                  <div className="trend-empty" style={{ padding: '30px 14px' }}>
                    <i className="ti ti-users" /><b>No panel yet</b>
                    <span>{loadErr} Once patients link to you and start logging, they’ll appear here.</span>
                  </div>
                </div>
              ) : current ? (
                <PatientFocus
                  patient={current}
                  summary={demo ? current.summary : summaries[current.id]}
                  summaryLoading={!demo && summaryLoading && !summaries[current.id]}
                  onBack={() => setSelected(null)}
                />
              ) : (
                <Roster patients={patients} onSelect={setSelected} />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
