// src/patient/Profile.jsx — edit account + patient profile, link physician, sign out.
// Styled to match the app: a hero with avatar + role chip, then themed cards.
import { useRef, useState } from 'react';
import { useAuth } from '../lib/auth';
import { usePatientProfile } from '../lib/patient';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useCoach } from '../lib/coach';
import { useAvatar, setAvatar, fileToAvatar } from '../lib/avatar';
import { COACHES } from './data/coaches';
import CoachAvatar from '../components/CoachAvatar';
import UserAvatar from '../components/UserAvatar';
import CoachPicker from './CoachPicker';
import CoachPersonalize from './CoachPersonalize';
import RemindersToggle from './RemindersToggle';

const CLINICAL = [
  ['condition', 'Condition'],
  ['dmt', 'Current DMT'],
  ['diagnosis_date', 'Diagnosis date'],
  ['last_infusion', 'Last infusion'],
  ['next_infusion', 'Next infusion'],
];
// No goals here any more. Calorie/macro targets went with the Nutrition
// redesign and the weekly-minutes target went with Exercise — nothing the app
// tracks is scored against a limit. Weight is the lone survivor, and it isn't a
// goal: the calorie-burn estimate (MET × kg × hours) needs it.
const GOALS = [
  ['weight_kg', 'Weight kg'],
];
// Surfaced on the Emergency tab. `tel` fields become real call buttons there,
// so they are typed as tel inputs to get the phone keypad on mobile.
const EMERGENCY = [
  ['neurologist_name', 'Neurologist', 'text', 'Dr. Chen'],
  ['neuro_phone', 'Neurology on-call', 'tel', '(555) 000-0000'],
  ['primary_care_phone', 'Primary care', 'tel', '(555) 000-0000'],
  ['infusion_phone', 'Infusion center', 'tel', '(555) 000-0000'],
  ['emergency_contact_name', 'Emergency contact', 'text', 'Name & relationship'],
  ['emergency_contact_phone', 'Their phone', 'tel', '(555) 000-0000'],
  ['nearest_er', 'Nearest ER', 'text', 'Hospital name'],
  ['allergies', 'Allergies', 'text', 'NKDA if none'],
];

function initials(s) {
  if (!s) return 'U';
  const p = s.trim().split(/\s+/);
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase() || s[0].toUpperCase();
}

