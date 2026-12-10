import { ITEMS, ITEM_BY_ID } from '../data/items';
import { freshCloset } from '../game/closet';
import { describeChange, describeConflict, sameOutfit, simulatePlan, withRevision } from '../game/plan';
import { needsRainGear, scoreRules, totalWarmth, warmthTarget } from '../game/rules';
import type { Outfit, Slot } from '../game/types';
import { REQUIRED_SLOTS, SLOTS } from '../game/types';
import type { AgentContext } from './types';

/** Thrown by a tool when the agent asked for something impossible. The message goes back to the agent. */
export class ToolError extends Error {}

export interface ToolDef {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
  run: (ctx: AgentContext, input: Record<string, unknown>) => unknown;
}

const outfitSchema = {
  type: 'object',
  description: 'Item ids keyed by slot. top, bottom and shoes are required; outer and accessory are optional.',
  properties: Object.fromEntries(SLOTS.map((s) => [s, { type: 'string' }])),
  required: REQUIRED_SLOTS,
};

function briefItem(ctx: AgentContext, id: string) {
  const i = ITEM_BY_ID[id];
  const state = ctx.closet[id];
  return {
    id: i.id,
    name: i.name,
    slot: i.slot,
    warmth: i.warmth,
    formality: i.formality,
    waterproof: i.waterproof,
    color: i.colorName,
    tags: i.tags,
    condition: state?.condition ?? 'clean',
  };
}

/** Validate an outfit object coming from the agent. Throws ToolError with a fixable message. */
export function validateOutfit(ctx: AgentContext, raw: unknown, { allowDirty = false } = {}): Outfit {
  if (!raw || typeof raw !== 'object') throw new ToolError('items must be an object keyed by slot.');
  const outfit: Outfit = {};
  for (const [slot, id] of Object.entries(raw as Record<string, unknown>)) {
    if (id == null || id === '') continue;
    if (!SLOTS.includes(slot as Slot)) throw new ToolError(`"${slot}" is not a slot. Use: ${SLOTS.join(', ')}.`);
    if (typeof id !== 'string' || !ITEM_BY_ID[id]) throw new ToolError(`No item with id "${String(id)}" in the closet.`);
    const item = ITEM_BY_ID[id];
    if (item.slot !== slot) throw new ToolError(`${item.name} is a ${item.slot}, not a ${slot}.`);
    if (!allowDirty && ctx.closet[id]?.condition === 'dirty')
      throw new ToolError(`${item.name} is dirty and in the laundry pile. Pick something clean.`);
    outfit[slot as Slot] = id;
  }
  const missing = REQUIRED_SLOTS.filter((s) => !outfit[s]);
  if (missing.length) throw new ToolError(`Outfit is missing: ${missing.join(', ')}.`);
  return outfit;
}

