import { getItem, ITEM_BY_ID } from '../data/items';
import { scoreRules } from '../game/rules';
import type { JudgeResult, Mood, Outfit, Slot, WeekPlan } from '../game/types';
import { SLOTS } from '../game/types';
import type { LlmClient } from './llm';
import { mockReact } from './mockProvider';
import { mockJudge } from './taste';
import { DAY_TOOLS_NO_PLAN, DAY_TOOLS_WITH_PLAN, PLANNING_TOOLS, runTool, TOOLS } from './tools';
import type { AgentContext, AgentProvider, OnTrace, Proposal, Reaction } from './types';

const itemLine = (id: string) => {
  const i = getItem(id);
  return `${i.id} (${i.name}, ${i.colorName}, warmth ${i.warmth}, formality ${i.formality}${i.waterproof ? ', waterproof' : ''}, tags: ${i.tags.join('/')})`;
};

const outfitLines = (o: Outfit) =>
  SLOTS.filter((s) => o[s]).map((s) => `- ${s}: ${itemLine(o[s]!)}`).join('\n');

function personaBlock(ctx: AgentContext) {
  const p = ctx.persona;
  return `You are ${p.name}, the main character of a cozy dress-up game. ${p.bio}
Your voice: ${p.voice}.
You love these colors: ${p.lovesColors.join(', ')}. You dislike: ${p.hatesColors.join(', ')}.
Pet peeves: ${p.petPeeves.join('; ')}.`;
}

/**
 * The real agent. Claude drives the same tools as the mock agent, running in
 * the page, and must end its turn by calling propose_outfit with a valid,
 * clean outfit. Tool errors (dirty item, wrong slot) go back to Claude so it
 * can recover on its own.
 */
export class ClaudeProvider implements AgentProvider {
  readonly id = 'claude' as const;
  private client: LlmClient;
  constructor(client: LlmClient) {
    this.client = client;
  }
  get label() {
    return this.client.label;
  }

