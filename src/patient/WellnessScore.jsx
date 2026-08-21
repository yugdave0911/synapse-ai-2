// src/patient/WellnessScore.jsx
// A patient-facing "how you're doing" score. The NUMBER is the exact same
// deterministic computeScore() the physician panel trusts (src/lib/score.js) —
// one source of truth — but presented warmly for a teen: friendly band language,
// a constructive component breakdown, and a single gentle focus area instead of
// the clinical triage flags the physician sees. Updates in real time as the
// patient logs (it's pure math over the rows Home already loaded).
import { useMemo } from 'react';
import { computeScore } from '../lib/score';
import { ScoreDial, Breakdown } from '../physician/parts';

// Tone → warm headline (never "at risk").
const HEAD = {
  good: 'You’re on a good track',
  warn: 'A gentle week',
  bad: 'Be kind to yourself',
};

// Lowest health component → one kind, actionable nudge.
const FOCUS = {
  sleep:    { msg: 'A steadier night’s sleep could help most.', tab: 'sleep',    cta: 'Log sleep' },
  mood:     { msg: 'Your mood has dipped — a calm moment may help.', tab: 'mind', cta: 'Try a calm minute' },
  energy:   { msg: 'Energy’s been low. Gentle days are allowed.', tab: 'mind',    cta: 'Try a calm minute' },
  activity: { msg: 'A little movement, at your pace, can lift things.', tab: 'exercise', cta: 'Log movement' },
  symptoms: { msg: 'Keep logging symptoms so your team can spot patterns.', tab: 'symptoms', cta: 'Log symptoms' },
};
const FOCUS_ORDER = ['sleep', 'mood', 'energy', 'activity', 'symptoms'];

export default function WellnessScore({ data, go }) {
  const s = useMemo(() => computeScore(data), [data]);
  const empty = s.daysLogged === 0;

  const trend = s.trend;
  const trendIcon = trend.dir === 'up' ? 'ti-trending-up' : trend.dir === 'down' ? 'ti-trending-down' : 'ti-minus';
  const trendText = trend.dir === 'up'
    ? `Up ${trend.delta} from last week`
    : trend.dir === 'down'
    ? `Down ${Math.abs(trend.delta)} from last week`
    : 'Holding steady';

  // Pick the lowest-scoring health component that has data.
  const focus = useMemo(() => {
    const avail = s.components.filter((c) => c.available && FOCUS[c.key]);
    if (!avail.length) return null;
    const low = avail.reduce((a, b) => (b.score < a.score ? b : a));
    return low.score >= 72 ? null : { ...FOCUS[low.key], key: low.key };
  }, [s]);

  if (empty) {
    return (
      <div className="card wscore-card">
        <div className="ct"><i className="ti ti-heart-rate-monitor" />How you’re doing</div>
        <div className="trend-empty" style={{ padding: '18px 6px' }}>
          <i className="ti ti-sparkles" />
          <b>Your score appears here</b>
          <span>Log a check-in and we’ll show how the week is trending.</span>
        </div>
        <button className="wscore-focus-cta" onClick={() => go && go('mood')}>
          <i className="ti ti-plus" /> Start today’s check-in
        </button>
      </div>
    );
  }

  return (
    <div className="card wscore-card">
      <div className="ct"><i className="ti ti-heart-rate-monitor" />How you’re doing</div>

      <div className="wscore-top">
        <ScoreDial score={s.score} band={s.band} size={104} stroke={9} />
        <div className="wscore-meta">
          <div className="wscore-head">{HEAD[s.band.tone]}</div>
          <div className="wscore-trend">
            <i className={`ti ${trendIcon}`} /> {trendText}
          </div>
          <div className="wscore-note">
            Based on your last {s.windowLen} days · logged {s.daysLogged}/{s.windowLen} days
          </div>
        </div>
      </div>

      <div className="wscore-brk">
        <Breakdown components={s.components} />
      </div>

      {focus && (
        <div className="wscore-focus">
          <div className="wscore-focus-msg"><i className="ti ti-bulb" />{focus.msg}</div>
          {focus.tab && (
            <button className="wscore-focus-cta" onClick={() => go && go(focus.tab)}>
              {focus.cta} <i className="ti ti-arrow-right" />
            </button>
          )}
        </div>
      )}
      {!focus && (
        <div className="wscore-focus">
          <div className="wscore-focus-msg"><i className="ti ti-confetti" />Everything’s looking balanced — lovely work.</div>
        </div>
      )}
    </div>
  );
}
