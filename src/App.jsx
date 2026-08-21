// src/App.jsx — SYNAPSE shell.
//
// The app is centered on TRANSITION & EDUCATION, so those surfaces (Roadmap,
// Readiness, Learn) are featured on the Home hub. All navigation lives in a
// left side drawer (hamburger), grouped by purpose; the daily-tracking and
// care tabs sit there rather than crowding the home screen. Coach is a floating
// chat widget (CoachWidget), not a tab.

import { useEffect, useRef, useState } from 'react';
import { useAuth } from './lib/auth';
import { isSupabaseConfigured } from './lib/supabase';
import Auth from './patient/Auth';
import Profile from './patient/Profile';
import Home from './patient/Home';
import Symptoms from './patient/Symptoms';
import Calendar from './patient/Calendar';
import Education from './patient/Education';
import Emergency from './patient/Emergency';
import Nutrition from './patient/Nutrition';
import Exercise from './patient/Exercise';
import CoachWidget from './patient/CoachWidget';
import CoachAvatar from './components/CoachAvatar';
import BrandLogo from './components/BrandLogo';
import UserAvatar from './components/UserAvatar';
import CoachIntro from './patient/CoachIntro';
import { useCoach, hasChosenCoach } from './lib/coach';
import Sleep from './patient/Sleep';
import Mood from './patient/Mood';
import Roadmap from './patient/Roadmap';
import Readiness from './patient/Readiness';
import Energy from './patient/Energy';
import Mind from './patient/Mind';
import AskDoctor from './patient/AskDoctor';
import PhysicianApp from './physician/PhysicianApp';
import { ReminderBell, ReminderBanner, fromEvents } from './components/Reminders';
import { useRows } from './lib/store';
import { eventsDefault } from './patient/data/medical';

// Phone/tablet bottom navigation — thumb-reachable, ≤5 items (the platform
// convention these reference apps use). The centre slot is the Coach, elevated
// as the visual anchor. Everything not on the bar lives one tap away under
// "More" (which opens the full grouped drawer) and, for the daily trackers, on
// the Home check-in chips. Desktop keeps the permanent sidebar instead.
const BOTTOM_NAV = ['home', 'roadmap', 'coach', 'education', 'more'];
const BOTTOM_META = {
  home:      { label: 'Home',    icon: 'ti-home' },
  roadmap:   { label: 'Roadmap', icon: 'ti-route' },
  education: { label: 'Learn',   icon: 'ti-school' },
  more:      { label: 'More',    icon: 'ti-dots' },
};

const TABS = {
  home:      { label: 'Home',      icon: 'ti-home',            Comp: Home },
  roadmap:   { label: 'Roadmap',   icon: 'ti-route',           Comp: Roadmap },
  readiness: { label: 'Readiness', icon: 'ti-clipboard-check', Comp: Readiness },
  education: { label: 'Learn',     icon: 'ti-school',          Comp: Education },
  nutrition: { label: 'Nutrition', icon: 'ti-salad',           Comp: Nutrition },
  exercise:  { label: 'Exercise',  icon: 'ti-run',             Comp: Exercise },
  symptoms:  { label: 'Symptoms',  icon: 'ti-activity',        Comp: Symptoms },
  sleep:     { label: 'Sleep',     icon: 'ti-moon',            Comp: Sleep },
  mood:      { label: 'Mood',      icon: 'ti-mood-smile',      Comp: Mood },
  energy:    { label: 'Energy',    icon: 'ti-bolt',            Comp: Energy },
  mind:      { label: 'Calm',      icon: 'ti-yoga',            Comp: Mind },
  calendar:  { label: 'Calendar',  icon: 'ti-calendar',        Comp: Calendar },
  askdoctor: { label: 'Ask your doctor', icon: 'ti-message-question', Comp: AskDoctor },
  emergency: { label: 'Emergency', icon: 'ti-urgent',          Comp: Emergency },
};

// Drawer navigation, grouped by purpose.
// Daily tracking leads: it's what someone opens the app for most days, so it
// gets the shortest reach. Transition & learning is the long game and sits below.
const GROUPS = [
  { title: null, items: ['home'] },
  { title: 'Daily tracking', items: ['exercise', 'nutrition', 'mood', 'energy', 'mind', 'sleep', 'symptoms'] },
  { title: 'Transition & learning', items: ['roadmap', 'readiness', 'education'] },
  { title: 'Care', items: ['calendar', 'askdoctor', 'emergency'] },
];

