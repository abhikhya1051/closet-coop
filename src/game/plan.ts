import { getItem } from '../data/items';
import { doLaundry, wearItems } from './closet';
import type { Closet, Day, Outfit, Revision, WeekPlan } from './types';
import { SLOTS } from './types';

export interface Conflict {
  day: number;
  itemId: string;
  /** Day the item was last worn before the conflict, if known. */
  lastWorn?: number;
}

export const outfitIds = (o: Outfit) => Object.values(o).filter(Boolean) as string[];
export const sameOutfit = (a: Outfit = {}, b: Outfit = {}) => SLOTS.every((s) => (a[s] ?? null) === (b[s] ?? null));

/**
 * Play the plan forward from `fromDay` and report any day that would need a
 * dirty item. `closet` is the closet at the start of `fromDay` (that day's
 * laundry, if any, already done).
 */
export function simulatePlan(days: Day[], plan: Outfit[], closet: Closet, fromDay: number): Conflict[] {
  let c = closet;
  const lastWorn: Record<string, number> = {};
  const conflicts: Conflict[] = [];
  for (let d = fromDay; d < days.length; d++) {
    if (d > fromDay && days[d].isLaundryDay) c = doLaundry(c);
    const ids = outfitIds(plan[d] ?? {});
    for (const id of ids) if (c[id]?.condition === 'dirty') conflicts.push({ day: d, itemId: id, lastWorn: lastWorn[id] });
    c = wearItems(c, ids);
    for (const id of ids) lastWorn[id] = d;
  }
  return conflicts;
}

/** The closet as it would be at the start of `day`, if the plan is followed from `fromDay`. */
export function closetAt(days: Day[], plan: Outfit[], closet: Closet, fromDay: number, day: number): Closet {
  let c = closet;
  for (let d = fromDay; d < day; d++) {
    if (d > fromDay && days[d].isLaundryDay) c = doLaundry(c);
    c = wearItems(c, outfitIds(plan[d] ?? {}));
  }
  if (day > fromDay && days[day].isLaundryDay) c = doLaundry(c);
  return c;
}

export function describeConflict(days: Day[], c: Conflict): string {
  const name = getItem(c.itemId).name;
  const when = c.lastWorn != null ? ` (worn ${days[c.lastWorn].weekday})` : ' (already in the laundry)';
  return `${days[c.day].weekday}: ${name} would be dirty${when}`;
}

/** "navy blazer → camel trench, + umbrella" */
export function describeChange(before: Outfit, after: Outfit): string {
  const parts: string[] = [];
  for (const s of SLOTS) {
    const a = before[s], b = after[s];
    if (a === b) continue;
    if (a && b) parts.push(`${getItem(a).name.toLowerCase()} → ${getItem(b).name.toLowerCase()}`);
    else if (b) parts.push(`+ ${getItem(b).name.toLowerCase()}`);
    else if (a) parts.push(`− ${getItem(a).name.toLowerCase()}`);
  }
  return parts.join(', ') || 'no change';
}

export function withRevision(plan: WeekPlan, rev: Omit<Revision, 'before'>): WeekPlan {
  const before = plan.days[rev.day] ?? {};
  if (sameOutfit(before, rev.after)) return plan;
  const days = [...plan.days];
  days[rev.day] = { ...rev.after };
  return { ...plan, days, revisions: [...plan.revisions, { ...rev, before }] };
}
