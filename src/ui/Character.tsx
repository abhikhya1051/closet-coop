import type { ReactElement } from 'react';
import { getItem } from '../data/items';
import type { Item, Mood, Outfit } from '../game/types';

/**
 * Mika, drawn in the "Blend 1" style: big expressive head, compact fashion body.
 * Every clothing item is one SVG layer. Coordinates live in a 200x260 box.
 */

const SKIN = '#f6d2b5';
const SKIN_SHADE = '#e9b998';
const HAIR = '#4a3426';
const INK = '#2b2b2b';

export type Expression = Mood | 'thinking' | 'idle';

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + (amt < 0 ? c * amt : (255 - c) * amt))));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

// ---------- Item drawings ----------

const LONG_SLEEVES = (c: string) => (
  <>
    <polygon points="83,99 72,106 65,168 75,168 84,113" fill={c} />
    <polygon points="117,99 128,106 135,168 125,168 116,113" fill={c} />
  </>
);
const SHORT_SLEEVES = (c: string) => (
  <>
    <polygon points="83,99 72,106 69,124 79,125 84,111" fill={c} />
    <polygon points="117,99 128,106 131,124 121,125 116,111" fill={c} />
  </>
);
const TORSO = (c: string, wide = 0) => (
  <polygon points={`${84 - wide},98 ${116 + wide},98 ${115 + wide},153 ${85 - wide},153`} fill={c} />
);

function drawTop(item: Item): ReactElement {
  const c = item.color;
  const d = shade(c, -0.18);
  switch (item.shape) {
    case 'tank':
      return (
        <g>
          <polygon points="87,100 92,100 94,107 106,107 108,100 113,100 115,153 85,153" fill={c} />
        </g>
      );
    case 'tee_stripe':
      return (
        <g>
          {SHORT_SLEEVES(c)}
          {TORSO(c)}
          {[106, 115, 124, 133, 142].map((y) => (
            <rect key={y} x="85" y={y} width="30" height="3.5" fill="#22325a" />
          ))}
          <rect x="72" y="113" width="10" height="3" fill="#22325a" transform="rotate(8 77 114)" />
          <rect x="118" y="113" width="10" height="3" fill="#22325a" transform="rotate(-8 123 114)" />
        </g>
      );
    case 'shirt':
      return (
        <g>
          {LONG_SLEEVES(c)}
          {TORSO(c)}
          <polygon points="92,97 100,106 96,110" fill={shade(c, 0.4)} />
          <polygon points="108,97 100,106 104,110" fill={shade(c, 0.4)} />
          <line x1="100" y1="106" x2="100" y2="153" stroke={d} strokeWidth="1" />
          {[116, 128, 140].map((y) => <circle key={y} cx="102.5" cy={y} r="1.3" fill={d} />)}
          <rect x="64" y="162" width="11" height="5" fill={d} />
          <rect x="125" y="162" width="11" height="5" fill={d} />
        </g>
      );
    case 'blouse':
      return (
        <g>
          <polygon points="83,99 70,106 65,168 76,168 84,113" fill={c} />
          <polygon points="117,99 130,106 135,168 124,168 116,113" fill={c} />
          <polygon points="84,98 116,98 118,153 82,153" fill={c} />
          <polygon points="93,98 107,98 100,112" fill={SKIN} />
          <path d="M84 148 Q100 156 116 148" fill="none" stroke={d} strokeWidth="1" />
        </g>
      );
    case 'sweater':
      return (
        <g>
          <polygon points="82,99 70,106 63,166 76,166 84,114" fill={c} />
          <polygon points="118,99 130,106 137,166 124,166 116,114" fill={c} />
          {TORSO(c, 2)}
          <rect x="82" y="148" width="36" height="7" rx="2" fill={d} />
          <rect x="62" y="162" width="14" height="6" rx="2" fill={d} />
          <rect x="124" y="162" width="14" height="6" rx="2" fill={d} />
          <path d="M93 98 Q100 104 107 98" fill="none" stroke={d} strokeWidth="3" />
          {item.tags.includes('itchy') &&
            [110, 122, 134].map((y) => (
              <path key={y} d={`M88 ${y} l4 4 l4 -4 l4 4 l4 -4 l4 4 l4 -4 l4 4`} fill="none" stroke={d} strokeWidth="1.2" />
            ))}
        </g>
      );
    case 'hoodie':
      return (
        <g>
          <path d="M84 100 Q100 84 116 100 Z" fill={d} />
          <polygon points="82,99 70,106 63,166 76,166 84,114" fill={c} />
          <polygon points="118,99 130,106 137,166 124,166 116,114" fill={c} />
          {TORSO(c, 2)}
          <path d="M90 132 L110 132 L112 146 L88 146 Z" fill={d} />
          <line x1="96" y1="100" x2="95" y2="116" stroke="#f4f1ea" strokeWidth="1.3" />
          <line x1="104" y1="100" x2="105" y2="116" stroke="#f4f1ea" strokeWidth="1.3" />
          <rect x="82" y="149" width="36" height="6" rx="2" fill={d} />
        </g>
      );
    default: // tee
      return (
        <g>
          {SHORT_SLEEVES(c)}
          {TORSO(c)}
          <path d="M93 98 Q100 104 107 98" fill="none" stroke={d} strokeWidth="1.5" />
        </g>
      );
  }
}

