// src/patient/Emergency.jsx — emergency contacts, relapse steps, ER summary.
//
// REDESIGN: Critical info is now VISIBLE by default, not collapsed.
//   • 911 is the visual headline, not a sentence in a tip.
//   • Contacts have large green tap-to-call buttons (44px).
//   • Relapse action plan steps are always visible.
//   • Only the ER summary collapses (less time-critical).
//
// For someone mid-relapse who may be panicking, vision-impaired, or
// motor-impaired, every extra tap is a wall.
import { useState } from 'react';
import RelapseChecker from './RelapseChecker';
import { usePatientProfile } from '../lib/patient';

const telHref = (s) => `tel:${String(s).replace(/[^\d+]/g, '')}`;

function Contact({ label, name, phone, onFix }) {
  if (!phone) {
    return (
      <button className="em-contact" onClick={onFix}>
        <span className="em-contact-ic em-contact-ic--missing">
          <i className="ti ti-plus" />
        </span>
        <span className="em-contact-info">
          <span className="em-contact-role">{label}</span>
          <span className="em-contact-missing">Not set — tap to add</span>
        </span>
      </button>
    );
  }
  return (
    <div className="em-contact">
      <span className="em-contact-ic">
        <i className={`ti ${label.includes('Neuro') ? 'ti-brain' : label.includes('Primary') ? 'ti-stethoscope' : label.includes('Infusion') ? 'ti-droplet' : 'ti-heart'}`} />
      </span>
      <span className="em-contact-info">
        {name && <span className="em-contact-name">{name}</span>}
        <span className="em-contact-phone">{phone}</span>
        <span className="em-contact-role">{label}</span>
      </span>
      <a href={telHref(phone)} className="em-call-btn" aria-label={`Call ${name || label}`}>
        <i className="ti ti-phone" />
      </a>
    </div>
  );
}

function Section({ icon, title, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="ecc">
      <button className="eh eh-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <i className={`ti ${icon}`} style={{ color: 'var(--blue)', fontSize: 'var(--fs-5)' }} />
        <span className="eh-toggle-txt">{title}</span>
        <i className={`ti ti-chevron-down eh-chev ${open ? 'open' : ''}`} />
      </button>
      {open && <div className="eh-body">{children}</div>}
    </div>
  );
}

function SummaryRow({ label, value, onFix }) {
  return (
    <div className="cr3">
      <div className="clbl">{label}</div>
      {value ? (
        <div className="cval">{value}</div>
      ) : (
        <button className="cval cval-missing cval-fix" onClick={onFix}>
          Not set — tap to add
        </button>
      )}
    </div>
  );
}

export default function Emergency({ openProfile }) {
  const { profile, loading } = usePatientProfile();
  const fix = () => openProfile && openProfile();

  const summary = [
    ['Diagnosis', [profile.condition, profile.diagnosis_date].filter(Boolean).join(' · ')],
    ['Current DMT', profile.dmt],
    ['Last infusion', profile.last_infusion],
    ['Next infusion', profile.next_infusion],
    ['Allergies', profile.allergies],
    ['Neurologist', profile.neurologist_name],
  ];
  const missingCount = summary.filter(([, v]) => !v).length;

  return (
    <div className="sec active">
      {/* 911 as the dominant visual element */}
      <div className="em-911">
        <div className="em-911-num">CALL 911</div>
        <div className="em-911-sub">for any medical emergency</div>
      </div>

      {/* Contacts with large call buttons — always visible */}
      <div className="ecc">
        <div className="em-section-h">
          <i className="ti ti-phone-call" style={{ color: 'var(--red)', fontSize: 'var(--fs-5)' }} />
          <span>Tap to call</span>
        </div>

        {loading ? (
          <div className="em">Loading contacts…</div>
        ) : (
          <>
            <Contact label="Neurology on-call" name={profile.neurologist_name} phone={profile.neuro_phone} onFix={fix} />
            <Contact label="Primary care" phone={profile.primary_care_phone} onFix={fix} />
            <Contact label="Infusion center" phone={profile.infusion_phone} onFix={fix} />
            <Contact label="Emergency contact" name={profile.emergency_contact_name} phone={profile.emergency_contact_phone} onFix={fix} />
          </>
        )}
      </div>

      {/* Relapse steps — VISIBLE, not collapsed */}
      <div className="ecc em-steps-card">
        <div className="em-section-h">
          <i className="ti ti-list-check" style={{ color: 'var(--blue)', fontSize: 'var(--fs-5)' }} />
          <span>If you think it's a relapse</span>
        </div>
        <div className="st"><div className="sn">1</div><div className="sx">Stay calm. Note your symptoms and when they started.<div className="sy">Write the exact time symptoms began</div></div></div>
        <div className="st"><div className="sn">2</div><div className="sx">Check your temperature. Worsening with fever (Uhthoff's) is not a true relapse.<div className="sy">Temp above 100.4°F — call your doctor first</div></div></div>
        <div className="st"><div className="sn">3</div><div className="sx">If symptoms persist more than 24 hours, call your neurology team.<div className="sy">Use the on-call number above after hours</div></div></div>
        <div className="st"><div className="sn">4</div><div className="sx">Go to the ER for sudden vision loss, severe weakness, or inability to speak.<div className="sy">These require urgent evaluation</div></div></div>
        <div className="st"><div className="sn">5</div><div className="sx">Tell the ER your diagnosis, current DMT, and last infusion date.<div className="sy">The summary below has all three</div></div></div>
      </div>

      {/* Self-assessment — collapsed (not crisis-critical) */}
      <Section icon="ti-stethoscope" title="Am I having a relapse?">
        <RelapseChecker />
      </Section>

      {/* ER summary — collapsed but with missing-fields badge */}
      <Section icon="ti-file-description" title="My medical summary (for ER)">
        {loading ? (
          <div className="em">Loading…</div>
        ) : (
          <>
            {missingCount > 0 && (
              <button className="er-warn" onClick={fix}>
                <i className="ti ti-alert-circle" />
                <span>{missingCount} field{missingCount > 1 ? 's are' : ' is'} missing. Fill this in now — an ER team will ask for it.</span>
                <i className="ti ti-chevron-right" />
              </button>
            )}
            {summary.map(([label, value]) => (
              <SummaryRow key={label} label={label} value={value} onFix={fix} />
            ))}
            <button className="bs er-edit" onClick={fix}>
              <i className="ti ti-pencil" /> Edit my medical summary
            </button>
          </>
        )}
      </Section>
    </div>
  );
}
