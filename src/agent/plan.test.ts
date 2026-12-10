import { describe, expect, it } from 'vitest';
import { freshCloset } from '../game/closet';
import { simulatePlan } from '../game/plan';
import { scoreRules } from '../game/rules';
import { beginDay, currentDay, finishDay, newGame, yesterdayOutfit, type GameState } from '../game/session';
import type { Outfit } from '../game/types';
import { MockProvider } from './mockProvider';
import { runTool } from './tools';
import type { AgentContext } from './types';

const agent = new MockProvider({ stepDelay: 0 });

const ctxFor = (s: GameState): AgentContext => ({
  day: currentDay(s)!,
  closet: s.closet,
  memory: s.memory,
  persona: s.persona,
  yesterday: yesterdayOutfit(s),
  week: { days: s.days, plan: s.plan ? structuredClone(s.plan) : null },
});

async function planned(seed: number): Promise<GameState> {
  const s = beginDay(newGame(seed));
  const ctx = ctxFor(s);
  const plan = await agent.planWeek(ctx, () => {});
  return { ...s, plan };
}

/** Play one day: agent proposes from the plan, `edit` lets the "player" change it. */
async function playDay(s: GameState, edit?: (o: Outfit) => Outfit): Promise<GameState> {
  s = beginDay(s);
  const ctx = ctxFor(s);
  const p = await agent.propose(ctx, () => {});
  for (const id of Object.values(p.outfit)) expect(s.closet[id!].condition).not.toBe('dirty');
  const worn = edit ? edit(p.outfit) : p.outfit;
  const j = await agent.judge(ctx, worn, () => {});
  return finishDay({ ...s, plan: ctx.week!.plan }, p.outfit, worn, j);
}

describe('plan tools', () => {
  it('rejects a plan that repeats a top before laundry day', () => {
    const s = beginDay(newGame(3));
    const ctx = ctxFor(s);
    const same = { top: 'tee_white', bottom: 'jeans_blue', shoes: 'sneakers_white' };
    const days = s.days.map((d) => ({ day: d.index, items: same }));
    const r = runTool(ctx, 'draft_week_plan', { days });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.output)).toMatch(/Tuesday: White tee would be dirty \(worn Monday\)/);
    expect(ctx.week!.plan).toBeNull();
  });

  it('rejects a plan that skips a day', () => {
    const ctx = ctxFor(beginDay(newGame(3)));
    const r = runTool(ctx, 'draft_week_plan', { days: [{ day: 0, items: { top: 'tee_white', bottom: 'jeans_blue', shoes: 'sneakers_white' } }] });
    expect(JSON.stringify(r.output)).toMatch(/missing: Tuesday/);
  });

  it('revise_plan saves the change and reports clashes it creates', async () => {
    const s = await planned(5);
    const ctx = ctxFor(s);
    const tuesdayTop = s.plan!.days[1].top!;
    const r = runTool(ctx, 'revise_plan', { day: 0, items: { ...s.plan!.days[0], top: tuesdayTop }, reason: 'test' });
    expect(r.isError).toBe(false);
    expect((r.output as { clashes: string[] }).clashes[0]).toMatch(/^Tuesday/);
    expect(ctx.week!.plan!.revisions).toHaveLength(1);
  });

  it('only lets Mika revise today or later', async () => {
    const s = await planned(5);
    const ctx = { ...ctxFor(s), day: s.days[2] };
    const r = runTool(ctx, 'revise_plan', { day: 1, items: s.plan!.days[1], reason: 'x' });
    expect(r.isError).toBe(true);
  });
});

describe('mock week planner', () => {
  it('drafts a clash-free plan that fits each forecast', async () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const s = await planned(seed);
      expect(s.plan!.days).toHaveLength(7);
      expect(simulatePlan(s.days, s.plan!.days, s.closet, 0)).toEqual([]);
      for (const d of s.days) {
        const r = scoreRules(s.plan!.days[d.index], { ...d, weather: d.forecast }, freshCloset());
        expect(r.score, `seed ${seed} ${d.weekday}`).toBeGreaterThanOrEqual(75);
      }
    }
  });

  it('keeps to the plan when nothing changed', async () => {
    let s = await planned(9);
    const monday = s.plan!.days[0];
    s = await playDay(s);
    expect(s.history[0].worn).toEqual(monday);
    expect(s.plan!.revisions).toHaveLength(0);
  });

  it('re-plans when the forecast was wrong', async () => {
    let s = beginDay(newGame(11));
    // Sunday's forecast promised a warm dry Wednesday; it actually pours.
    s.days[2] = { ...s.days[2], forecast: { tempC: 27, sky: 'sunny', rainChance: 0, windKph: 5 }, weather: { tempC: 8, sky: 'rain', rainChance: 95, windKph: 10 } };
    s = { ...s, plan: await agent.planWeek(ctxFor(s), () => {}) };
    for (let i = 0; i < 3; i++) s = await playDay(s);
    const rev = s.plan!.revisions.find((r) => r.day === 2 && r.by === 'mika');
    expect(rev?.reason).toMatch(/Forecast said 27°C/);
    expect(s.history[2].rules.checks.find((c) => c.id === 'rain')!.passed).toBe(true);
  });

  it('repairs the plan when the player wears tomorrow’s top today', async () => {
    let s = await planned(13);
    const tuesdayTop = s.plan!.days[1].top!;
    s = await playDay(s, (o) => ({ ...o, top: tuesdayTop }));
    expect(s.plan!.revisions.some((r) => r.by === 'player' && r.day === 0)).toBe(true);
    s = await playDay(s);
    expect(s.history[1].worn.top).not.toBe(tuesdayTop);
    expect(s.plan!.revisions.some((r) => r.by === 'mika' && r.day === 1 && /laundry/.test(r.reason))).toBe(true);
  });

  it('plays whole weeks with a meddling player and never wears anything dirty', async () => {
    for (const seed of [21, 22, 23, 24]) {
      let s = await planned(seed);
      while (s.dayIndex < 7) {
        // The player grabs tomorrow's planned top today, when it's clean (the UI blocks dirty items).
        const next = s.plan!.days[s.dayIndex + 1]?.top;
        const meddle = s.dayIndex % 2 === 0 && next && beginDay(s).closet[next].condition !== 'dirty';
        s = await playDay(s, meddle ? (o) => ({ ...o, top: s.plan!.days[s.dayIndex + 1].top }) : undefined);
      }
      expect(s.history.every((h) => h.rules.checks.find((c) => c.id === 'clean')!.passed)).toBe(true);
    }
  });
});