export const TOOLS: ToolDef[] = [
  {
    name: 'get_weather',
    description: "Today's forecast, plus the total warmth an outfit should add up to and whether rain gear is needed.",
    input_schema: { type: 'object', properties: {} },
    run: (ctx) => {
      const w = ctx.day.weather;
      const [lo, hi] = warmthTarget(w);
      return { ...w, warmth_target: { min: lo, max: hi }, needs_rain_gear: needsRainGear(w) };
    },
  },
  {
    name: 'get_occasion',
    description: "Today's occasion, its formality range (0 casual – 5 formal), and style tags that suit or clash with it.",
    input_schema: { type: 'object', properties: {} },
    run: (ctx) => {
      const o = ctx.day.occasion;
      return { label: o.label, formality: { min: o.formality[0], max: o.formality[1] }, outdoors: o.outdoors, suits: o.likes, clashes: o.avoids };
    },
  },
  {
    name: 'search_closet',
    description:
      'Search the closet. All filters are optional. Results include each item\'s condition (clean, worn, or dirty). Dirty items cannot be worn.',
    input_schema: {
      type: 'object',
      properties: {
        slot: { type: 'string', enum: SLOTS },
        min_warmth: { type: 'number' },
        max_warmth: { type: 'number' },
        min_formality: { type: 'number' },
        max_formality: { type: 'number' },
        waterproof: { type: 'boolean' },
        tag: { type: 'string' },
        clean_only: { type: 'boolean', description: 'Exclude dirty items. Default false.' },
      },
    },
    run: (ctx, q) => {
      const results = ITEMS.filter((i) => {
        if (q.slot && i.slot !== q.slot) return false;
        if (typeof q.min_warmth === 'number' && i.warmth < q.min_warmth) return false;
        if (typeof q.max_warmth === 'number' && i.warmth > q.max_warmth) return false;
        if (typeof q.min_formality === 'number' && i.formality < q.min_formality) return false;
        if (typeof q.max_formality === 'number' && i.formality > q.max_formality) return false;
        if (typeof q.waterproof === 'boolean' && i.waterproof !== q.waterproof) return false;
        if (typeof q.tag === 'string' && !i.tags.includes(q.tag)) return false;
        if (q.clean_only && ctx.closet[i.id]?.condition === 'dirty') return false;
        return true;
      }).map((i) => briefItem(ctx, i.id));
      return { count: results.length, items: results };
    },
  },
  {
    name: 'check_item',
    description: 'Look at one item closely: full details, condition and how many times it has been worn since washing.',
    input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    run: (ctx, { id }) => {
      if (typeof id !== 'string' || !ITEM_BY_ID[id]) throw new ToolError(`No item with id "${String(id)}".`);
      return { ...briefItem(ctx, id), wears_since_wash: ctx.closet[id]?.wears ?? 0 };
    },
  },
  {
    name: 'recall_preferences',
    description: "Your own tastes, plus what you remember: recent outfits, items the player vetoed, items the player likes adding.",
    input_schema: { type: 'object', properties: {} },
    run: (ctx) => ({
      you_love_colors: ctx.persona.lovesColors,
      you_hate_colors: ctx.persona.hatesColors,
      you_love_styles: ctx.persona.lovesTags,
      pet_peeves: ctx.persona.petPeeves,
      yesterday: ctx.yesterday ? Object.values(ctx.yesterday).map((id) => ITEM_BY_ID[id!].name) : [],
      player_vetoed: Object.entries(ctx.memory.vetoed).map(([id, n]) => ({ item: ITEM_BY_ID[id].name, id, times: n })),
      player_added: Object.entries(ctx.memory.playerPicks).map(([id, n]) => ({ item: ITEM_BY_ID[id].name, id, times: n })),
      learned: ctx.memory.learned,
    }),
  },
  {
    name: 'preview_outfit',
    description:
      'Score a draft outfit against the hard rules (warmth, rain, dress code, cleanliness) without committing. Use it to compare options.',
    input_schema: { type: 'object', properties: { items: outfitSchema }, required: ['items'] },
    run: (ctx, { items }) => {
      const outfit = validateOutfit(ctx, items, { allowDirty: true });
      const r = scoreRules(outfit, ctx.day, ctx.closet);
      return { score: r.score, total_warmth: totalWarmth(outfit), checks: r.checks.map(({ label, passed, note }) => ({ label, passed, note })) };
    },
  },
  {
    name: 'propose_outfit',
    description:
      'Commit your outfit proposal to the player. Fails if any item is dirty, missing or in the wrong slot. Calling this ends your turn.',
    input_schema: {
      type: 'object',
      properties: {
        items: outfitSchema,
        reason: { type: 'string', description: 'One short sentence on why this works for the weather and occasion.' },
        line: { type: 'string', description: 'What you say to the player, in character. One or two short sentences.' },
      },
      required: ['items', 'reason', 'line'],
    },
    run: (ctx, { items, reason, line }) => {
      const outfit = validateOutfit(ctx, items);
      const r = scoreRules(outfit, ctx.day, ctx.closet);
      // Keep the week plan honest: proposing something else on the day is a revision.
      const week = ctx.week;
      if (week?.plan && !sameOutfit(week.plan.days[ctx.day.index], outfit)) {
        week.plan = withRevision(week.plan, {
          day: ctx.day.index,
          after: outfit,
          reason: String(reason ?? 'Changed on the day'),
          by: 'mika',
          madeOn: ctx.day.index,
        });
      }
      return { accepted: true, outfit, reason: String(reason ?? ''), line: String(line ?? ''), rules_score: r.score };
    },
  },
  {
    name: 'get_forecast',
    description:
      "The forecast for today and the rest of the week, with each day's occasion, dress code, warmth target and whether it needs rain gear. Today's weather is exact; later days are forecasts and can change. Thursday is laundry day.",
    input_schema: { type: 'object', properties: {} },
    run: (ctx) => {
      const week = needWeek(ctx);
      return {
        days: week.days.slice(ctx.day.index).map((d) => {
          const w = d.index === ctx.day.index ? d.weather : d.forecast;
          const [lo, hi] = warmthTarget(w);
          return {
            day: d.index,
            weekday: d.weekday,
            occasion: d.occasion.label,
            formality: { min: d.occasion.formality[0], max: d.occasion.formality[1] },
            suits: d.occasion.likes,
            forecast: `${w.tempC}°C, ${w.sky}, ${w.rainChance}% rain${w.windKph >= 30 ? `, ${w.windKph} km/h wind` : ''}`,
            warmth_target: { min: lo, max: hi },
            needs_rain_gear: needsRainGear(w),
            laundry_day: d.isLaundryDay,
          };
        }),
        laundry_rules: 'Tops get dirty after 1 wear, bottoms after 3, outerwear after 5. Shoes and extras never do. Laundry day washes everything that morning.',
      };
    },
  },
  {
    name: 'draft_week_plan',
    description:
      'Save your plan for the week: one outfit for every day from today to Sunday. Fails if the plan would need an item while it is dirty; the error lists each clash so you can fix it. Returns a rules score per day against the forecast.',
    input_schema: {
      type: 'object',
      properties: {
        days: {
          type: 'array',
          items: {
            type: 'object',
            properties: { day: { type: 'integer', description: 'Day index, 0 = Monday' }, items: outfitSchema, note: { type: 'string', description: 'Why, in a few words' } },
            required: ['day', 'items'],
          },
        },
      },
      required: ['days'],
    },
    run: (ctx, { days: raw }) => {
      const week = needWeek(ctx);
      if (!Array.isArray(raw)) throw new ToolError('days must be an array of {day, items, note}.');
      const plan: Outfit[] = week.plan ? [...week.plan.days] : [];
      const notes: string[] = week.plan ? [...week.plan.notes] : [];
      const seen = new Set<number>();
      for (const entry of raw as { day: unknown; items: unknown; note?: unknown }[]) {
        const d = Number(entry?.day);
        if (!Number.isInteger(d) || d < ctx.day.index || d >= week.days.length)
          throw new ToolError(`day must be between ${ctx.day.index} and ${week.days.length - 1}.`);
        plan[d] = validateOutfit(ctx, entry.items, { allowDirty: true });
        notes[d] = String(entry.note ?? '');
        seen.add(d);
      }
      const missing = week.days.filter((d) => d.index >= ctx.day.index && !seen.has(d.index)).map((d) => d.weekday);
      if (missing.length) throw new ToolError(`The plan is missing: ${missing.join(', ')}.`);
      const conflicts = simulatePlan(week.days, plan, ctx.closet, ctx.day.index);
      if (conflicts.length)
        throw new ToolError(`Laundry clashes, nothing saved: ${conflicts.map((c) => describeConflict(week.days, c)).join('; ')}.`);
      week.plan = { days: plan, notes, revisions: week.plan?.revisions ?? [] };
      return {
        saved: true,
        days: week.days.slice(ctx.day.index).map((d) => {
          const r = scoreRules(plan[d.index], { ...d, weather: d.index === ctx.day.index ? d.weather : d.forecast }, freshCloset());
          return { weekday: d.weekday, rules_score: r.score, issues: r.checks.filter((c) => !c.passed).map((c) => c.note) };
        }),
      };
    },
  },
  {
    name: 'get_week_plan',
    description:
      'Your saved week plan: what was worn on past days, the plan for today and later days, any laundry clashes the plan now has, and how often it has changed.',
    input_schema: { type: 'object', properties: {} },
    run: (ctx) => {
      const week = needWeek(ctx);
      const plan = week.plan;
      if (!plan) return { plan: null, note: 'No plan yet.' };
      const conflicts = simulatePlan(week.days, plan.days, ctx.closet, ctx.day.index);
      return {
        today: week.days[ctx.day.index].weekday,
        days: week.days.map((d) => ({
          day: d.index,
          weekday: d.weekday,
          status: d.index < ctx.day.index ? 'worn' : d.index === ctx.day.index ? 'today' : 'planned',
          planned_forecast: `${d.forecast.tempC}°C, ${d.forecast.sky}`,
          items: plan.days[d.index] ?? {},
          note: plan.notes[d.index] ?? '',
        })),
        clashes: conflicts.map((c) => describeConflict(week.days, c)),
        revisions_so_far: plan.revisions.length,
      };
    },
  },
  {
    name: 'revise_plan',
    description:
      "Change the plan for one day (today or later), with a short reason the player will see. The change is saved even if it creates laundry clashes later in the week; the result lists any, so fix them with more revise_plan calls.",
    input_schema: {
      type: 'object',
      properties: {
        day: { type: 'integer', description: 'Day index, 0 = Monday' },
        items: outfitSchema,
        reason: { type: 'string', description: 'Why it changed, max 12 words' },
      },
      required: ['day', 'items', 'reason'],
    },
    run: (ctx, { day, items, reason }) => {
      const week = needWeek(ctx);
      if (!week.plan) throw new ToolError('There is no plan to revise yet.');
      const d = Number(day);
      if (!Number.isInteger(d) || d < ctx.day.index || d >= week.days.length)
        throw new ToolError(`You can only revise today or later (day ${ctx.day.index}–${week.days.length - 1}).`);
      const outfit = validateOutfit(ctx, items, { allowDirty: d !== ctx.day.index });
      const before = week.plan.days[d] ?? {};
      week.plan = withRevision(week.plan, { day: d, after: outfit, reason: String(reason ?? ''), by: 'mika', madeOn: ctx.day.index });
      const conflicts = simulatePlan(week.days, week.plan.days, ctx.closet, ctx.day.index);
      return {
        saved: true,
        change: `${week.days[d].weekday}: ${describeChange(before, outfit)}`,
        clashes: conflicts.map((c) => describeConflict(week.days, c)),
      };
    },
  },
];

