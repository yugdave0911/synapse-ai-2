// src/components/CoachAvatar.jsx — the Coach as a cute little robot mascot.
// One friendly design, personalised per coach (head colour, glowing-visor
// expression, antenna glow) so all ten personalities stay distinct. Rounder,
// glossier, big-eyed — a proper "app mascot" robot. Self-contained SVG.
import { coachById, DEFAULT_COACH } from '../patient/data/coaches';

const VISOR = '#241F3D';

function Face({ style, mouth, glow }) {
  const L = 19.2, R = 28.8, Y = 24;
  const eye = (cx) => (
    <g key={`e${cx}`}>
      <circle cx={cx} cy={Y} r="2.7" fill={glow} />
      <circle cx={cx - 0.9} cy={Y - 0.9} r="0.9" fill="#fff" opacity="0.9" />
    </g>
  );
  const arc = (cx) => <path key={`a${cx}`} d={`M${cx - 2.8} ${Y + 0.6} Q${cx} ${Y - 2.8} ${cx + 2.8} ${Y + 0.6}`} stroke={glow} strokeWidth="2.1" strokeLinecap="round" fill="none" />;
  const bar = (cx) => <rect key={`b${cx}`} x={cx - 2.5} y={Y - 1} width="5" height="2" rx="1" fill={glow} />;

  let eyes;
  switch (style) {
    case 'happy': eyes = [arc(L), arc(R)]; break;
    case 'wink': eyes = [eye(L), arc(R)]; break;
    case 'calm': eyes = [bar(L), bar(R)]; break;
    case 'sparkle': eyes = [eye(L), eye(R), <path key="sp" d="M34.8 19.4l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z" fill={glow} />]; break;
    default: eyes = [eye(L), eye(R)];
  }
  const m = mouth === 'grin' ? 'M19.6 29.4 Q24 33.2 28.4 29.4'
    : mouth === 'small' ? 'M21.4 30 Q24 31.6 26.6 30'
    : 'M20.4 29.8 Q24 32.2 27.6 29.8';
  return (
    <>
      {eyes}
      <path d={m} stroke={glow} strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.95" />
    </>
  );
}

export default function CoachAvatar({ size = 40, coach, coachId, className = '' }) {
  const c = coach || coachById(coachId || DEFAULT_COACH);
  const gid = `rob-${c.id}`;
  const [h1, h2] = c.disc;
  const glow = c.accent;
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label={`Coach ${c.name}`}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={h1} />
          <stop offset="1" stopColor={h2} />
        </linearGradient>
        <radialGradient id={`${gid}-g`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor={glow} stopOpacity="0.9" />
          <stop offset="1" stopColor={glow} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* antenna + glow */}
      <circle cx="24" cy="4.6" r="6.5" fill={`url(#${gid}-g)`} />
      <line x1="24" y1="11" x2="24" y2="5.5" stroke={h2} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="24" cy="4.4" r="3.1" fill={glow} />

      {/* shoulders peek */}
      <rect x="12" y="38" width="24" height="8" rx="5" fill={h2} />
      {/* ears */}
      <rect x="3.5" y="20.5" width="5.5" height="11" rx="2.75" fill={h2} />
      <rect x="39" y="20.5" width="5.5" height="11" rx="2.75" fill={h2} />

      {/* head */}
      <rect x="7" y="10" width="34" height="31" rx="14" fill={`url(#${gid})`} />
      {/* gloss */}
      <ellipse cx="19" cy="16.5" rx="10" ry="4.5" fill="#fff" opacity="0.18" />

      {/* cheeks */}
      <circle cx="14.5" cy="30" r="2.3" fill={glow} opacity="0.32" />
      <circle cx="33.5" cy="30" r="2.3" fill={glow} opacity="0.32" />

      {/* visor + face */}
      <rect x="12" y="16.5" width="24" height="17" rx="9" fill={VISOR} />
      <Face style={c.eyes} mouth={c.mouth} glow={glow} />
    </svg>
  );
}