function initials(s) {
  if (!s) return 'U';
  const p = s.trim().split(/\s+/);
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase() || s[0].toUpperCase();
}

// `/?view=physician` opens the physician panel demo — a self-contained preview
// with sample patients, reachable without a physician account so the feature can
// be shown on the live URL. A real physician (profile.role) gets the live view.
function wantsPhysicianDemo() {
  try {
    return new URLSearchParams(window.location.search).get('view') === 'physician';
  } catch {
    return false;
  }
}

// Deep link from the installed app's shortcuts (manifest.webmanifest) —
// e.g. long-press the icon → "Emergency" opens /?tab=emergency.
function initialTab() {
  try {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t && (TABS[t] || t === 'coach')) return t;
  } catch { /* ignore */ }
  return 'home';
}

// Track a CSS media query from JS. Used to swap the slide-over drawer for a
// permanent sidebar on laptops — on a wide screen, hiding navigation behind a
// hamburger wastes the space and costs a tap on every move.
function useMediaQuery(query) {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const sync = () => setMatches(mq.matches);
    sync();
    // `change` alone is not dependable everywhere — some engines skip it for
    // programmatic viewport changes, and iPad rotation is inconsistent. Pairing
    // it with resize/orientationchange makes the breakpoint reliable; `sync`
    // only ever sets a boolean, so extra calls are free.
    mq.addEventListener('change', sync);
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    return () => {
      mq.removeEventListener('change', sync);
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
    };
  }, [query]);
  return matches;
}

