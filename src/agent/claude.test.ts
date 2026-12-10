import { afterEach, describe, expect, it, vi } from 'vitest';
import { MIKA } from '../data/persona';
import { OCCASION_BY_ID } from '../data/occasions';
import { freshCloset, wearItems } from '../game/closet';
import { ClaudeProvider } from './claudeProvider';
import { AnthropicClient, parseJsonLoose, type LlmClient, type RunToolsArgs } from './llm';
import type { AgentContext, TraceEvent } from './types';

const ctx: AgentContext = {
  day: {
    index: 2,
    weekday: 'Wednesday',
    isLaundryDay: false,
    occasion: OCCASION_BY_ID.rainy_commute,
    weather: { tempC: 8, sky: 'rain', rainChance: 95, windKph: 12 },
    forecast: { tempC: 8, sky: 'rain', rainChance: 95, windKph: 12 },
  },
  closet: wearItems(freshCloset(), ['sweater_cashmere']),
  memory: { recentOutfits: [], vetoed: {}, playerPicks: {}, learned: [] },
  persona: MIKA,
};

/** A scripted "model": calls tools the way Claude would, including one mistake. */
class ScriptedClient implements LlmClient {
  label = 'scripted';
  replies: unknown[] = [];
  async runTools({ tools, onText }: RunToolsArgs) {
    const call = async (name: string, input: Record<string, unknown> = {}) => {
      try {
        return { ok: await tools.find((t) => t.name === name)!.execute(input) };
      } catch (e) {
        return { error: (e as Error).message };
      }
    };
    onText?.('Checking the weather and my closet first.');
    await Promise.all([call('get_weather'), call('get_occasion'), call('recall_preferences'), call('search_closet')]);
    onText?.('The cashmere knit would be lovely.');
    const bad = await call('propose_outfit', {
      items: { top: 'sweater_cashmere', bottom: 'jeans_blue', outer: 'trench', shoes: 'rainboots' },
      reason: 'Rain-ready.',
      line: 'Cozy!',
    });
    expect(bad.error).toMatch(/dirty/);
    onText?.('Oops, that one is dirty. Wool it is.');
    await call('propose_outfit', {
      items: { top: 'sweater_wool', bottom: 'jeans_blue', outer: 'trench', shoes: 'rainboots', accessory: 'scarf_red' },
      reason: 'Warm layers and a trench for the rain.',
      line: 'Itchy, but dry. Sacrifices were made.',
    });
    return 'done';
  }
  async json<T>() {
    return this.replies.shift() as T;
  }
}

describe('ClaudeProvider', () => {
  it('runs the tool loop, surfaces narration, and recovers from a dirty-item error', async () => {
    const client = new ScriptedClient();
    const trace: TraceEvent[] = [];
    const p = await new ClaudeProvider(client).propose(ctx, (e) => trace.push(e));
    expect(p.outfit.top).toBe('sweater_wool');
    expect(p.line).toMatch(/Itchy/);
    expect(trace.filter((e) => e.kind === 'tool_result' && e.isError)).toHaveLength(1);
    expect(trace.some((e) => e.kind === 'thought' && /dirty/.test(e.text))).toBe(true);
  });

  it('throws when the model never proposes, so the game can fall back', async () => {
    const lazy: LlmClient = { label: 'lazy', runTools: async () => 'I like clothes.', json: async () => ({}) as never };
    await expect(new ClaudeProvider(lazy).propose(ctx, () => {})).rejects.toThrow(/without proposing/);
  });

  it('validates counter suggestions and drops impossible ones', async () => {
    const client = new ScriptedClient();
    const provider = new ClaudeProvider(client);
    const proposal = await provider.propose(ctx, () => {});
    const player = { ...proposal.outfit, shoes: 'sandals' };
    client.replies.push({ mood: 'nope', line: 'Sandals? In this rain?', counter: { slot: 'shoes', item_id: 'rainboots', why: 'dry feet' } });
    const ok = await provider.react(ctx, proposal, player, () => {});
    expect(ok.counter).toEqual({ slot: 'shoes', itemId: 'rainboots', why: 'dry feet' });
    client.replies.push({ mood: 'nope', line: 'Hm.', counter: { slot: 'shoes', item_id: 'sweater_cashmere', why: 'x' } });
    const bad = await provider.react(ctx, proposal, player, () => {});
    expect(bad.counter).toBeUndefined();
  });

  it('falls back to the rule-based judge when the reply is junk', async () => {
    const client = new ScriptedClient();
    client.replies.push({ score: 'great', critique: 'nice' });
    const j = await new ClaudeProvider(client).judge(ctx, { top: 'tee_white', bottom: 'jeans_blue', shoes: 'sneakers_white' }, () => {});
    expect(j.score).toBeGreaterThanOrEqual(0);
    expect(j.critique.length).toBeGreaterThan(0);
  });
});

describe('AnthropicClient', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('loops tool_use -> tool_result until the model stops calling tools', async () => {
    const responses = [
      { content: [{ type: 'text', text: 'Looking outside.' }, { type: 'tool_use', id: 't1', name: 'get_weather', input: {} }], stop_reason: 'tool_use' },
      { content: [{ type: 'text', text: 'done' }], stop_reason: 'end_turn' },
    ];
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(responses.shift())));
    vi.stubGlobal('fetch', fetchMock);
    const seen: string[] = [];
    const client = new AnthropicClient('sk-test', 'claude-sonnet-5-5');
    const text = await client.runTools({
      prompt: 'hi',
      tools: [{ name: 'get_weather', description: 'w', inputSchema: { type: 'object' }, execute: () => ({ tempC: 8 }) }],
      onText: (d) => seen.push(d.trim()),
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const second = JSON.parse((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body as string);
    expect(second.messages.at(-1).content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 't1' });
    expect(seen).toEqual(['Looking outside.', 'done']);
    expect(text).toMatch(/done/);
  });

  it('parses JSON wrapped in prose or fences', () => {
    expect(parseJsonLoose<{ a: number }>('Sure! ```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonLoose<{ a: number }>('Here you go: {"a":2} hope that helps')).toEqual({ a: 2 });
  });
});