function drawBottom(item: Item): ReactElement {
  const c = item.color;
  const d = shade(c, -0.2);
  switch (item.shape) {
    case 'shorts':
      return (
        <g>
          <polygon points="85,150 115,150 118,180 101,180 100,168 99,180 82,180" fill={c} />
          <line x1="84" y1="177" x2="99" y2="177" stroke={shade(c, 0.35)} strokeWidth="2" strokeDasharray="2 2" />
          <line x1="101" y1="177" x2="116" y2="177" stroke={shade(c, 0.35)} strokeWidth="2" strokeDasharray="2 2" />
        </g>
      );
    case 'skirt':
      return (
        <g>
          <polygon points="86,150 114,150 126,212 74,212" fill={c} />
          {[86, 94, 100, 106, 114].map((x, i) => (
            <line key={x} x1={90 + i * 5} y1="154" x2={x - (100 - x) * 0.3} y2="211" stroke={d} strokeWidth="0.9" />
          ))}
          <rect x="86" y="150" width="28" height="5" fill={d} />
        </g>
      );
    case 'leggings':
      return <polygon points="87,150 113,150 111,234 101,234 100,172 99,234 89,234" fill={c} />;
    case 'joggers':
      return (
        <g>
          <polygon points="85,150 115,150 114,226 101,226 100,170 99,226 86,226" fill={c} />
          <rect x="86" y="224" width="13" height="7" rx="2" fill={d} />
          <rect x="101" y="224" width="13" height="7" rx="2" fill={d} />
          <rect x="85" y="150" width="30" height="5" fill={d} />
          <line x1="98" y1="152" x2="96" y2="160" stroke="#f4f1ea" strokeWidth="1" />
          <line x1="102" y1="152" x2="104" y2="160" stroke="#f4f1ea" strokeWidth="1" />
        </g>
      );
    default: // trousers, jeans
      return (
        <g>
          <polygon points="85,150 115,150 116,234 101,234 100,170 99,234 84,234" fill={c} />
          <rect x="85" y="150" width="30" height="4" fill={d} />
          {item.id === 'jeans_blue' && (
            <>
              <path d="M88 156 Q92 162 97 157" fill="none" stroke="#e0b25a" strokeWidth="0.9" />
              <path d="M112 156 Q108 162 103 157" fill="none" stroke="#e0b25a" strokeWidth="0.9" />
            </>
          )}
          {item.id === 'trousers_black' && (
            <>
              <line x1="92" y1="158" x2="91" y2="233" stroke={shade(c, 0.25)} strokeWidth="0.8" />
              <line x1="108" y1="158" x2="109" y2="233" stroke={shade(c, 0.25)} strokeWidth="0.8" />
            </>
          )}
        </g>
      );
  }
}