export default function App() {
  const { user, profile, role, loading } = useAuth();
  const { coach } = useCoach();
  const physicianDemo = wantsPhysicianDemo();
  const start = initialTab();
  const [active, setActive] = useState(start === 'coach' ? 'home' : start);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(start === 'coach');
  const [introDismissed, setIntroDismissed] = useState(false);
  const drawerRef = useRef(null);
  const menuBtnRef = useRef(null);
  const desktop = useMediaQuery('(min-width: 1024px)');

  // Calendar events, loaded here too so the header bell / banner can remind
  // about upcoming appointments from any tab.
  const { rows: events } = useRows('events', 'events', eventsDefault);
  const reminderItems = fromEvents(events || []);

  const Current = (TABS[active] || TABS.home).Comp;

  // Drawer: close on Escape, move focus in on open, and return focus to the
  // menu button on close so keyboard/screen-reader users don't get dropped.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e) => e.key === 'Escape' && setDrawerOpen(false);
    window.addEventListener('keydown', onKey);
    const t = setTimeout(() => drawerRef.current?.querySelector('button')?.focus(), 30);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearTimeout(t);
      menuBtnRef.current?.focus();
    };
  }, [drawerOpen]);

  // Growing into the desktop breakpoint reveals the permanent sidebar, so a
  // drawer left open would be a duplicate of it.
  useEffect(() => {
    if (desktop) setDrawerOpen(false);
  }, [desktop]);

  // Physician panel demo — self-contained, no login required, so it can be shown
  // on the live URL. Checked before the auth gate for exactly that reason.
  if (physicianDemo) {
    return <PhysicianApp demo />;
  }

  // Auth gate (all hooks above run first; only when Supabase is configured —
  // offline runs without login).
  if (isSupabaseConfigured && loading) {
    return <div className="auth"><div className="auth-card auth-loading">Loading…</div></div>;
  }
  if (isSupabaseConfigured && !user) {
    return <Auth />;
  }

  // A signed-in physician gets the panel backed by their real linked patients.
  if (role === 'physician') {
    return <PhysicianApp />;
  }

  const who = profile?.full_name || user?.email || '';
  const go = (key) => {
    if (key === 'coach') { setCoachOpen(true); return; } // coach is the floating widget
    setActive(key);
    setDrawerOpen(false);
  };

  // "More" is highlighted whenever the current screen isn't a top-level bar item.
  const moreActive = !['home', 'roadmap', 'education'].includes(active);

  // One nav list, rendered either inside the slide-over drawer (phone/tablet)
  // or as the permanent sidebar (laptop).
  const navList = (
    <nav className="drawer-nav">
      {GROUPS.map((g, gi) => (
        <div className="drawer-group" key={gi}>
          {g.title && <div className="drawer-group-t">{g.title}</div>}
          {g.items.map((key) => (
            <button
              key={key}
              className={`drawer-row ${active === key ? 'active' : ''}`}
              onClick={() => go(key)}
              aria-current={active === key ? 'page' : undefined}
            >
              <i className={`ti ${TABS[key].icon}`} />
              <span>{TABS[key].label}</span>
              {active === key && <i className="chk ti ti-check" />}
            </button>
          ))}
        </div>
      ))}
    </nav>
  );

  return (
    <div className={`app ${desktop ? 'app--wide' : ''}`}>
      {desktop && (
        <aside className="drawer drawer--static" aria-label="Navigation">
          <div className="drawer-head">
            <span className="brand-mark"><BrandLogo size={32} /></span>
            <div className="drawer-head-txt">
              <div className="brand-name">SYNAPSE</div>
              <div className="brand-sub">{who || 'Welcome'}</div>
            </div>
          </div>
          {navList}
        </aside>
      )}

      <div className="app-main">
      <div className="hdr">
        {desktop ? (
          /* The sidebar already brands the app; the header earns its space by
             naming the screen you're on. */
          <h1 className="hdr-title">
            <i className={`ti ${(TABS[active] || TABS.home).icon}`} />
            {(TABS[active] || TABS.home).label}
          </h1>
        ) : (
          <button className="brand brand-btn" onClick={() => go('home')} aria-label="Home">
            <span className="brand-mark"><BrandLogo size={30} /></span>
            <div>
              <div className="brand-name">SYNAPSE</div>
              <div className="brand-sub">Your journey. Your health. Your future.</div>
            </div>
          </button>
        )}
        <div className="hdr-actions">
          <ReminderBell items={reminderItems} />
          {/* Emergency stays one tap from every screen — safety for a relapse-risk
              audience — kept subtle to match the clean header. */}
          <button
            className={`hdr-sos ${active === 'emergency' ? 'on' : ''}`}
            onClick={() => go('emergency')}
            aria-label="Emergency contacts and relapse steps"
            title="Emergency"
          >
            <i className="ti ti-urgent" />
          </button>
          <button className="avatar" title={who || 'Profile'} onClick={() => setProfileOpen(true)} aria-label="Profile"><UserAvatar size={40} initials={initials(who)} /></button>
        </div>
      </div>

      <div className="con">
        <ReminderBanner items={reminderItems} />
        <div className="screen" key={active}>
          <Current go={go} openProfile={() => setProfileOpen(true)} />
        </div>
      </div>

      {!desktop && (
        <nav className="tabbar" aria-label="Primary">
          {BOTTOM_NAV.map((key) => {
            if (key === 'coach') {
              return (
                <button
                  key="coach"
                  className={`tabbar-center ${coachOpen ? 'on' : ''}`}
                  onClick={() => setCoachOpen(true)}
                  aria-label="Ask your coach"
                >
                  <CoachAvatar coach={coach} size={34} />
                </button>
              );
            }
            const m = BOTTOM_META[key];
            const on = key === 'more' ? moreActive : active === key;
            const onClick = key === 'more' ? () => setDrawerOpen(true) : () => go(key);
            return (
              <button
                key={key}
                ref={key === 'more' ? menuBtnRef : undefined}
                className={`tabbar-item ${on ? 'on' : ''}`}
                onClick={onClick}
                aria-current={on && key !== 'more' ? 'page' : undefined}
                aria-haspopup={key === 'more' ? 'menu' : undefined}
              >
                <i className={`ti ${m.icon}`} />
                <span>{m.label}</span>
              </button>
            );
          })}
        </nav>
      )}
      </div>

      {profileOpen && <Profile onClose={() => setProfileOpen(false)} />}

      <CoachWidget open={coachOpen} setOpen={setCoachOpen} />

      {/* First run: introduce the coaches before anything else. Patients only —
          a physician never reaches this render path. */}
      {!hasChosenCoach() && !introDismissed && (
        <CoachIntro onDone={() => setIntroDismissed(true)} />
      )}

      {drawerOpen && (
        <div className="drawer-overlay" onClick={() => setDrawerOpen(false)}>
          <aside
            className="drawer"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="drawer-head">
              <span className="brand-mark"><i className="ti ti-brain" /></span>
              <div className="drawer-head-txt">
                <div className="brand-name">SYNAPSE</div>
                <div className="brand-sub">{who || 'Welcome'}</div>
              </div>
              <button className="drawer-x" onClick={() => setDrawerOpen(false)} aria-label="Close"><i className="ti ti-x" /></button>
            </div>

            {navList}
          </aside>
        </div>
      )}
    </div>
  );
}
