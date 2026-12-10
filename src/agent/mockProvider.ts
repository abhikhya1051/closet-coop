import { getItem } from '../data/items';
import { freshCloset } from '../game/closet';
import { needsRainGear, scoreRules, totalWarmth, warmthTarget } from '../game/rules';
import type { Day, Item, Outfit, Slot, WeekPlan } from '../game/types';
import { REQUIRED_SLOTS } from '../game/types';
import { HAPPY_LINES, NOPE_LINES, openerFor, REPLAN_LINES, UNSURE_LINES } from './lines';
import { fixClashes, planDay, planWeekGreedy, strategyNote } from './planner';
import { capitalize, mockJudge, tasteScore } from './taste';
import { runTool } from './tools';
import type { AgentContext, AgentProvider, OnTrace, Proposal, Reaction } from './types';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type SearchResult = { items: { id: string }[] };

/**
 * A rule-based agent that walks the same tool loop as the LLM agent:
 * look at the weather and occasion, recall preferences, search the closet,
 * plan, inspect its picks, re-plan if something is dirty, preview, propose.
 *
 * It deliberately plans before checking item condition, so the trace shows
 * the same "tool says no, re-plan" recovery the real agent has to handle.
 */
export class MockProvider implements AgentProvider {
  readonly id = 'mock' as const;
  readonly label = 'Mock agent (no API key)';
  private readonly stepDelay: number;

  constructor(opts: { stepDelay?: number } = {}) {
    this.stepDelay = opts.stepDelay ?? 380;
  }

  private async call(ctx: AgentContext, onTrace: OnTrace, tool: string, input: Record<string, unknown> = {}) {
    onTrace({ kind: 'tool_call', tool, input });
    await sleep(this.stepDelay);
    const { output, isError } = runTool(ctx, tool, input);
    onTrace({ kind: 'tool_result', tool, output, isError });
    return { output, isError };
  }

  private async think(onTrace: OnTrace, text: string) {
    onTrace({ kind: 'thought', text });
    await sleep(this.stepDelay * 0.6);
  }

  async planWeek(ctx: AgentContext, onTrace: OnTrace): Promise<WeekPlan> {
    const week = ctx.week;
    if (!week) throw new Error('planWeek needs the week');
    await this.think(onTrace, "Sunday night. Let me plan the whole week before I get sleepy.");
    await this.call(ctx, onTrace, 'get_forecast');
    await this.call(ctx, onTrace, 'recall_preferences');
    await this.call(ctx, onTrace, 'search_closet', {});
    await this.think(onTrace, strategyNote(week.days, ctx.day.index));
    const plan = planWeekGreedy(ctx, week.days, ctx.day.index, ctx.closet);
    const days = week.days.slice(ctx.day.index).map((d) => ({ day: d.index, items: plan[d.index], note: noteFor(d) }));
    const res = await this.call(ctx, onTrace, 'draft_week_plan', { days });
    if (res.isError || !week.plan) throw new Error('Mock planner produced a clashing plan');
    await this.think(onTrace, 'Plan saved. Future me will thank me.');
    return week.plan;
  }

  async propose(ctx: AgentContext, onTrace: OnTrace, signal?: AbortSignal): Promise<Proposal> {
    if (ctx.week?.plan) return this.proposeFromPlan(ctx, onTrace);
    const { day } = ctx;
    await this.think(onTrace, 'First, what is the sky doing?');
    await this.call(ctx, onTrace, 'get_weather');
    await this.call(ctx, onTrace, 'get_occasion');
    await this.think(onTrace, 'And what do I already know about my taste and the player?');
    await this.call(ctx, onTrace, 'recall_preferences');

    const [lo, hi] = day.occasion.formality;
    const pools: Record<Slot, Item[]> = { top: [], bottom: [], outer: [], shoes: [], accessory: [] };
    for (const slot of ['top', 'bottom', 'outer', 'shoes', 'accessory'] as Slot[]) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const q =
        slot === 'accessory'
          ? { slot }
          : { slot, min_formality: Math.max(0, lo - 1), max_formality: Math.min(5, hi + 1) };
      const { output } = await this.call(ctx, onTrace, 'search_closet', q);
      pools[slot] = (output as SearchResult).items.map((i) => getItem(i.id));
      if (pools[slot].length === 0 && REQUIRED_SLOTS.includes(slot)) {
        // Nothing in range: widen the search rather than giving up.
        await this.think(onTrace, `Nothing ${slot}-wise in that formality range. Widening the search.`);
        const wide = await this.call(ctx, onTrace, 'search_closet', { slot });
        pools[slot] = (wide.output as SearchResult).items.map((i) => getItem(i.id));
      }
    }

    const excluded = new Set<string>();
    let best: Outfit | null = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      best = this.plan(ctx, pools, excluded);
      await this.think(onTrace, `Draft: ${describe(best)}. Let me make sure it's all wearable.`);

