import { describe, expect, it } from 'vitest';
import { MIKA } from '../data/persona';
import { OCCASION_BY_ID } from '../data/occasions';
import { freshCloset, wearItems } from '../game/closet';
import { beginDay, currentDay, finishDay, newGame, yesterdayOutfit } from '../game/session';
import type { Day } from '../game/types';
import { MockProvider, mockReact } from './mockProvider';
import { runTool } from './tools';
import type { AgentContext, TraceEvent } from './types';

const baseDay: Day = {
  index: 0,
  weekday: 'Monday',
  isLaundryDay: false,
  occasion: OCCASION_BY_ID.job_interview,
  weather: { tempC: 9, sky: 'rain', rainChance: 90, windKph: 10 },
  forecast: { tempC: 9, sky: 'rain', rainChance: 90, windKph: 10 },
};

const ctx = (over: Partial<AgentContext> = {}): AgentContext => ({
  day: baseDay,
  closet: freshCloset(),
  memory: { recentOutfits: [], vetoed: {}, playerPicks: {}, learned: [] },
  persona: MIKA,
  ...over,
});

describe('tools', () => {
  it('rejects dirty items with a message the agent can act on', () => {
    const c = ctx({ closet: wearItems(freshCloset(), ['shirt_blue']) });
    const r = runTool(c, 'propose_outfit', {
      items: { top: 'shirt_blue', bottom: 'trousers_black', shoes: 'loafers' },
      reason: 'x',
      line: 'y',
    });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.output)).toMatch(/dirty/);
  });

  it('rejects items in the wrong slot', () => {
    const r = runTool(ctx(), 'preview_outfit', { items: { top: 'jeans_blue', bottom: 'jeans_blue', shoes: 'loafers' } });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.output)).toMatch(/not a top/);
  });

  it('rejects unknown ids and tools', () => {
    expect(runTool(ctx(), 'check_item', { id: 'ballgown' }).isError).toBe(true);
    expect(runTool(ctx(), 'teleport', {}).isError).toBe(true);
  });

  it('filters the closet', () => {
    const r = runTool(ctx(), 'search_closet', { slot: 'shoes', waterproof: true }).output as { items: { id: string }[] };
    expect(r.items.map((i) => i.id).sort()).toEqual(['boots_leather', 'hiking_boots', 'rainboots']);
  });
});

describe('mock agent', () => {
  const agent = new MockProvider({ stepDelay: 0 });

  it('proposes a valid, rain-ready interview outfit', async () => {
    const trace: TraceEvent[] = [];
    const p = await agent.propose(ctx(), (e) => trace.push(e));
    expect(p.rules.score).toBeGreaterThanOrEqual(85);
    expect(p.outfit.top).toBeTruthy();
    const toolsUsed = trace.filter((e) => e.kind === 'tool_call').map((e) => (e as { tool: string }).tool);
    expect(toolsUsed[0]).toBe('get_weather');
    expect(toolsUsed.at(-1)).toBe('propose_outfit');
  });

  it('re-plans when its first choice is dirty', async () => {
    const first = await agent.propose(ctx(), () => {});
    const dirty = wearItems(freshCloset(), [first.outfit.top!]);
    const trace: TraceEvent[] = [];
    const second = await agent.propose(ctx({ closet: dirty }), (e) => trace.push(e));
    expect(second.outfit.top).not.toBe(first.outfit.top);
    expect(trace.some((e) => e.kind === 'thought' && /laundry|dirty/i.test(e.text))).toBe(true);
  });

  it('pushes back on itchy wool', async () => {
    const c = ctx({ day: { ...baseDay, occasion: OCCASION_BY_ID.lazy_sunday, weather: { tempC: 5, sky: 'cloudy', rainChance: 20, windKph: 5 } } });
    const p = await agent.propose(c, () => {});
    const r = mockReact(c, p, { ...p.outfit, top: 'sweater_wool' });
    expect(r.mood).toBe('nope');
  });

  it('is unsure when the player breaks the weather rules', async () => {
    const p = await agent.propose(ctx(), () => {});
    const r = mockReact(ctx(), p, { ...p.outfit, shoes: 'sandals' });
    expect(r.mood).not.toBe('happy');
    expect(r.counter?.slot).toBe('shoes');
  });

  it('plays a whole week without crashing or wearing dirty clothes', async () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      let s = newGame(seed);
      while (s.dayIndex < 7) {
        s = beginDay(s);
        const c: AgentContext = { day: currentDay(s)!, closet: s.closet, memory: s.memory, persona: s.persona, yesterday: yesterdayOutfit(s) };
        const p = await agent.propose(c, () => {});
        for (const id of Object.values(p.outfit)) expect(s.closet[id!].condition).not.toBe('dirty');
        const j = await agent.judge(c, p.outfit, () => {});
        s = finishDay(s, p.outfit, p.outfit, j);
      }
      expect(s.history).toHaveLength(7);
      expect(s.history.every((h) => h.rules.checks.find((c) => c.id === 'clean')!.passed)).toBe(true);
    }
  });
});