function drawShoes(item: Item): ReactElement {
  const c = item.color;
  const d = shade(c, -0.25);
  switch (item.shape) {
    case 'sneakers':
      return (
        <g>
          <path d="M86 231 L99 231 L100 243 L80 243 Q80 236 86 231Z" fill={c} />
          <path d="M101 231 L114 231 Q120 236 120 243 L100 243Z" fill={c} />
          <rect x="80" y="241" width="20" height="3" rx="1" fill={item.id === 'trainers' ? '#f4f1ea' : '#cfcac0'} />
          <rect x="100" y="241" width="20" height="3" rx="1" fill={item.id === 'trainers' ? '#f4f1ea' : '#cfcac0'} />
          <line x1="88" y1="234" x2="96" y2="234" stroke={d} strokeWidth="1" />
          <line x1="104" y1="234" x2="112" y2="234" stroke={d} strokeWidth="1" />
        </g>
      );
    case 'loafers':
      return (
        <g>
          <path d="M87 235 L99 235 L100 243 L81 243 Q82 237 87 235Z" fill={c} />
          <path d="M101 235 L113 235 Q118 237 119 243 L100 243Z" fill={c} />
          <rect x="88" y="236" width="8" height="2" fill={shade(c, 0.4)} />
          <rect x="104" y="236" width="8" height="2" fill={shade(c, 0.4)} />
        </g>
      );
    case 'sandals':
      return (
        <g>
          <path d="M88 234 L99 234 L99 242 L83 242 Q83 237 88 234Z" fill={SKIN} />
          <path d="M101 234 L112 234 Q117 237 117 242 L101 242Z" fill={SKIN} />
          <rect x="82" y="242" width="18" height="2.5" rx="1" fill={d} />
          <rect x="100" y="242" width="18" height="2.5" rx="1" fill={d} />
          <line x1="86" y1="238" x2="99" y2="236" stroke={c} strokeWidth="2.5" />
          <line x1="101" y1="236" x2="114" y2="238" stroke={c} strokeWidth="2.5" />
        </g>
      );
    case 'rainboots':
      return (
        <g>
          <path d="M86 204 L100 204 L100 243 L80 243 Q80 236 86 234Z" fill={c} />
          <path d="M100 204 L114 204 L114 234 Q120 236 120 243 L100 243Z" fill={c} />
          <rect x="85" y="204" width="15" height="4" fill={d} />
          <rect x="100" y="204" width="15" height="4" fill={d} />
          <rect x="80" y="241" width="40" height="3" fill={d} />
        </g>
      );
    default: // boots
      return (
        <g>
          <path d="M87 220 L100 220 L100 243 L82 243 Q82 236 87 234Z" fill={c} />
          <path d="M100 220 L113 220 L113 234 Q118 236 118 243 L100 243Z" fill={c} />
          <rect x="82" y="241" width="36" height="3" fill={d} />
          {item.id === 'hiking_boots' && (
            <>
              <path d="M90 224 l6 2 M90 228 l6 2 M90 232 l6 2" stroke="#e0b25a" strokeWidth="1" />
              <path d="M104 224 l6 2 M104 228 l6 2 M104 232 l6 2" stroke="#e0b25a" strokeWidth="1" />
            </>
          )}
        </g>
      );
  }
}