      let foundDirty = false;
      for (const slot of ['top', 'bottom', 'outer'] as Slot[]) {
        const id = best[slot];
        if (!id) continue;
        const { output } = await this.call(ctx, onTrace, 'check_item', { id });
        if ((output as { condition: string }).condition === 'dirty') {
          excluded.add(id);
          foundDirty = true;
          await this.think(onTrace, REPLAN_LINES[attempt % REPLAN_LINES.length](getItem(id).name));
          break;
        }
      }
      if (!foundDirty) break;
    }
    if (!best) throw new Error('Mock agent could not plan an outfit.');

    const preview = await this.call(ctx, onTrace, 'preview_outfit', { items: best });
    const score = (preview.output as { score: number }).score;
    await this.think(onTrace, score >= 85 ? `Rules score ${score}. Happy with that.` : `Rules score ${score}. Best I can do with what's clean.`);

    const reason = buildReason(ctx, best);
    const line = openerFor(day);
    const res = await this.call(ctx, onTrace, 'propose_outfit', { items: best, reason, line });
    if (res.isError) throw new Error(String((res.output as { error: string }).error));

    return { outfit: best, reason, line, rules: scoreRules(best, day, ctx.closet) };
  }

  /**
   * Morning routine with a plan: check today's real weather and the laundry
   * against the plan, keep it if it still works, otherwise revise today and
   * repair any later days the change breaks.
   */
  private async proposeFromPlan(ctx: AgentContext, onTrace: OnTrace): Promise<Proposal> {
    const week = ctx.week!;
    const { day } = ctx;
    await this.think(onTrace, `${day.weekday} morning. What did past me plan?`);
    await this.call(ctx, onTrace, 'get_week_plan');
    await this.call(ctx, onTrace, 'get_weather');
    const planned = week.plan!.days[day.index] ?? {};

    let dirtyItem: string | undefined;
    for (const slot of ['top', 'bottom', 'outer'] as Slot[]) {
      const id = planned[slot];
      if (!id) continue;
      const { output } = await this.call(ctx, onTrace, 'check_item', { id });
      if ((output as { condition: string }).condition === 'dirty') {
        dirtyItem = id;
        break;
      }
    }

    let reason: string | null = null;
    if (dirtyItem) {
      reason = `the ${getItem(dirtyItem).name.toLowerCase()} is already in the laundry`;
    } else {
      const { output } = await this.call(ctx, onTrace, 'preview_outfit', { items: planned });
      const score = (output as { score: number }).score;
      const f = day.forecast, w = day.weather;
      if (score < 85) {
        const changed = f.sky !== w.sky || Math.abs(f.tempC - w.tempC) >= 3;
        reason = changed ? `forecast said ${f.tempC}°C and ${f.sky}, it's ${w.tempC}°C and ${w.sky}` : 'the plan scores too low today';
      }
    }

    let line = openerFor(day);
    if (reason) {
      await this.think(onTrace, `Change of plans: ${reason}.`);
      const outfit = planDay(ctx, week.days, day.index, ctx.closet, week.plan!.days, ctx.yesterday);
      const rev = await this.call(ctx, onTrace, 'revise_plan', { day: day.index, items: outfit, reason: capitalize(reason) });
      const clashes = (rev.output as { clashes?: string[] }).clashes ?? [];
      if (clashes.length) {
        await this.think(onTrace, `That breaks ${clashes.length === 1 ? 'a later day' : 'some later days'}. Fixing.`);
        for (const fix of fixClashes(ctx, week.days, week.plan!.days, ctx.closet, day.index)) {
          await this.call(ctx, onTrace, 'revise_plan', { day: fix.day, items: fix.outfit, reason: 'Freed up a clash from an earlier change' });
        }
      }
      line = `Change of plans! ${capitalize(reason)}.`;
    } else {
      await this.think(onTrace, 'The plan still works. Sticking to it.');
    }

    const outfit = week.plan!.days[day.index];
    const why = buildReason(ctx, outfit);
    const res = await this.call(ctx, onTrace, 'propose_outfit', { items: outfit, reason: why, line });
    if (res.isError) throw new Error(String((res.output as { error: string }).error));
    return { outfit, reason: why, line, rules: scoreRules(outfit, day, ctx.closet) };
  }

  /** Enumerate combinations (small closet, so brute force is fine) and pick the best by rules + taste. */
  private plan(ctx: AgentContext, pools: Record<Slot, Item[]>, excluded: Set<string>): Outfit {
    const avail = (s: Slot) => pools[s].filter((i) => !excluded.has(i.id));
    const optional = (s: Slot) => [undefined, ...avail(s)];
    // Plan "condition-blind": the agent hasn't checked conditions yet.
    const blind = freshCloset();
    let best: Outfit = {};
    let bestScore = -Infinity;
    for (const top of avail('top'))
      for (const bottom of avail('bottom'))
        for (const shoes of avail('shoes'))
          for (const outer of optional('outer'))
            for (const accessory of optional('accessory')) {
              const outfit: Outfit = { top: top.id, bottom: bottom.id, shoes: shoes.id };
              if (outer) outfit.outer = outer.id;
              if (accessory) outfit.accessory = accessory.id;
              const rules = scoreRules(outfit, ctx.day, blind).score;
              const taste = [top, bottom, shoes, outer, accessory].reduce((s, i) => s + (i ? tasteScore(ctx, i) : 0), 0);
              const score = rules + taste * 1.5;
              if (score > bestScore) {
                bestScore = score;
                best = outfit;
              }
            }
    return best;
  }

  async react(ctx: AgentContext, proposal: Proposal, playerOutfit: Outfit, onTrace: OnTrace): Promise<Reaction> {
    await this.think(onTrace, 'The player changed my outfit. Let me see how I feel about it.');
    const r = mockReact(ctx, proposal, playerOutfit);
    onTrace({ kind: 'info', text: `Mood: ${r.mood}` });
    return r;
  }

  async judge(ctx: AgentContext, outfit: Outfit, onTrace: OnTrace) {
    onTrace({ kind: 'thought', text: 'Style judge is taking a look...' });
    await sleep(this.stepDelay);
    return mockJudge(ctx, outfit);
  }
}