function needWeek(ctx: AgentContext) {
  if (!ctx.week) throw new ToolError('Week planning is not available right now.');
  return ctx.week;
}

/** Tools offered on Sunday night, and each morning. */
export const PLANNING_TOOLS = ['get_forecast', 'recall_preferences', 'search_closet', 'draft_week_plan'];
export const DAY_TOOLS_WITH_PLAN = [
  'get_weather', 'get_week_plan', 'check_item', 'search_closet', 'recall_preferences', 'get_forecast', 'preview_outfit', 'revise_plan', 'propose_outfit',
];
export const DAY_TOOLS_NO_PLAN = ['get_weather', 'get_occasion', 'recall_preferences', 'search_closet', 'check_item', 'preview_outfit', 'propose_outfit'];

export const TOOL_BY_NAME = Object.fromEntries(TOOLS.map((t) => [t.name, t]));

/** Run a tool by name, turning ToolErrors into an error result the agent can read. */
export function runTool(ctx: AgentContext, name: string, input: Record<string, unknown>): { output: unknown; isError: boolean } {
  const tool = TOOL_BY_NAME[name];
  if (!tool) return { output: { error: `Unknown tool "${name}".` }, isError: true };
  try {
    return { output: tool.run(ctx, input ?? {}), isError: false };
  } catch (e) {
    if (e instanceof ToolError) return { output: { error: e.message }, isError: true };
    throw e;
  }
}
