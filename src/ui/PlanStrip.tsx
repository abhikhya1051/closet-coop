import type { DayResult } from '../game/session';
import type { Day, Outfit, WeekPlan } from '../game/types';
import { describeChange } from '../game/plan';
import { Character } from './Character';

interface Props {
  days: Day[];
  plan: WeekPlan | null;
  history: DayResult[];
  today: number;
  todayOutfit: Outfit;
  planning: boolean;
}

/** The week at a glance: what Mika wore, what she's wearing, and what she plans next. */
export function PlanStrip({ days, plan, history, today, todayOutfit, planning }: Props) {
  return (
    <ol className="plan" aria-label="Mika's week plan">
      {days.map((d) => {
        const done = history[d.index];
        const isToday = d.index === today && !done;
        const outfit = done ? done.worn : isToday && Object.keys(todayOutfit).length ? todayOutfit : plan?.days[d.index];
        const revs = plan?.revisions.filter((r) => r.day === d.index) ?? [];
        const mikaRevs = revs.filter((r) => r.by === 'mika');
        const playerRevs = revs.filter((r) => r.by === 'player');
        const w = done || isToday ? d.weather : d.forecast;
        const tip = [
          `${d.weekday}: ${d.occasion.label}`,
          plan?.notes[d.index] ? `Plan: ${plan.notes[d.index]}` : '',
          ...revs.map((r) => `${r.by === 'mika' ? 'Mika' : 'You'} on ${days[r.madeOn].weekday}: ${describeChange(r.before, r.after)} (${r.reason})`),
        ].filter(Boolean).join('\n');
        return (
          <li key={d.index} className={`pday ${isToday ? 'now' : done ? 'done' : ''}`} title={tip}>
            <div className="pday-head">
              <b>{d.weekday.slice(0, 3)}</b>
              <span className={done || isToday ? '' : 'fc'}>{w.tempC}° {w.sky}</span>
            </div>
            {outfit ? (
              <Character outfit={outfit} expression={done ? (done.total >= 80 ? 'happy' : done.total >= 60 ? 'unsure' : 'nope') : 'idle'} className="pmini" />
            ) : (
              <div className={`pmini ghost ${planning ? 'pulse' : ''}`} aria-hidden="true" />
            )}
            <span className="pocc">{d.occasion.label}</span>
            <div className="pbadges">
              {done && <span className="pb score">{done.total}</span>}
              {d.isLaundryDay && <span className="pb wash">Laundry</span>}
              {mikaRevs.length > 0 && <span className="pb changed">Re-planned</span>}
              {playerRevs.length > 0 && <span className="pb you">You restyled</span>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
