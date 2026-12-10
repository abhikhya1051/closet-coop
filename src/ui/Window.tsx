import type { Weather } from '../game/types';

/** The dressing-room window: shows today's sky so the weather reads at a glance. */
export function WeatherWindow({ weather }: { weather: Weather }) {
  const { sky, tempC } = weather;
  const skyColor =
    sky === 'sunny' ? (tempC >= 24 ? '#7cc8ff' : '#9ad4ff') : sky === 'snow' ? '#c9d6e8' : sky === 'rain' ? '#8a9bb3' : sky === 'windy' ? '#a9c7e6' : '#b5c4d6';
  const drops = Array.from({ length: 14 }, (_, i) => ({ x: 8 + ((i * 37) % 96), y: 10 + ((i * 53) % 90) }));
  return (
    <svg viewBox="0 0 120 130" className="window" aria-label={`Window: ${sky}, ${tempC}°C`} role="img">
      <rect x="4" y="4" width="112" height="122" rx="56" ry="56" fill="#fff" opacity="0.9" />
      <clipPath id="pane">
        <rect x="10" y="10" width="100" height="110" rx="50" ry="50" />
      </clipPath>
      <g clipPath="url(#pane)">
        <rect x="0" y="0" width="120" height="130" fill={skyColor} />
        {sky === 'sunny' && (
          <g className="sun">
            <circle cx="78" cy="42" r="15" fill="#ffd34d" />
            {Array.from({ length: 8 }, (_, i) => (
              <line key={i} x1="78" y1="20" x2="78" y2="14" stroke="#ffd34d" strokeWidth="3" strokeLinecap="round" transform={`rotate(${i * 45} 78 42)`} />
            ))}
          </g>
        )}
        {sky !== 'sunny' && (
          <g fill={sky === 'rain' ? '#e4e9f1' : '#fff'}>
            <ellipse cx="44" cy="44" rx="24" ry="13" />
            <ellipse cx="66" cy="38" rx="20" ry="15" />
            <ellipse cx="84" cy="48" rx="16" ry="10" />
          </g>
        )}
        {sky === 'rain' && drops.map((d, i) => <line key={i} className="drop" x1={d.x} y1={d.y + 40} x2={d.x - 3} y2={d.y + 48} stroke="#eaf2ff" strokeWidth="2" strokeLinecap="round" style={{ animationDelay: `${(i % 7) * 0.12}s` }} />)}
        {sky === 'snow' && drops.map((d, i) => <circle key={i} className="flake" cx={d.x} cy={d.y + 36} r="2.2" fill="#fff" style={{ animationDelay: `${(i % 7) * 0.25}s` }} />)}
        {sky === 'windy' && [70, 84, 98].map((y, i) => <path key={y} className="gust" d={`M14 ${y} q20 -8 40 0 t40 0`} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" style={{ animationDelay: `${i * 0.3}s` }} />)}
        <path d="M0 112 Q30 98 60 108 T120 104 L120 130 L0 130Z" fill={tempC <= 1 ? '#f4f7fb' : '#7fbf7a'} />
      </g>
      <line x1="60" y1="10" x2="60" y2="120" stroke="#fff" strokeWidth="4" />
      <line x1="10" y1="70" x2="110" y2="70" stroke="#fff" strokeWidth="4" />
    </svg>
  );
}
