import { ITEMS, getItem } from '../data/items';
import type { Closet, Slot } from './types';

/** How many wears before an item in this slot needs washing. */
export const WEARS_UNTIL_DIRTY: Record<Slot, number> = {
  top: 1,
  bottom: 3,
  outer: 5,
  shoes: Infinity,
  accessory: Infinity,
};

export function freshCloset(): Closet {
  return Object.fromEntries(ITEMS.map((i) => [i.id, { condition: 'clean' as const, wears: 0 }]));
}

export function wearItems(closet: Closet, itemIds: string[]): Closet {
  const next: Closet = { ...closet };
  for (const id of itemIds) {
    const limit = WEARS_UNTIL_DIRTY[getItem(id).slot];
    const wears = (next[id]?.wears ?? 0) + 1;
    next[id] = { wears, condition: wears >= limit ? 'dirty' : 'worn' };
  }
  return next;
}

export function doLaundry(closet: Closet): Closet {
  return Object.fromEntries(Object.keys(closet).map((id) => [id, { condition: 'clean' as const, wears: 0 }]));
}
