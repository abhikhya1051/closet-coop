import { getItem } from '../data/items';
import { MIKA } from '../data/persona';
import { doLaundry, freshCloset, wearItems } from './closet';
import { scoreRules } from './rules';
import { withRevision } from './plan';
import type { Closet, Day, JudgeResult, Memory, Outfit, RulesResult, WeekPlan } from './types';
import { generateWeek } from './week';

export interface DayResult {
  day: Day;
  proposed: Outfit;
  worn: Outfit;
  rules: RulesResult;
  judge: JudgeResult;
  total: number;
  /** Share of the agent's proposed items the player kept, 0..1. */
  agreement: number;
}

export interface GameState {
  seed: number;
  season: string;
  days: Day[];
  dayIndex: number;
  closet: Closet;
  memory: Memory;
  history: DayResult[];
  persona: typeof MIKA;
  /** Mika's plan for the week, drafted on Sunday night. */
  plan: WeekPlan | null;
}

export const emptyMemory = (): Memory => ({ recentOutfits: [], vetoed: {}, playerPicks: {}, learned: [] });

export function newGame(seed: number): GameState {
  const { season, days } = generateWeek(seed);
  return { seed, season, days, dayIndex: 0, closet: freshCloset(), memory: emptyMemory(), history: [], persona: MIKA, plan: null };
}

export const currentDay = (s: GameState): Day | undefined => s.days[s.dayIndex];
export const isWeekOver = (s: GameState) => s.dayIndex >= s.days.length;

/** Called when a day begins. Laundry day washes everything. */
export function beginDay(s: GameState): GameState {
  const day = currentDay(s);
  if (day?.isLaundryDay) return { ...s, closet: doLaundry(s.closet) };
  return s;
}

export const combinedScore = (rules: number, judge: number) => Math.round(rules * 0.6 + judge * 0.4);

export function agreement(proposed: Outfit, worn: Outfit): number {
  const ids = Object.values(proposed).filter(Boolean) as string[];
  if (!ids.length) return 1;
  const kept = ids.filter((id) => Object.values(worn).includes(id)).length;
  return kept / ids.length;
}

/** Update what the character remembers about the player after a day's styling. */
export function learn(memory: Memory, proposed: Outfit, worn: Outfit, dayIndex: number): Memory {
  const next: Memory = {
    recentOutfits: [{ day: dayIndex, items: Object.values(worn).filter(Boolean) as string[] }, ...memory.recentOutfits].slice(0, 3),
    vetoed: { ...memory.vetoed },
    playerPicks: { ...memory.playerPicks },
    learned: [...memory.learned],
  };
  const proposedIds = new Set(Object.values(proposed));
  const wornIds = new Set(Object.values(worn));
  const note = (fact: string) => {
    if (!next.learned.includes(fact)) next.learned.push(fact);
  };
  for (const id of proposedIds) {
    if (id && !wornIds.has(id)) {
      next.vetoed[id] = (next.vetoed[id] ?? 0) + 1;
      if (next.vetoed[id] === 2) note(`The player keeps swapping out the ${getItem(id).name.toLowerCase()}.`);
    }
  }
  for (const id of wornIds) {
    if (id && !proposedIds.has(id)) {
      next.playerPicks[id] = (next.playerPicks[id] ?? 0) + 1;
      if (next.playerPicks[id] === 2) note(`The player loves the ${getItem(id).name.toLowerCase()}.`);
    }
  }
  return next;
}

export function finishDay(s: GameState, proposed: Outfit, worn: Outfit, judge: JudgeResult): GameState {
  const day = currentDay(s)!;
  const rules = scoreRules(worn, day, s.closet);
  const result: DayResult = {
    day,
    proposed,
    worn,
    rules,
    judge,
    total: combinedScore(rules.score, judge.score),
    agreement: agreement(proposed, worn),
  };
  return {
    ...s,
    closet: wearItems(s.closet, Object.values(worn).filter(Boolean) as string[]),
    memory: learn(s.memory, proposed, worn, day.index),
    history: [...s.history, result],
    dayIndex: s.dayIndex + 1,
    // The plan always records what was really worn; a player swap is a revision too.
    plan: s.plan
      ? withRevision(s.plan, { day: day.index, after: worn, reason: 'You restyled it on the day', by: 'player', madeOn: day.index })
      : null,
  };
}

export function yesterdayOutfit(s: GameState): Outfit | undefined {
  return s.history[s.history.length - 1]?.worn;
}
