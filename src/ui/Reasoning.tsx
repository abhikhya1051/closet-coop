import { useEffect, useRef } from 'react';
import type { TraceEvent } from '../agent/types';

/** One-line summary of a tool result, so the trace reads like a story. */
function summarize(tool: string, output: unknown, isError?: boolean): string {
  const o = output as Record<string, any>;
  if (isError) return o?.error ?? 'error';
  switch (tool) {
    case 'get_weather':
      return `${o.tempC}°C, ${o.sky}, ${o.rainChance}% rain · warmth target ${o.warmth_target.min}–${o.warmth_target.max}${o.needs_rain_gear ? ' · rain gear needed' : ''}`;
    case 'get_occasion':
      return `${o.label} · formality ${o.formality.min}–${o.formality.max}`;
    case 'search_closet': {
      const dirty = (o.items as { condition: string }[]).filter((i) => i.condition === 'dirty').length;
      return `${o.count} items${dirty ? ` (${dirty} dirty)` : ''}`;
    }
    case 'check_item':
      return `${o.name}: ${o.condition}${o.wears_since_wash ? `, worn ${o.wears_since_wash}×` : ''}`;
    case 'recall_preferences':
      return `${o.learned.length} memories · ${o.player_vetoed.length} vetoed · ${o.player_added.length} player picks`;
    case 'preview_outfit':
      return `rules score ${o.score} · warmth ${o.total_warmth}`;
    case 'propose_outfit':
      return `proposal accepted · rules ${o.rules_score}`;
    case 'get_forecast': {
      const wet = (o.days as { weekday: string; needs_rain_gear: boolean }[]).filter((d) => d.needs_rain_gear).map((d) => d.weekday.slice(0, 3));
      return `${o.days.length} days${wet.length ? ` · rain likely ${wet.join(', ')}` : ' · dry week'}`;
    }
    case 'draft_week_plan': {
      const scores = (o.days as { rules_score: number }[]).map((d) => d.rules_score);
      return `plan saved for ${scores.length} days · avg rules ${Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)}`;
    }
    case 'get_week_plan':
      return o.plan === null ? 'no plan yet' : `${o.clashes.length ? o.clashes.join('; ') : 'no laundry clashes'} · ${o.revisions_so_far} changes so far`;
    case 'revise_plan':
      return `${o.change}${o.clashes.length ? ` · now clashes: ${o.clashes.join('; ')}` : ''}`;
    default:
      return 'ok';
  }
}

function compactArgs(input: unknown): string {
  if (!input || typeof input !== 'object' || !Object.keys(input).length) return '';
  const obj = { ...(input as Record<string, unknown>) };
  if ('line' in obj) delete obj.line;
  if ('reason' in obj) delete obj.reason;
  const s = JSON.stringify(obj);
  return s.length > 70 ? s.slice(0, 68) + '…' : s;
}

export function Reasoning({ trace, busy }: { trace: TraceEvent[]; busy: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Scroll only the trace panel, never the page.
    const el = box.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [trace.length]);

  const rows: { call: TraceEvent; result?: TraceEvent }[] = [];
  for (const e of trace) {
    if (e.kind === 'tool_result') {
      const open = [...rows].reverse().find((r) => r.call.kind === 'tool_call' && !r.result && r.call.tool === e.tool);
      if (open) open.result = e;
      else rows.push({ call: e });
    } else rows.push({ call: e });
  }

  return (
    <div className="trace" aria-live="polite" ref={box}>
      {rows.length === 0 && <p className="muted">The agent's steps show up here as it works.</p>}
      {rows.map(({ call, result }, i) => {
        if (call.kind === 'thought') return <p key={i} className="t-thought">{call.text}</p>;
        if (call.kind === 'info') return <p key={i} className="t-info">{call.text}</p>;
        if (call.kind === 'tool_call') {
          const err = result?.kind === 'tool_result' && result.isError;
          return (
            <details key={i} className={`t-tool${err ? ' err' : ''}`}>
              <summary>
                <code className="t-name">{call.tool}</code>
                <code className="t-args">{compactArgs(call.input)}</code>
                <span className="t-res">
                  {result?.kind === 'tool_result' ? summarize(call.tool, result.output, result.isError) : '…'}
                </span>
              </summary>
              <pre>{JSON.stringify({ input: call.input, output: result?.kind === 'tool_result' ? result.output : null }, null, 2)}</pre>
            </details>
          );
        }
        return null;
      })}
      {busy && <p className="t-busy"><span className="dot" /><span className="dot" /><span className="dot" /></p>}
    </div>
  );
}
