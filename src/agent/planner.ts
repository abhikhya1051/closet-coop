import { ITEMS } from '../data/items';
import { freshCloset } from '../game/closet';
import { closetAt, outfitIds, simulatePlan } from '../game/plan';
import { needsRainGear, scoreRules } from '../game/rules';
import type { Closet, Day, Item, Outfit, Slot } from '../game/types';
import { tasteScore } from './taste';
import type { AgentContext } from './types';

/** The weather Mika plans against: exact for today, the forecast for later days. */
export const plannedWeather = (d: Day, today: number) => (d.index === today ? d.weather : d.forecast);

/** Days in the same laundry cycle after `day` (stops at the next laundry day). */
function laterInCycle(days: Day[], day: number): Day[] {
  const out: Day[] = [];
  for (let d = day + 1; d < days.length && !days[d].isLaundryDay; d++) out.push(days[d]);
  return out;
}

/**
 * Items worth saving for later: smart tops/bottoms when a formal day is still
 * coming this cycle. Also anything the plan already gives a later day.
 */
function reservations(days: Day[], day: number, plan: Outfit[] | null): Map<string, string> {
  const res = new Map<string, string>();
  const later = laterInCycle(days, day);
  const formalLater = later.find((d) => d.occasion.formality[0] >= 3);
  if (formalLater && days[day].occasion.formality[0] < 3) {
    for (const i of ITEMS) if ((i.slot === 'top' || i.slot === 'bottom') && i.formality >= 3) res.set(i.id, `${formalLater.weekday}'s ${formalLater.occasion.label.toLowerCase()}`);
  }
  if (plan) for (const d of later) for (const id of outfitIds(plan[d.index] ?? {})) if (!res.has(id)) res.set(id, d.weekday);
  return res;
}

/** Best outfit for one day, given which clothes are clean then. Brute force; the closet is small. */
export function planDay(ctx: AgentContext, days: Day[], day: number, closet: Closet, plan: Outfit[] | null, yesterday?: Outfit): Outfit {
  const d = days[day];
  const weather = plannedWeather(d, ctx.day.index);
  const dayCtx: AgentContext = { ...ctx, day: { ...d, weather }, closet, yesterday };
  const reserved = reservations(days, day, plan);
  const [lo, hi] = d.occasion.formality;
  const usable = (s: Slot) =>
    ITEMS.filter((i) => i.slot === s && closet[i.id]?.condition !== 'dirty' && (s === 'accessory' || (i.formality >= lo - 1 && i.formality <= hi + 1)));
  const fallback = (s: Slot) => ITEMS.filter((i) => i.slot === s && closet[i.id]?.condition !== 'dirty');
  const pool = (s: Slot) => (usable(s).length ? usable(s) : fallback(s));
  const wTaste = new Map<string, number>();
  const taste = (i: Item) => {
    if (!wTaste.has(i.id)) wTaste.set(i.id, tasteScore(dayCtx, i) - (reserved.has(i.id) && (i.slot === 'top' || i.slot === 'bottom') ? 8 : 0));
    return wTaste.get(i.id)!;
  };
  const blind = freshCloset();
  let best: Outfit = {};
  let bestScore = -Infinity;
  for (const top of pool('top'))
    for (const bottom of pool('bottom'))
      for (const shoes of pool('shoes'))
        for (const outer of [undefined, ...pool('outer')])
          for (const accessory of [undefined, ...pool('accessory')]) {
            const o: Outfit = { top: top.id, bottom: bottom.id, shoes: shoes.id };
            if (outer) o.outer = outer.id;
            if (accessory) o.accessory = accessory.id;
            const s = scoreRules(o, dayCtx.day, blind).score + 1.5 * [top, bottom, shoes, outer, accessory].reduce((a, i) => a + (i ? taste(i) : 0), 0);
            if (s > bestScore) {
              bestScore = s;
              best = o;
            }
          }
  return best;
}

/** Plan every day from `from` to Sunday, walking the laundry forward as it goes. */
export function planWeekGreedy(ctx: AgentContext, days: Day[], from: number, closet: Closet): Outfit[] {
  const plan: Outfit[] = [];
  let c = closet;
  let prev: Outfit | undefined = ctx.yesterday;
  for (let d = from; d < days.length; d++) {
    c = closetAt(days, plan, closet, from, d);
    plan[d] = planDay(ctx, days, d, c, plan, prev);
    prev = plan[d];
  }
  return plan;
}

/** Re-plan any future day that now clashes with the laundry, earliest first. */
export function fixClashes(ctx: AgentContext, days: Day[], plan: Outfit[], closet: Closet, from: number): { day: number; outfit: Outfit }[] {
  const fixes: { day: number; outfit: Outfit }[] = [];
  const work = [...plan];
  for (let guard = 0; guard < days.length; guard++) {
    const clash = simulatePlan(days, work, closet, from)[0];
    if (!clash) break;
    const c = closetAt(days, work, closet, from, clash.day);
    const outfit = planDay(ctx, days, clash.day, c, work, work[clash.day - 1]);
    work[clash.day] = outfit;
    fixes.push({ day: clash.day, outfit });
  }
  return fixes;
}

/** A one-line Sunday-night strategy note, so the trace explains the plan. */
export function strategyNote(days: Day[], from: number): string {
  const formal = days.filter((d) => d.index >= from && d.occasion.formality[0] >= 3).map((d) => d.weekday);
  const wet = days.filter((d) => d.index >= from && needsRainGear(d.forecast)).map((d) => d.weekday);
  const parts = ['Thursday is laundry day, so Monday to Wednesday tops can each be worn once'];
  if (formal.length) parts.push(`smart pieces go to ${list(formal)}`);
  if (wet.length) parts.push(`rain gear for ${list(wet)}`);
  return parts.join('; ') + '.';
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
