import { getItem } from '../data/items';
import { outfitItems } from '../game/rules';
import type { Item, JudgeResult, Outfit } from '../game/types';
import type { AgentContext } from './types';

const NEUTRALS = new Set([
  'white', 'black', 'grey', 'navy', 'camel', 'oatmeal', 'cream', 'denim blue', 'light denim', 'brown',
  'dark brown', 'charcoal', 'tan', 'pearl', 'slate', 'straw', 'navy stripe', 'light blue',
]);

export const isAccent = (i: Item) => !NEUTRALS.has(i.colorName);

/** Summer pieces on a cold or grey day, an umbrella when it's dry, a jacket in the heat. */
export function offSeason(ctx: AgentContext, item: Item): boolean {
  const w = ctx.day.weather;
  if (item.tags.includes('summer') && (w.tempC < 16 || w.sky === 'rain' || w.sky === 'snow')) return true;
  if (item.id === 'umbrella' && w.rainChance < 40) return true;
  if (item.slot === 'outer' && w.tempC >= 24 && w.rainChance < 40) return true;
  return false;
}

/** How much the character likes an item today. Roughly -8..+6. */
export function tasteScore(ctx: AgentContext, item: Item): number {
  const p = ctx.persona;
  const o = ctx.day.occasion;
  let s = 0;
  if (p.lovesColors.includes(item.colorName)) s += 2;
  if (p.hatesColors.includes(item.colorName)) s -= 3;
  s += item.tags.filter((t) => p.lovesTags.includes(t)).length;
  if (item.tags.includes('itchy')) s -= 4;
  s += item.tags.filter((t) => o.likes.includes(t)).length * 1.5;
  s -= item.tags.filter((t) => o.avoids.includes(t)).length * 3;
  if (ctx.yesterday && Object.values(ctx.yesterday).includes(item.id) && item.slot !== 'shoes') s -= 3;
  s -= (ctx.memory.vetoed[item.id] ?? 0) * 2;
  s += (ctx.memory.playerPicks[item.id] ?? 0) * 1.5;
  if (ctx.closet[item.id]?.condition === 'worn') s -= 0.5;
  if (offSeason(ctx, item)) s -= 4;
  // Rules only check the outfit's average formality; taste wants every piece to fit.
  if (item.slot !== 'accessory') s -= Math.max(0, o.formality[0] - item.formality, item.formality - o.formality[1]) * 2;
  return s;
}

/** Rule-free style judge used in mock mode, and as a fallback when the LLM judge fails. */
export function mockJudge(ctx: AgentContext, outfit: Outfit): JudgeResult {
  const items = outfitItems(outfit);
  const o = ctx.day.occasion;
  let score = 70;
  const notes: string[] = [];

  const fits = items.filter((i) => i.tags.some((t) => o.likes.includes(t)));
  const clashes = items.filter((i) => i.tags.some((t) => o.avoids.includes(t)));
  score += Math.min(fits.length * 4, 16);
  score -= clashes.length * 8;
  if (clashes.length) notes.push(`${clashes[0].name} at a ${o.label.toLowerCase()} is a stretch`);
  else if (fits.length >= 2) notes.push(`the vibe is right for a ${o.label.toLowerCase()}`);

  const accents = [...new Set(items.filter(isAccent).map((i) => i.colorName))];
  if (accents.length === 1) {
    score += 6;
    notes.push(`the ${accents[0]} adds a nice pop of color`);
  } else if (accents.length > 2) {
    score -= 8;
    notes.push(`${accents.length} bright colors are competing for attention`);
  } else if (accents.length === 0) {
    notes.push('a safe, all-neutral palette');
  }

  const loved = items.filter((i) => ctx.persona.lovesColors.includes(i.colorName));
  const hated = items.filter((i) => ctx.persona.hatesColors.includes(i.colorName));
  score += loved.length * 3 - hated.length * 6;
  if (hated.length) notes.push(`${ctx.persona.name} looks a bit glum in ${hated[0].colorName}`);

  if (items.some((i) => i.tags.includes('itchy'))) {
    score -= 6;
    notes.push(`${ctx.persona.name} is scratching at that wool`);
  }

  const odd = items.find((i) => offSeason(ctx, i));
  if (odd) {
    score -= 8;
    if (!clashes.includes(odd)) notes.push(`${odd.name} in this weather is a bold choice`);
  }

  const repeats = ctx.yesterday
    ? items.filter((i) => i.slot !== 'shoes' && Object.values(ctx.yesterday!).includes(i.id))
    : [];
  if (repeats.length) {
    score -= repeats.length * 5;
    notes.push(`${repeats[0].name} again, straight after yesterday`);
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const critique = notes.length
    ? notes.slice(0, 2).map((n) => capitalize(n) + '.').join(' ')
    : 'Clean and simple. Nothing to fault, nothing that sings.';
  return { score, critique };
}

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const nameOf = (id: string) => getItem(id).name;
