import type { Closet, Day, JudgeResult, Memory, Mood, Outfit, Persona, RulesResult, Slot, WeekPlan } from '../game/types';

export interface AgentContext {
  day: Day;
  closet: Closet;
  memory: Memory;
  persona: Persona;
  /** Yesterday's outfit, if any, so the agent can avoid repeats. */
  yesterday?: Outfit;
  /**
   * The whole week and Mika's plan. Plan tools write to `week.plan`, so
   * callers pass a copy and read the result back after the agent finishes.
   */
  week?: { days: Day[]; plan: WeekPlan | null };
}

export type TraceEvent =
  | { kind: 'thought'; text: string }
  | { kind: 'tool_call'; tool: string; input: unknown }
  | { kind: 'tool_result'; tool: string; output: unknown; isError?: boolean }
  | { kind: 'info'; text: string };

export type OnTrace = (e: TraceEvent) => void;

export interface Proposal {
  outfit: Outfit;
  reason: string;
  line: string;
  rules: RulesResult;
}

export interface Reaction {
  mood: Mood;
  line: string;
  /** A single-item counter suggestion the player can accept. */
  counter?: { slot: Slot; itemId: string; why: string };
}

export interface AgentProvider {
  readonly id: 'mock' | 'claude';
  readonly label: string;
  /** Sunday night: draft an outfit for every day of the week. */
  planWeek(ctx: AgentContext, onTrace: OnTrace, signal?: AbortSignal): Promise<WeekPlan>;
  /** Each morning: check the plan against reality, revise if needed, propose today's outfit. */
  propose(ctx: AgentContext, onTrace: OnTrace, signal?: AbortSignal): Promise<Proposal>;
  react(ctx: AgentContext, proposal: Proposal, playerOutfit: Outfit, onTrace: OnTrace): Promise<Reaction>;
  judge(ctx: AgentContext, outfit: Outfit, onTrace: OnTrace): Promise<JudgeResult>;
}
