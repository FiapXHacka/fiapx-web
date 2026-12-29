type Rgb = [number, number, number];

const mix = (stops: Rgb[], t: number) => {
  const at = Math.min(t, 0.9999) * (stops.length - 1);
  const i = Math.floor(at);
  const [a, b] = [stops[i]!, stops[i + 1]!];
  return `rgb(${a.map((c, k) => Math.round(c + (b[k]! - c) * (at - i))).join(' ')})`;
};

const SKY: Rgb[] = [[247, 178, 140], [150, 205, 226], [120, 190, 222], [240, 142, 98], [58, 52, 92]];
const FAR: Rgb[] = [[148, 122, 128], [108, 156, 150], [92, 148, 138], [140, 92, 96], [44, 44, 74]];
const NEAR: Rgb[] = [[70, 84, 80], [46, 108, 84], [40, 102, 78], [70, 62, 66], [24, 30, 48]];

/** One moment of a day on the road, from dawn (t = 0) to dusk (t = 1). */
export function Scene({ t }: { t: number }) {
  const night = t > 0.8;
  return (
    <svg viewBox="0 0 160 90" className="scene" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="160" height="90" fill={mix(SKY, t)} />
      <circle cx={14 + t * 132} cy={62 - Math.sin(Math.PI * t) * 46} r="8" fill={night ? '#ffd9b0' : '#fff3cf'} />
      <path d="M0 58 L26 38 L48 54 L78 30 L108 55 L132 42 L160 58 V90 H0Z" fill={mix(FAR, t)} />
      <path d="M0 68 Q40 56 82 66 T160 62 V90 H0Z" fill={mix(NEAR, t)} />
      <rect y="78" width="160" height="12" fill="#23282b" />
      <path d="M0 84 H160" stroke="#d8d4c4" strokeWidth="0.8" strokeDasharray="7 6" />
      <g transform={`translate(${6 + t * 118} 65)`}>
        <path d="M0 2 Q0 0 2 0 H20 L27 7 V14 H0Z" fill="#f4f1e8" />
        <path d="M0 8 H27 V14 H0Z" fill="#ed145b" />
        <path d="M19 2 L24.5 7 H19Z M3 2 H9 V7 H3Z M11 2 H17 V7 H11Z" fill="#2b3a42" />
        <circle cx="6" cy="14" r="3" fill="#15191b" />
        <circle cx="21" cy="14" r="3" fill="#15191b" />
        {night && <path d="M27 10 L48 6 V15 L27 12Z" fill="#ffe9a8" opacity="0.55" />}
      </g>
    </svg>
  );
}