function drawOuter(item: Item): ReactElement {
  const c = item.color;
  const d = shade(c, -0.2);
  const sleeves = (
    <>
      <polygon points="81,98 70,105 63,166 76,166 84,114" fill={c} />
      <polygon points="119,98 130,105 137,166 124,166 116,114" fill={c} />
    </>
  );
  switch (item.shape) {
    case 'puffer':
      return (
        <g>
          <polygon points="80,98 68,106 60,164 77,166 84,116" fill={c} />
          <polygon points="120,98 132,106 140,164 123,166 116,116" fill={c} />
          <rect x="78" y="95" width="44" height="74" rx="11" fill={c} />
          {[112, 128, 144, 158].map((y) => <line key={y} x1="80" y1={y} x2="120" y2={y} stroke={d} strokeWidth="1.5" />)}
          <line x1="100" y1="97" x2="100" y2="168" stroke={d} strokeWidth="1.2" />
          <rect x="86" y="91" width="28" height="9" rx="4" fill={d} />
        </g>
      );
    case 'blazer':
      return (
        <g>
          {sleeves}
          <polygon points="82,98 98,98 95,108 98,166 80,166" fill={c} />
          <polygon points="118,98 102,98 105,108 102,166 120,166" fill={c} />
          <polygon points="88,98 98,98 96,126" fill={d} />
          <polygon points="112,98 102,98 104,126" fill={d} />
          <circle cx="98" cy="140" r="1.6" fill={shade(c, 0.4)} />
          <rect x="84" y="148" width="9" height="2" fill={d} />
        </g>
      );
    case 'cardigan':
      return (
        <g>
          {sleeves}
          <polygon points="82,98 96,98 95,166 80,166" fill={c} />
          <polygon points="118,98 104,98 105,166 120,166" fill={c} />
          {[112, 126, 140, 154].map((y) => <circle key={y} cx="94" cy={y} r="1.5" fill={d} />)}
          <rect x="80" y="160" width="16" height="6" fill={d} />
          <rect x="104" y="160" width="16" height="6" fill={d} />
        </g>
      );
    case 'jacket': // denim jacket, cropped and open
      return (
        <g>
          {sleeves}
          <polygon points="82,98 96,98 95,152 80,152" fill={c} />
          <polygon points="118,98 104,98 105,152 120,152" fill={c} />
          <rect x="84" y="112" width="9" height="8" fill={d} />
          <rect x="107" y="112" width="9" height="8" fill={d} />
          <rect x="80" y="147" width="16" height="5" fill={d} />
          <rect x="104" y="147" width="16" height="5" fill={d} />
          <polygon points="86,98 96,98 92,110" fill={d} />
          <polygon points="114,98 104,98 108,110" fill={d} />
        </g>
      );
    case 'raincoat':
      return (
        <g>
          {sleeves}
          <polygon points="81,97 119,97 126,182 74,182" fill={c} />
          <line x1="100" y1="100" x2="100" y2="182" stroke={d} strokeWidth="1.2" />
          {[114, 132, 150, 168].map((y) => <rect key={y} x="102" y={y} width="5" height="2" rx="1" fill={d} />)}
          <path d="M86 97 Q100 108 114 97" fill="none" stroke={d} strokeWidth="3" />
          <rect x="80" y="150" width="11" height="10" fill={d} />
          <rect x="109" y="150" width="11" height="10" fill={d} />
        </g>
      );
    default: // trench
      return (
        <g>
          {sleeves}
          <polygon points="82,98 118,98 128,192 72,192" fill={c} />
          <line x1="100" y1="104" x2="100" y2="192" stroke={d} strokeWidth="1" />
          <polygon points="86,98 98,98 94,120" fill={d} />
          <polygon points="114,98 102,98 106,120" fill={d} />
          <rect x="76" y="140" width="48" height="5" fill={d} />
          <rect x="97" y="139" width="6" height="7" fill="none" stroke={shade(c, 0.4)} strokeWidth="1" />
          <rect x="64" y="154" width="12" height="4" fill={d} />
          <rect x="124" y="154" width="12" height="4" fill={d} />
        </g>
      );
  }
}