  /** Run Claude over a subset of the tools, streaming narration into the trace between tool calls. */
  private async runAgent(
    ctx: AgentContext,
    toolNames: string[],
    prompt: string,
    onTrace: OnTrace,
    signal: AbortSignal | undefined,
    stopAfter: (tool: string) => boolean,
  ) {
    let done = false;
    let narration = '';
    const flush = () => {
      const t = narration.trim();
      if (t) onTrace({ kind: 'thought', text: t });
      narration = '';
    };
    const tools = TOOLS.filter((t) => toolNames.includes(t.name)).map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.input_schema,
      execute: (input: Record<string, unknown>) => {
        flush();
        if (done) throw new Error('You are already finished. Stop and reply "done".');
        onTrace({ kind: 'tool_call', tool: t.name, input });
        const { output, isError } = runTool(ctx, t.name, input);
        onTrace({ kind: 'tool_result', tool: t.name, output, isError });
        if (isError) throw new Error((output as { error: string }).error);
        if (stopAfter(t.name)) done = true;
        return output;
      },
    }));
    await this.client.runTools({ prompt, tools, signal, onText: (d) => (narration += d) });
    flush();
  }

  async planWeek(ctx: AgentContext, onTrace: OnTrace, signal?: AbortSignal): Promise<WeekPlan> {
    const prompt = `${personaBlock(ctx)}

It is Sunday night. Plan an outfit for every day of the coming week (Monday = day 0 to Sunday = day 6), so that each morning you already know what to wear. A player is your co-stylist and may change things on the day.

Things to plan around:
- The forecast gets less reliable further out, so keep rain gear in mind for any day that might be wet.
- Tops get dirty after one wear, bottoms after three, outerwear after five. Laundry is Thursday morning, so Monday to Wednesday can't repeat a top. Save your smartest pieces for formal days.
- Each day needs top, bottom and shoes; outer and accessory are optional.

How to work (you only get a few rounds, so batch tool calls):
1. First round: call get_forecast, recall_preferences and search_closet (no filters) together.
2. Then call draft_week_plan once with all seven days, each with a short note. If it reports laundry clashes, fix them and call it again.
Before each round, think out loud in one short first-person sentence about your strategy. When the plan is saved, reply only "done".`;
    await this.runAgent(ctx, PLANNING_TOOLS, prompt, onTrace, signal, (t) => t === 'draft_week_plan');
    if (!ctx.week?.plan) throw new Error('Claude finished without saving a week plan.');
    return ctx.week.plan;
  }

  async propose(ctx: AgentContext, onTrace: OnTrace, signal?: AbortSignal): Promise<Proposal> {
    const hasPlan = Boolean(ctx.week?.plan);
    const steps = hasPlan
      ? `1. First round: call get_week_plan and get_weather together. Today's real weather may differ from the forecast you planned with, and the player may have worn something you planned for today.
2. If today's planned outfit still works (clean, warm enough, rain-ready, fits the dress code), you can preview_outfit to confirm it. If it doesn't, call revise_plan for today with a short reason. If the result lists clashes on later days, fix them with more revise_plan calls in the same round.
3. Then call propose_outfit with today's outfit. If you changed the plan, start your line with "Change of plans!" and say why.`
      : `1. In your first round, call get_weather, get_occasion, recall_preferences and search_closet (no filters) together.
2. Then call preview_outfit on one or two drafts to compare rule scores. Dirty items can't be worn: check each item's condition.
3. Then call propose_outfit.`;
    const prompt = `${personaBlock(ctx)}

It is ${ctx.day.weekday} morning: ${ctx.day.occasion.label}. Pick today's outfit using the tools. A player is your co-stylist and will see your proposal and may change it.

How to work (you only get a few rounds, so batch tool calls):
${steps}
top, bottom and shoes are required; outer and accessory are optional. The "line" is what you say to the player, in your voice, max 20 words. The "reason" is one plain sentence about weather and occasion. If a tool returns an error, fix the problem and try again.
Before each round, think out loud in one short first-person sentence. After propose_outfit succeeds, reply only "done".`;

    let committed: Proposal | null = null;
    const names = hasPlan ? DAY_TOOLS_WITH_PLAN : DAY_TOOLS_NO_PLAN;
    const trace: OnTrace = (e) => {
      if (e.kind === 'tool_result' && e.tool === 'propose_outfit' && !e.isError) {
        const o = e.output as { outfit: Outfit; reason: string; line: string };
        committed = { outfit: o.outfit, reason: o.reason, line: o.line, rules: scoreRules(o.outfit, ctx.day, ctx.closet) };
      }
      onTrace(e);
    };
    await this.runAgent(ctx, names, prompt, trace, signal, (t) => t === 'propose_outfit');
    // The caller passes a copy of the plan, so a failed attempt leaves the real plan untouched.
    if (!committed) throw new Error('Claude finished without proposing an outfit.');
    return committed;
  }

  async react(ctx: AgentContext, proposal: Proposal, playerOutfit: Outfit, onTrace: OnTrace): Promise<Reaction> {
    const before = proposal.rules;
    const after = scoreRules(playerOutfit, ctx.day, ctx.closet);
    const changed = SLOTS.filter((s) => proposal.outfit[s] !== playerOutfit[s]);
    if (!changed.length) return { mood: 'happy', line: 'We agree! Let’s go.' };
    const alternatives = changed
      .map((s) => {
        const clean = Object.values(ITEM_BY_ID).filter((i) => i.slot === s && ctx.closet[i.id]?.condition !== 'dirty');
        return `${s}: ${clean.map((i) => i.id).join(', ')}`;
      })
      .join('\n');

    const prompt = `${personaBlock(ctx)}

Today: ${ctx.day.occasion.label}, ${ctx.day.weather.tempC}°C, ${ctx.day.weather.sky}, ${ctx.day.weather.rainChance}% rain.

You proposed:
${outfitLines(proposal.outfit)}
Rules score ${before.score}/100.

The player changed it to:
${outfitLines(playerOutfit)}
Rules score ${after.score}/100. Failing checks: ${after.checks.filter((c) => !c.passed).map((c) => c.note).join('; ') || 'none'}.

React in character. Be a good collaborator: welcome good changes warmly, push back only when a change breaks the weather/dress-code rules or hits your pet peeves, and then suggest ONE item swap.
Clean items you could suggest, by slot:
${alternatives}

Reply with only JSON: {"mood": "happy"|"unsure"|"nope", "line": string (max 25 words, in your voice), "counter": null | {"slot": string, "item_id": string, "why": string (max 10 words)}}`;

    onTrace({ kind: 'thought', text: 'The player changed my outfit. Thinking about it...' });
    try {
      const r = await this.client.json<{ mood: string; line: string; counter: { slot: string; item_id: string; why: string } | null }>(prompt);
      const mood: Mood = ['happy', 'unsure', 'nope'].includes(r.mood) ? (r.mood as Mood) : 'unsure';
      let counter: Reaction['counter'];
      const c = r.counter;
      if (c && ITEM_BY_ID[c.item_id] && ITEM_BY_ID[c.item_id].slot === c.slot && ctx.closet[c.item_id]?.condition !== 'dirty' && playerOutfit[c.slot as Slot] !== c.item_id) {
        counter = { slot: c.slot as Slot, itemId: c.item_id, why: String(c.why ?? '') };
      }
      onTrace({ kind: 'info', text: `Mood: ${mood}` });
      return { mood, line: String(r.line ?? '').slice(0, 220) || '...', counter };
    } catch (e) {
      onTrace({ kind: 'info', text: `Claude reaction failed (${(e as Error).message ?? 'error'}); using rule-based reaction.` });
      return mockReact(ctx, proposal, playerOutfit);
    }
  }

  async judge(ctx: AgentContext, outfit: Outfit, onTrace: OnTrace): Promise<JudgeResult> {
    const prompt = `You are a warm but honest fashion judge in a cozy dress-up game. Judge ONLY style: color harmony, the vibe for the occasion, whether it suits the character, and whether it repeats yesterday. Ignore warmth, rain and cleanliness: a rules engine scores those.

Character: ${ctx.persona.bio} Loves ${ctx.persona.lovesColors.join(', ')}; dislikes ${ctx.persona.hatesColors.join(', ')}.
Occasion: ${ctx.day.occasion.label}. Weather: ${ctx.day.weather.tempC}°C, ${ctx.day.weather.sky}.
Yesterday: ${ctx.yesterday ? Object.values(ctx.yesterday).map((id) => getItem(id!).name).join(', ') : 'nothing yet'}.
Outfit:
${outfitLines(outfit)}

Reply with only JSON: {"score": integer 0-100, "critique": string (one or two sentences, max 30 words)}`;
    onTrace({ kind: 'thought', text: 'Style judge (Claude) is taking a look...' });
    try {
      const r = await this.client.json<{ score: number; critique: string }>(prompt);
      const score = Math.max(0, Math.min(100, Math.round(Number(r.score))));
      if (Number.isNaN(score)) throw new Error('bad score');
      return { score, critique: String(r.critique ?? '').slice(0, 240) };
    } catch (e) {
      onTrace({ kind: 'info', text: `Claude judge failed (${(e as Error).message ?? 'error'}); using rule-based judge.` });
      return mockJudge(ctx, outfit);
    }
  }
}
