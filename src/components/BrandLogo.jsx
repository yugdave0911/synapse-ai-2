// src/components/BrandLogo.jsx — the SYNAPSE mark: a little synapse/neuron burst
// (central node + six radiating nodes) in the indigo→blue brand gradient.
export default function BrandLogo({ size = 32, className = '' }) {
  const cx = 24, cy = 24, R = 15;
  const tips = [0, 60, 120, 180, 240, 300].map((a) => {
    const r = (a * Math.PI) / 180;
    return [cx + R * Math.cos(r), cy + R * Math.sin(r)];
  });
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="SYNAPSE">
      <defs>
        <linearGradient id="brandlogo-g" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#6C5CE7" />
          <stop offset="1" stopColor="#4F8EF7" />
        </linearGradient>
      </defs>
      {tips.map(([x, y], i) => (
        <line key={`l${i}`} x1={cx} y1={cy} x2={x} y2={y} stroke="url(#brandlogo-g)" strokeWidth="3" strokeLinecap="round" />
      ))}
      {tips.map(([x, y], i) => (
        <circle key={`t${i}`} cx={x} cy={y} r="4" fill="url(#brandlogo-g)" />
      ))}
      <circle cx={cx} cy={cy} r="7.5" fill="url(#brandlogo-g)" />
      <circle cx={cx} cy={cy} r="3.2" fill="#fff" opacity="0.9" />
    </svg>
  );
}