/** Accessories split into the layer they sit on: neck (under the head) or head/hand (on top). */
function drawAccessory(item: Item, layer: 'neck' | 'top'): ReactElement | null {
  const c = item.color;
  const d = shade(c, -0.2);
  if (layer === 'neck') {
    if (item.shape === 'scarf')
      return (
        <g>
          <rect x="85" y="92" width="30" height="10" rx="4" fill={c} />
          <rect x="105" y="98" width="8" height="34" rx="2" fill={c} />
          <rect x="105" y="128" width="8" height="5" fill={d} />
        </g>
      );
    if (item.shape === 'necklace')
      return (
        <g>
          {Array.from({ length: 9 }, (_, i) => {
            const t = (i / 8) * Math.PI;
            return <circle key={i} cx={100 - Math.cos(t) * 9} cy={99 + Math.sin(t) * 7} r="1.6" fill={c} stroke="#cfc6b6" strokeWidth="0.4" />;
          })}
        </g>
      );
    return null;
  }
  switch (item.shape) {
    case 'beanie':
      return (
        <g>
          <path d="M73 56 Q74 26 100 25 Q126 26 127 56 Z" fill={c} />
          <rect x="72" y="50" width="56" height="10" rx="4" fill={d} />
          <circle cx="100" cy="23" r="6" fill={d} />
        </g>
      );
    case 'sunhat':
      return (
        <g>
          <ellipse cx="100" cy="46" rx="46" ry="9" fill={c} />
          <path d="M78 46 Q78 22 100 22 Q122 22 122 46 Z" fill={c} />
          <rect x="78" y="38" width="44" height="6" fill="#b23a48" />
          <ellipse cx="100" cy="46" rx="46" ry="9" fill="none" stroke={d} strokeWidth="1" />
        </g>
      );
    case 'sunglasses':
      return (
        <g>
          <rect x="84" y="64" width="13" height="10" rx="4" fill={c} />
          <rect x="103" y="64" width="13" height="10" rx="4" fill={c} />
          <line x1="97" y1="68" x2="103" y2="68" stroke={c} strokeWidth="1.5" />
          <rect x="86" y="66" width="4" height="2" rx="1" fill="#ffffff55" />
          <rect x="105" y="66" width="4" height="2" rx="1" fill="#ffffff55" />
        </g>
      );
    case 'umbrella':
      return (
        <g>
          <line x1="160" y1="44" x2="131" y2="172" stroke="#5a4a3a" strokeWidth="2" />
          <path d="M131 172 q-1 6 -6 4" fill="none" stroke="#5a4a3a" strokeWidth="2" />
          <path d="M128 46 Q162 0 196 42 Q188 37 179 44 Q170 37 162 44 Q153 37 145 45 Q137 39 128 46Z" fill={c} />
          <line x1="162" y1="14" x2="163" y2="8" stroke="#5a4a3a" strokeWidth="2" />
        </g>
      );
    default:
      return null;
  }
}

// ---------- Face ----------

function Face({ expression }: { expression: Expression }) {
  const blush = (
    <>
      <ellipse cx="84" cy="80" rx="4.5" ry="2.6" fill="#f4a3a3" />
      <ellipse cx="116" cy="80" rx="4.5" ry="2.6" fill="#f4a3a3" />
    </>
  );
  const eye = (cx: number, dy = 0, ry = 5.5) => (
    <g key={cx}>
      <ellipse cx={cx} cy={71 + dy} rx="3.8" ry={ry} fill={INK} />
      <circle cx={cx + 1.3} cy={69 + dy} r="1.4" fill="#fff" />
    </g>
  );
  switch (expression) {
    case 'happy':
      return (
        <g>
          <path d="M87 72 Q91 66 95 72" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M105 72 Q109 66 113 72" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
          {blush}
          <path d="M93 82 Q100 91 107 82 Z" fill="#8a4a3a" />
          <path d="M96 86 Q100 89 104 86" fill="#e57d7d" />
        </g>
      );
    case 'unsure':
      return (
        <g>
          {eye(91)}
          {eye(109, 1, 4.5)}
          <path d="M86 61 L96 59" stroke={HAIR} strokeWidth="2" strokeLinecap="round" />
          <path d="M104 62 Q109 64 114 63" stroke={HAIR} strokeWidth="2" fill="none" strokeLinecap="round" />
          {blush}
          <path d="M94 86 Q98 83 101 86 T107 85" fill="none" stroke="#8a4a3a" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      );
    case 'nope':
      return (
        <g>
          {eye(91, 1, 4.5)}
          {eye(109, 1, 4.5)}
          <path d="M85 60 L96 64" stroke={HAIR} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M115 60 L104 64" stroke={HAIR} strokeWidth="2.4" strokeLinecap="round" />
          {blush}
          <path d="M94 88 Q100 82 106 88" fill="none" stroke="#8a4a3a" strokeWidth="2" strokeLinecap="round" />
          <path d="M120 66 l4 -3 M122 70 l5 -1" stroke="#c0473b" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      );
    case 'thinking':
      return (
        <g>
          <ellipse cx="91" cy="69" rx="3.8" ry="5.5" fill={INK} />
          <ellipse cx="109" cy="69" rx="3.8" ry="5.5" fill={INK} />
          <circle cx="92.5" cy="65.5" r="1.5" fill="#fff" />
          <circle cx="110.5" cy="65.5" r="1.5" fill="#fff" />
          {blush}
          <ellipse cx="102" cy="85" rx="2.6" ry="3" fill="#8a4a3a" />
        </g>
      );
    default:
      return (
        <g>
          {eye(91)}
          {eye(109)}
          {blush}
          <path d="M95 83 Q100 88 105 83" fill="none" stroke="#8a4a3a" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      );
  }
}

