import { getItem } from '../data/items';
import type { Closet, Day, Item, Outfit, RuleCheck, RulesResult, Weather } from './types';
import { REQUIRED_SLOTS } from './types';

/** Total warmth an outfit should land in for this weather, inclusive. */
export function warmthTarget(w: Weather): [number, number] {
  let range: [number, number];
  if (w.tempC >= 26) range = [1, 4];
  else if (w.tempC >= 18) range = [3, 6];
  else if (w.tempC >= 10) range = [6, 9];
  else if (w.tempC >= 2) range = [9, 13];
  else range = [12, 17];
  if (w.windKph >= 30) range = [range[0] + 1, range[1] + 1];
  return range;
}

export function needsRainGear(w: Weather): boolean {
  return w.sky === 'rain' || w.sky === 'snow' || w.rainChance >= 60;
}

export function outfitItems(outfit: Outfit): Item[] {
  return Object.values(outfit)
    .filter((id): id is string => Boolean(id))
    .map(getItem);
}

export function totalWarmth(outfit: Outfit): number {
  return outfitItems(outfit).reduce((sum, i) => sum + i.warmth, 0);
}

function distanceFromRange(value: number, [lo, hi]: [number, number]): number {
  return value < lo ? lo - value : value > hi ? value - hi : 0;
}

/**
 * Deterministic scoring. These are the "hard" rules: anything a player could
 * argue with on taste belongs in the judge instead.
 */
export function scoreRules(outfit: Outfit, day: Day, closet: Closet): RulesResult {
  const items = outfitItems(outfit);
  const checks: RuleCheck[] = [];

  // 1. Complete outfit (20)
  const missing = REQUIRED_SLOTS.filter((s) => !outfit[s]);
  checks.push({
    id: 'complete',
    label: 'Complete outfit',
    passed: missing.length === 0,
    max: 20,
    points: Math.max(0, 20 - missing.length * 10),
    note: missing.length ? `Missing: ${missing.join(', ')}` : 'Top, bottom and shoes all there',
  });

  // 2. Warmth (25)
  const warmth = totalWarmth(outfit);
  const target = warmthTarget(day.weather);
  const off = distanceFromRange(warmth, target);
  const warmthPoints = Math.max(0, 25 - off * 6);
  checks.push({
    id: 'warmth',
    label: 'Right for the temperature',
    passed: off === 0,
    max: 25,
    points: warmthPoints,
    note:
      off === 0
        ? `Warmth ${warmth}, target ${target[0]}–${target[1]}`
        : warmth < target[0]
          ? `Too cold: warmth ${warmth}, needs ${target[0]}–${target[1]}`
          : `Too warm: warmth ${warmth}, needs ${target[0]}–${target[1]}`,
  });

  // 3. Rain protection (20)
  if (needsRainGear(day.weather)) {
    const cover = items.some((i) => i.waterproof && (i.slot === 'outer' || i.id === 'umbrella'));
    const feet = items.some((i) => i.waterproof && i.slot === 'shoes');
    const pts = (cover ? 12 : 0) + (feet ? 8 : 0);
    checks.push({
      id: 'rain',
      label: 'Rain protection',
      passed: cover && feet,
      max: 20,
      points: pts,
      note: [cover ? 'covered up top' : 'no rain cover', feet ? 'dry feet' : 'feet will get wet'].join(', '),
    });
  } else {
    checks.push({ id: 'rain', label: 'Rain protection', passed: true, max: 20, points: 20, note: 'No rain expected' });
  }

  // 4. Dress code (20)
  const [lo, hi] = day.occasion.formality;
  const core = items.filter((i) => i.slot !== 'accessory');
  const avg = core.length ? core.reduce((s, i) => s + i.formality, 0) / core.length : 0;
  const avgOff = distanceFromRange(avg, [lo, hi]);
  const outliers = core.filter((i) => distanceFromRange(i.formality, [lo, hi]) > 1.5);
  const codePoints = Math.max(0, Math.round(20 - avgOff * 8 - outliers.length * 3));
  checks.push({
    id: 'dress_code',
    label: 'Fits the dress code',
    passed: avgOff === 0 && outliers.length === 0,
    max: 20,
    points: codePoints,
    note:
      avgOff === 0 && outliers.length === 0
        ? `Formality ${avg.toFixed(1)} fits ${lo}–${hi}`
        : `Formality ${avg.toFixed(1)} vs ${lo}–${hi}` +
          (outliers.length ? `; out of place: ${outliers.map((i) => i.name).join(', ')}` : ''),
  });

  // 5. Clean clothes (15)
  const dirty = items.filter((i) => closet[i.id]?.condition === 'dirty');
  const worn = items.filter((i) => closet[i.id]?.condition === 'worn');
  checks.push({
    id: 'clean',
    label: 'Fresh and clean',
    passed: dirty.length === 0,
    max: 15,
    points: dirty.length ? 0 : Math.max(0, 15 - worn.length * 2),
    note: dirty.length
      ? `Dirty: ${dirty.map((i) => i.name).join(', ')}`
      : worn.length
        ? `Rewearing: ${worn.map((i) => i.name).join(', ')}`
        : 'Everything fresh',
  });

  const score = checks.reduce((s, c) => s + c.points, 0);
  return { score, checks };
}