export default function Profile({ onClose }) {
  const { user, profile: account, role, signOut, refreshProfile } = useAuth();
  const { profile, update, saving, saveError } = usePatientProfile();
  const { coach } = useCoach();
  const avatar = useAvatar();
  const photoRef = useRef(null);
  const [coachPickerOpen, setCoachPickerOpen] = useState(false);
  const [coachTuneOpen, setCoachTuneOpen] = useState(false);

  async function pickPhoto(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    try { setAvatar(await fileToAvatar(f)); } catch (err) { alert(err.message); }
    e.target.value = '';
  }
  const [name, setName] = useState(account?.full_name || profile.name || '');
  const [nameSaved, setNameSaved] = useState(false);
  const [physEmail, setPhysEmail] = useState('');
  const [physMsg, setPhysMsg] = useState('');
  const isPatient = role !== 'physician';
  const email = account?.email || user?.email || '';

  async function saveName() {
    if (isSupabaseConfigured && user) {
      await supabase.from('profiles').update({ full_name: name.trim() }).eq('id', user.id);
      await refreshProfile();
    }
    update({ name: name.trim() }); // mirror onto patient_profile
    setNameSaved(true);
    setTimeout(() => setNameSaved(false), 1500);
  }

  async function linkPhysician() {
    if (!isSupabaseConfigured || !physEmail.trim()) return;
    const { data, error } = await supabase.rpc('link_physician_by_email', { p_email: physEmail.trim() });
    if (error) { setPhysMsg(`Couldn't link: ${error.message}`); return; }
    if (data) { setPhysMsg('Linked to your physician.'); await refreshProfile(); }
    else setPhysMsg('No physician found with that email.');
  }

  return (
    <div className="sheet-overlay" onClick={onClose}>
      <div className="profile-screen" onClick={(e) => e.stopPropagation()}>
        <div className="profile-head">
          <span className="ct" style={{ margin: 0 }}><i className="ti ti-user" />Profile</span>
          {/* Clinical/goal fields save automatically as you type (debounced). */}
          <span className={`save-pill ${saving}`} aria-live="polite">
            {saving === 'saving' && <><i className="ti ti-loader-2 spin" /> Saving…</>}
            {saving === 'saved' && <><i className="ti ti-check" /> Saved</>}
            {saving === 'error' && <><i className="ti ti-alert-triangle" /> Not saved</>}
          </span>
          <button className="coach-refresh" onClick={onClose} aria-label="Close"><i className="ti ti-x" /></button>
        </div>

        <div className="profile-body">
          {saving === 'error' && (
            <div className="tip danger" role="alert">
              <i className="ti ti-alert-triangle" />
              <span>
                Your changes could not be saved{saveError ? `: ${saveError}` : '.'} If this mentions a
                missing column, run the latest <code>supabase/schema.sql</code> migration.
              </span>
            </div>
          )}

          {/* Hero */}
          <div className="profile-hero">
            <button className="profile-avatar-lg" onClick={() => photoRef.current?.click()} aria-label="Change photo">
              <UserAvatar size={72} initials={initials(name || email)} />
              <span className="profile-avatar-edit"><i className="ti ti-camera" /></span>
            </button>
            <div className="profile-hero-name">{name || 'Your name'}</div>
            {email && <div className="profile-hero-meta">{email}</div>}
            <span className={`profile-role-chip ${role === 'physician' ? 'physician' : ''}`}>
              <i className={`ti ${role === 'physician' ? 'ti-stethoscope' : 'ti-user-heart'}`} />
              {role === 'physician' ? 'Physician' : 'Patient'}
            </span>
          </div>

          {/* Account */}
          <div className="card">
            <div className="ct"><i className="ti ti-user-cog" />Account</div>
            <label className="goal-field"><span>Full name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
            </label>
            <div className="profile-field-actions">
              <button className="bp2 btn-sm" onClick={saveName}><i className="ti ti-device-floppy" /> Save name</button>
              {nameSaved && <span className="save-msg" style={{ margin: 0 }}><i className="ti ti-check" /> Saved</span>}
            </div>
          </div>

          <input ref={photoRef} type="file" accept="image/*" hidden onChange={pickPhoto} />

          {isPatient && (
            <>
              {/* Your avatar */}
              <div className="card">
                <div className="ct"><i className="ti ti-user-circle" />Your avatar</div>
                <div className="pf-av-row">
                  <span className="pf-av-preview"><UserAvatar size={60} initials={initials(name || email)} /></span>
                  <div className="pf-av-actions">
                    <button className="bs btn-sm" onClick={() => photoRef.current?.click()}><i className="ti ti-photo" /> Upload a photo</button>
                    {avatar && <button className="bs btn-sm" onClick={() => setAvatar(null)}><i className="ti ti-x" /> Remove</button>}
                  </div>
                </div>
                <div className="pf-av-hint">Or pick a robot avatar</div>
                <div className="pf-av-robots">
                  {COACHES.map((c) => (
                    <button key={c.id} className={`pf-av-robot ${avatar === `robot:${c.id}` ? 'on' : ''}`} onClick={() => setAvatar(`robot:${c.id}`)} aria-label={`Robot ${c.name}`}>
                      <CoachAvatar coach={c} size={42} />
                    </button>
                  ))}
                </div>
                <p className="pf-av-note">A true “AI cartoon of you” from a photo needs an image generator we haven’t added yet — a photo or a robot is the way for now.</p>
              </div>

              {/* Your coach */}
              <div className="card">
                <div className="ct"><i className="ti ti-mood-smile" />Your coach</div>
                <div className="prof-coach">
                  <CoachAvatar coach={coach} size={52} />
                  <div className="prof-coach-txt">
                    <div className="prof-coach-name">{coach.name}</div>
                    <div className="prof-coach-tag">{coach.tagline}</div>
                  </div>
                  <div className="prof-coach-btns">
                    <button className="bs btn-sm" onClick={() => setCoachPickerOpen(true)}>
                      <i className="ti ti-arrows-exchange" /> Change
                    </button>
                    <button className="bs btn-sm" onClick={() => setCoachTuneOpen(true)}>
                      <i className="ti ti-adjustments-horizontal" /> Tune
                    </button>
                  </div>
                </div>
                <RemindersToggle coachName={coach.name} className="prof-rem-toggle" />
              </div>

              {/* Care team */}
              <div className="card">
                <div className="ct"><i className="ti ti-stethoscope" />Care team</div>
                <div className={`prof-linkstate ${account?.physician_id ? 'linked' : ''}`}>
                  <i className={`ti ${account?.physician_id ? 'ti-circle-check' : 'ti-circle-dashed'}`} />
                  {account?.physician_id ? 'Linked to your physician' : 'Not linked to a physician yet'}
                </div>
                <div className="qr" style={{ marginTop: 10 }}>
                  <input type="email" placeholder="Physician's email" value={physEmail} onChange={(e) => setPhysEmail(e.target.value)} />
                  <button className="bs btn-sm" onClick={linkPhysician}>Link</button>
                </div>
                {physMsg && <div className="prof-meta" style={{ marginTop: 8 }}>{physMsg}</div>}
              </div>

              {/* Diagnosis */}
              <div className="card">
                <div className="ct"><i className="ti ti-clipboard-heart" />Diagnosis</div>
                {CLINICAL.map(([k, lbl]) => (
                  <label key={k} className="goal-field" style={{ marginBottom: 9 }}><span>{lbl}</span>
                    <input value={profile[k] || ''} onChange={(e) => update({ [k]: e.target.value })} placeholder="—" />
                  </label>
                ))}
                <label className="goal-field"><span>Dietary notes</span>
                  <input value={profile.dietary_notes || ''} onChange={(e) => update({ dietary_notes: e.target.value })} placeholder="Allergies, preferences…" />
                </label>
              </div>

              {/* Emergency & ER — feeds the Emergency tab's call buttons and
                  the summary a patient shows an ER team. */}
              <div className="card">
                <div className="ct"><i className="ti ti-urgent" />Emergency &amp; ER</div>
                <p className="prof-meta" style={{ marginTop: -2, marginBottom: 10 }}>
                  These power the call buttons and medical summary on your Emergency tab.
                  Leave a field blank and it shows as “not set” there — never as a guess.
                </p>
                {EMERGENCY.map(([k, lbl, type, ph]) => (
                  <label key={k} className="goal-field" style={{ marginBottom: 9 }}><span>{lbl}</span>
                    <input
                      type={type}
                      inputMode={type === 'tel' ? 'tel' : undefined}
                      value={profile[k] || ''}
                      onChange={(e) => update({ [k]: e.target.value })}
                      placeholder={ph}
                    />
                  </label>
                ))}
              </div>

              {/* Activity + body (no food goals — see GOALS above) */}
              <div className="card">
                <div className="ct"><i className="ti ti-target-arrow" />Activity &amp; body</div>
                <div className="goal-edit" style={{ margin: 0 }}>
                  {GOALS.map(([k, lbl]) => (
                    <label key={k} className="goal-field"><span>{lbl}</span>
                      <input type="number" min="0" value={profile[k] ?? ''} onChange={(e) => update({ [k]: parseFloat(e.target.value) || 0 })} />
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}

          <button className="bs prof-signout" onClick={signOut}><i className="ti ti-logout" /> Sign out</button>
        </div>

        {coachPickerOpen && <CoachPicker onClose={() => setCoachPickerOpen(false)} />}
        {coachTuneOpen && <CoachPersonalize onClose={() => setCoachTuneOpen(false)} />}
      </div>
    </div>
  );
}