// ---------- Composition ----------

interface CharacterProps {
  outfit: Outfit;
  expression?: Expression;
  className?: string;
  title?: string;
}

export function Character({ outfit, expression = 'idle', className, title }: CharacterProps) {
  const item = (s: keyof Outfit) => (outfit[s] ? getItem(outfit[s]!) : undefined);
  const top = item('top'), bottom = item('bottom'), outer = item('outer'), shoes = item('shoes'), acc = item('accessory');
  const hasUmbrella = acc?.shape === 'umbrella';
  return (
    <svg viewBox="0 0 200 262" className={className} role="img" aria-label={title ?? 'Mika'}>
      <ellipse cx="100" cy="246" rx="44" ry="6" fill="#00000014" />
      {/* hair back */}
      <ellipse cx="100" cy="62" rx="33" ry="31" fill={HAIR} />
      <path d="M68 66 Q66 92 78 98 L84 70Z" fill={HAIR} />
      <path d="M132 66 Q134 92 122 98 L116 70Z" fill={HAIR} />
      {/* skin base */}
      <rect x="90" y="160" width="9.5" height="76" fill={SKIN} />
      <rect x="100.5" y="160" width="9.5" height="76" fill={SKIN} />
      <path d="M88 234 L99 234 L99 242 L83 242 Q83 237 88 234Z" fill={SKIN} />
      <path d="M101 234 L112 234 Q117 237 117 242 L101 242Z" fill={SKIN} />
      <polygon points="82,100 72,106 66,170 75,170 84,116" fill={SKIN} />
      <polygon points="118,100 128,106 134,170 125,170 116,116" fill={SKIN} />
      <rect x="95" y="86" width="10" height="14" fill={SKIN_SHADE} />
      {/* underwear default so nothing is ever missing */}
      {!bottom && <polygon points="86,150 114,150 115,166 86,166" fill="#d9d4cb" />}
      {!top && <polygon points="86,104 114,104 115,153 85,153" fill="#ece7de" />}
      {bottom && drawBottom(bottom)}
      {shoes && drawShoes(shoes)}
      {top && drawTop(top)}
      {outer && drawOuter(outer)}
      {acc && drawAccessory(acc, 'neck')}
      {/* hands */}
      <circle cx="70" cy="172" r="5.5" fill={SKIN} />
      <circle cx="130" cy="172" r="5.5" fill={SKIN} />
      {/* head */}
      <circle cx="100" cy="68" r="27" fill={SKIN} />
      <Face expression={expression} />
      <path d="M73 64 Q100 26 127 64 Q114 48 100 54 Q86 48 73 64Z" fill={HAIR} />
      {acc && drawAccessory(acc, 'top')}
      {hasUmbrella && <circle cx="130" cy="172" r="5.5" fill={SKIN} />}
    </svg>
  );
}

/** Small preview of one item, cropped from the same drawing code. */
const THUMB_BOX: Record<string, string> = {
  top: '58 88 84 84',
  bottom: '66 146 68 100',
  outer: '56 86 88 110',
  shoes: '76 200 48 48',
  scarf: '80 88 40 48',
  necklace: '86 92 28 20',
  beanie: '68 16 64 48',
  sunhat: '52 18 96 40',
  sunglasses: '80 58 40 22',
  umbrella: '120 4 80 172',
};

export function ItemThumb({ item }: { item: Item }) {
  const box = THUMB_BOX[item.slot === 'accessory' ? item.shape : item.slot];
  let body: ReactElement | null;
  if (item.slot === 'top') body = drawTop(item);
  else if (item.slot === 'bottom') body = drawBottom(item);
  else if (item.slot === 'outer') body = drawOuter(item);
  else if (item.slot === 'shoes') body = drawShoes(item);
  else body = drawAccessory(item, 'neck') ?? drawAccessory(item, 'top');
  return (
    <svg viewBox={box} className="thumb" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
      {body}
    </svg>
  );
}