function noteFor(d: Day): string {
  const w = d.forecast;
  return `${d.occasion.label}, ${w.tempC}°C ${w.sky}`;
}

function describe(o: Outfit): string {
  return Object.values(o).map((id) => getItem(id!).name.toLowerCase()).join(', ');
}

export function buildReason(ctx: AgentContext, outfit: Outfit): string {
  const w = ctx.day.weather;
  const warmth = totalWarmth(outfit);
  const [lo, hi] = warmthTarget(w);
  const parts: string[] = [];
  parts.push(
    warmth < lo ? `It's ${w.tempC}°C, so this runs a little light` : warmth > hi ? `It's ${w.tempC}°C, so this runs warm` : `Warm enough for ${w.tempC}°C`,
  );
  if (needsRainGear(w)) {
    const items = Object.values(outfit).map((id) => getItem(id!));
    const cover = items.find((i) => i.waterproof && (i.slot === 'outer' || i.id === 'umbrella'));
    parts.push(cover ? `the ${cover.name.toLowerCase()} handles the rain` : 'no rain cover, sadly');
  }
  parts.push(`dressed right for a ${ctx.day.occasion.label.toLowerCase()}`);
  return parts.join(', ') + '.';
}

/** Rule-based reaction, shared with the Claude provider as a fallback. */
export function mockReact(ctx: AgentContext, proposal: Proposal, playerOutfit: Outfit): Reaction {
  const slots = Object.keys({ ...proposal.outfit, ...playerOutfit }) as Slot[];
  const changed = slots.filter((s) => proposal.outfit[s] !== playerOutfit[s]);
  if (changed.length === 0) return { mood: 'happy', line: 'We agree! Let’s go.' };

  const added = changed.map((s) => playerOutfit[s]).filter((id): id is string => Boolean(id)).map(getItem);
  const pick = <T,>(arr: T[]) => arr[(ctx.day.index + changed.length) % arr.length];

  // 1. Hard no: pet peeves and hated colors.
  for (const item of added) {
    const why = item.tags.includes('itchy')
      ? 'itchy and I will be scratching all day'
      : ctx.persona.hatesColors.includes(item.colorName)
        ? `${item.colorName} and it makes me look like a rain cloud`
        : null;
    if (why) {
      const original = proposal.outfit[item.slot];
      const counter = original && ctx.closet[original]?.condition !== 'dirty' ? original : undefined;
      return {
        mood: 'nope',
        line: pick(NOPE_LINES)(item.name, why),
        counter: counter ? { slot: item.slot, itemId: counter, why: `Swap back to the ${getItem(counter).name.toLowerCase()}` } : undefined,
      };
    }
  }

  // 2. Unsure: the swap clearly breaks a rule.
  const before = proposal.rules.score;
  const after = scoreRules(playerOutfit, ctx.day, ctx.closet);
  if (after.score < before - 12) {
    let bestSlot: Slot | null = null;
    let bestGain = 0;
    for (const s of changed) {
      const original = proposal.outfit[s];
      const trial: Outfit = { ...playerOutfit };
      if (original) trial[s] = original;
      else delete trial[s];
      const gain = scoreRules(trial, ctx.day, ctx.closet).score - after.score;
      if (gain > bestGain) {
        bestGain = gain;
        bestSlot = s;
      }
    }
    const worst = after.checks.filter((c) => !c.passed).sort((a, b) => (b.max - b.points) - (a.max - a.points))[0];
    const original = bestSlot ? proposal.outfit[bestSlot] : undefined;
    if (bestSlot && original && worst) {
      return {
        mood: 'unsure',
        line: pick(UNSURE_LINES)(worst.note, getItem(original).name),
        counter: { slot: bestSlot, itemId: original, why: worst.note },
      };
    }
    if (worst) return { mood: 'unsure', line: `Hmm. ${worst.note}. Are you sure?` };
  }

  // 3. Happy, extra happy if it's something Mika loves.
  const loved = added.find((i) => ctx.persona.lovesColors.includes(i.colorName) || i.tags.some((t) => ctx.persona.lovesTags.includes(t)));
  if (loved) return { mood: 'happy', line: HAPPY_LINES[(ctx.day.index) % 2](loved.name) };
  return { mood: 'happy', line: after.score >= before ? HAPPY_LINES[2]('') : HAPPY_LINES[3]('') };
}
