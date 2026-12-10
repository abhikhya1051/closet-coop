import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClaudeProvider } from './agent/claudeProvider';
import { AnthropicClient, detectSample, SampleClient, type Speed } from './agent/llm';
import { MockProvider } from './agent/mockProvider';
import type { AgentContext, AgentProvider, Proposal, Reaction, TraceEvent } from './agent/types';
import { ITEMS, getItem } from './data/items';
import { needsRainGear, scoreRules, totalWarmth, warmthTarget } from './game/rules';
import { beginDay, currentDay, finishDay, newGame, yesterdayOutfit, type DayResult, type GameState } from './game/session';
import type { Item, Outfit, Slot, WeekPlan } from './game/types';
import { describeChange } from './game/plan';
import { REQUIRED_SLOTS, SLOTS } from './game/types';
import { Character, ItemThumb, type Expression } from './ui/Character';
import { PlanStrip } from './ui/PlanStrip';
import { Reasoning } from './ui/Reasoning';
import { WeatherWindow } from './ui/Window';

type Phase = 'planning' | 'thinking' | 'styling' | 'reacting' | 'judging' | 'result' | 'summary';
type Mode = 'mock' | 'claude';
type SampleFn = Awaited<ReturnType<typeof detectSample>>;

const SLOT_LABEL: Record<Slot, string> = { top: 'Tops', bottom: 'Bottoms', outer: 'Outerwear', shoes: 'Shoes', accessory: 'Extras' };
const SKY_LABEL = { sunny: 'Sunny', cloudy: 'Cloudy', rain: 'Rain', snow: 'Snow', windy: 'Windy' };
const MOCK = new MockProvider();

const newSeed = () => Math.floor(Math.random() * 1_000_000);
const sameOutfit = (a: Outfit, b: Outfit) => SLOTS.every((s) => (a[s] ?? null) === (b[s] ?? null));

export default function App() {
  const [game, setGame] = useState<GameState>(() => beginDay(newGame(newSeed())));
  const [phase, setPhase] = useState<Phase>('planning');
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [outfit, setOutfit] = useState<Outfit>({});
  const [reaction, setReaction] = useState<Reaction | null>(null);
  const [trace, setTrace] = useState<TraceEvent[]>([]);
  const [result, setResult] = useState<DayResult | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [mode, setMode] = useState<Mode>('mock');
  const [speed, setSpeed] = useState<Speed>('quick');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('claude-sonnet-5-5');
  const [sample, setSample] = useState<SampleFn>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showTrace, setShowTrace] = useState(true);

  const runId = useRef(0);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    let live = true;
    detectSample().then((s) => live && setSample(() => s));
    return () => {
      live = false;
    };
  }, []);

  const provider: AgentProvider = useMemo(() => {
    if (mode === 'claude') {
      if (sample) return new ClaudeProvider(new SampleClient(sample, speed));
      if (apiKey.trim()) return new ClaudeProvider(new AnthropicClient(apiKey.trim(), model));
    }
    return MOCK;
  }, [mode, sample, speed, apiKey, model]);

  const day = currentDay(game);
  const ctx: AgentContext | null = day
    ? { day, closet: game.closet, memory: game.memory, persona: game.persona, yesterday: yesterdayOutfit(game) }
    : null;

  const push = useCallback((e: TraceEvent) => setTrace((t) => [...t, e]), []);
  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 2600);
  };

  const failMsg = (e: unknown) => (e as { code?: string }).code ?? (e as Error).message ?? 'unknown error';
  const copyPlan = (p: WeekPlan | null) => (p ? structuredClone(p) : null);

  // Sunday night: Mika plans the week.
  useEffect(() => {
    if (phase !== 'planning' || !ctx) return;
    const id = ++runId.current;
    const ctl = new AbortController();
    abort.current = ctl;
    const guarded = (e: TraceEvent) => id === runId.current && push(e);
    (async () => {
      const week = { days: game.days, plan: null as WeekPlan | null };
      let plan: WeekPlan;
      try {
        plan = await provider.planWeek({ ...ctx, week }, guarded, ctl.signal);
      } catch (e) {
        if (id !== runId.current) return;
        guarded({ kind: 'info', text: `${provider.label} couldn't finish the plan (${failMsg(e)}). The mock agent is planning instead.` });
        week.plan = null;
        plan = await MOCK.planWeek({ ...ctx, week }, guarded);
      }
      if (id !== runId.current) return;
      setGame((g) => ({ ...g, plan }));
      setTrace((t) => [...t, { kind: 'info', text: 'Monday morning.' }]);
      setPhase('thinking');
    })();
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, game.seed]);

  // Each morning: Mika checks her plan and proposes.
  useEffect(() => {
    if (phase !== 'thinking' || !ctx) return;
    const id = ++runId.current;
    const ctl = new AbortController();
    abort.current = ctl;
    const guarded = (e: TraceEvent) => id === runId.current && push(e);
    (async () => {
      // The agent edits a copy of the plan; it's only kept if the day's proposal succeeds.
      const week = { days: game.days, plan: copyPlan(game.plan) };
      let p: Proposal;
      try {
        p = await provider.propose({ ...ctx, week }, guarded, ctl.signal);
      } catch (e) {
        if (id !== runId.current) return;
        guarded({ kind: 'info', text: `${provider.label} couldn't finish (${failMsg(e)}). The mock agent is taking over for today.` });
        week.plan = copyPlan(game.plan);
        p = await MOCK.propose({ ...ctx, week }, guarded);
      }
      if (id !== runId.current) return;
      setGame((g) => ({ ...g, plan: week.plan }));
      setProposal(p);
      setOutfit(p.outfit);
      setReaction(null);
      setPhase('styling');
    })();
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, game.dayIndex, game.seed]);

  const changed = proposal ? !sameOutfit(proposal.outfit, outfit) : false;
  const liveRules = day ? scoreRules(outfit, day, game.closet) : null;

  function toggle(item: Item) {
    if (phase !== 'styling') return;
    const state = game.closet[item.id];
    if (state.condition === 'dirty') {
      flash(`${item.name} is in the laundry pile.`);
      return;
    }
    setOutfit((o) => {
      if (o[item.slot] === item.id) {
        if (REQUIRED_SLOTS.includes(item.slot)) {
          flash(`Mika needs ${item.slot === 'shoes' ? 'shoes' : `a ${item.slot}`}. Pick another one to swap.`);
          return o;
        }
        const n = { ...o };
        delete n[item.slot];
        return n;
      }
      return { ...o, [item.slot]: item.id };
    });
  }

  async function askMika() {
    if (!ctx || !proposal) return;
    setPhase('reacting');
    const r = await provider.react(ctx, proposal, outfit, push);
    setReaction(r);
    setPhase('styling');
  }

  function acceptCounter() {
    if (!reaction?.counter) return;
    const { slot, itemId } = reaction.counter;
    setOutfit((o) => ({ ...o, [slot]: itemId }));
    setReaction({ mood: 'happy', line: 'Thank you! Much better.' });
  }

  async function headOut() {
    if (!ctx || !proposal) return;
    setPhase('judging');
    const j = await provider.judge(ctx, outfit, push);
    const next = finishDay(game, proposal.outfit, outfit, j);
    setResult(next.history[next.history.length - 1]);
    setGame(next);
    setPhase('result');
  }

  function nextDay() {
    if (game.dayIndex >= game.days.length) {
      setPhase('summary');
      return;
    }
    const g = beginDay(game);
    setGame(g);
    setTrace(currentDay(g)?.isLaundryDay ? [{ kind: 'info', text: 'Laundry day! Everything in the closet is clean again.' }] : []);
    setProposal(null);
    setResult(null);
    setPhase('thinking');
  }

  function newWeek() {
    abort.current?.abort();
    runId.current++;
    setGame(beginDay(newGame(newSeed())));
    setTrace([]);
    setProposal(null);
    setResult(null);
    setReaction(null);
    setPhase('planning');
  }

  function retryDay() {
    if (phase !== 'styling' && phase !== 'thinking') return;
    abort.current?.abort();
    runId.current++;
    setTrace([{ kind: 'info', text: `Asking ${provider.label} again.` }]);
    setProposal(null);
    setReaction(null);
    if (phase === 'thinking') {
      // force the effect to re-run
      setPhase('styling');
      window.setTimeout(() => setPhase('thinking'), 0);
    } else setPhase('thinking');
  }

  // ----- What Mika looks and sounds like right now -----
  let expression: Expression = 'idle';
  let line = '';
  if (phase === 'planning') {
    expression = 'thinking';
    line = 'Sunday night. Planning my whole week…';
  } else if (phase === 'thinking') {
    expression = 'thinking';
    line = game.plan ? 'Checking my plan against the real weather…' : 'Hmm, let me look in my closet…';
  } else if (phase === 'reacting' || phase === 'judging') {
    expression = 'thinking';
    line = phase === 'judging' ? 'Okay, heading out! How did we do?' : 'Let me see what you did there…';
  } else if (phase === 'styling') {
    if (reaction) {
      expression = reaction.mood;
      line = reaction.line;
    } else if (proposal) {
      expression = changed ? 'idle' : 'happy';
      line = changed ? 'Ooh, changes. Ask me what I think, or just head out.' : proposal.line;
    }
  } else if (phase === 'result' && result) {
    expression = result.total >= 80 ? 'happy' : result.total >= 60 ? 'unsure' : 'nope';
    line = result.total >= 80 ? 'We nailed it!' : result.total >= 60 ? 'Not bad. Not our best.' : 'Well, that was a disaster. Tomorrow is a new day.';
  }

  if (phase === 'summary') return <Summary game={game} onNew={newWeek} />;

  const shownDay = phase === 'result' && result ? result.day : day!;
  const target = warmthTarget(shownDay.weather);
  const busy = phase === 'planning' || phase === 'thinking' || phase === 'reacting' || phase === 'judging';

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <h1>Closet Co-op</h1>
          <p>Style Mika together. She plans, you veto, she talks back.</p>
        </div>
        <div className="settings-wrap">
          <button className="chip" onClick={() => setSettingsOpen((o) => !o)} aria-expanded={settingsOpen}>
            Agent: {provider.id === 'mock' ? 'Mock' : 'Claude'}
          </button>
          {settingsOpen && (
            <div className="settings" role="dialog" aria-label="Agent settings">
              <fieldset>
                <legend>Who plays Mika?</legend>
                <label><input type="radio" name="mode" checked={mode === 'mock'} onChange={() => setMode('mock')} /> Mock agent: rule-based, instant, free</label>
                <label><input type="radio" name="mode" checked={mode === 'claude'} onChange={() => setMode('claude')} /> Claude: real tool-use agent</label>
              </fieldset>
              {mode === 'claude' && sample && (
                <fieldset>
                  <legend>Runs on your Claude account</legend>
                  <label><input type="radio" name="speed" checked={speed === 'quick'} onChange={() => setSpeed('quick')} /> Fast (a few seconds a day)</label>
                  <label><input type="radio" name="speed" checked={speed === 'default'} onChange={() => setSpeed('default')} /> Thoughtful (up to a minute)</label>
                  <p className="muted">Claude will ask you once to allow this page to use it.</p>
                </fieldset>
              )}
              {mode === 'claude' && !sample && (
                <fieldset>
                  <legend>Your Anthropic API key</legend>
                  <input type="password" placeholder="sk-ant-…" value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="off" />
                  <input type="text" value={model} onChange={(e) => setModel(e.target.value)} aria-label="Model id" />
                  <p className="muted">Kept in memory only, never saved. Without a key the mock agent plays.</p>
                </fieldset>
              )}
              <button className="btn small" onClick={() => { setSettingsOpen(false); retryDay(); }} disabled={phase !== 'styling'}>
                Re-plan today with this agent
              </button>
            </div>
          )}
        </div>
      </header>

      <PlanStrip
        days={game.days}
        plan={game.plan}
        history={game.history}
        today={shownDay.index}
        todayOutfit={phase === 'result' ? {} : outfit}
        planning={phase === 'planning'}
      />

      <main className="grid">
        <section className="stage" aria-label="Dressing room">
          <div className="room">
            <WeatherWindow weather={shownDay.weather} />
            <div className="daycard">
              <span className="weekday">{phase === 'planning' ? 'Sunday night' : shownDay.weekday}{shownDay.isLaundryDay && phase !== 'planning' ? ' · laundry day' : ''}</span>
              <strong>{shownDay.occasion.label}</strong>
              <span>
                {shownDay.weather.tempC}°C · {SKY_LABEL[shownDay.weather.sky]} · {shownDay.weather.rainChance}% rain
                {shownDay.weather.windKph >= 30 ? ` · ${shownDay.weather.windKph} km/h wind` : ''}
              </span>
            </div>
            <div className={`bubble ${expression}`} aria-live="polite">{line}</div>
            <Character outfit={phase === 'result' && result ? result.worn : outfit} expression={expression} className={`mika ${busy ? 'bob' : ''}`} />
            <div className="floor" />
          </div>

          {phase === 'result' && result ? (
            <ScoreCard r={result} onNext={nextDay} last={game.dayIndex >= game.days.length} />
          ) : (
            <div className="controls">
              <div className="meters">
                <Meter label="Warmth" value={totalWarmth(outfit)} lo={target[0]} hi={target[1]} max={18} />
                <div className="pill-row">
                  {needsRainGear(shownDay.weather) && <span className="pill">Rain gear needed</span>}
                  <span className="pill">Dress code {shownDay.occasion.formality[0]}–{shownDay.occasion.formality[1]}</span>
                  {liveRules && proposal && <span className="pill strong">Rules {liveRules.score}</span>}
                </div>
              </div>
              {reaction?.counter && phase === 'styling' && (
                <div className="counter">
                  <ItemThumb item={getItem(reaction.counter.itemId)} />
                  <div>
                    <b>Mika suggests the {getItem(reaction.counter.itemId).name.toLowerCase()}</b>
                    <span>{reaction.counter.why}</span>
                  </div>
                  <button className="btn small" onClick={acceptCounter}>Swap it in</button>
                </div>
              )}
              <div className="actions">
                <button className="btn ghost" onClick={askMika} disabled={phase !== 'styling' || !changed}>Ask Mika</button>
                <button className="btn ghost" onClick={() => proposal && setOutfit(proposal.outfit)} disabled={phase !== 'styling' || !changed}>Undo my changes</button>
                <button className="btn" onClick={headOut} disabled={phase !== 'styling'}>Head out</button>
              </div>
              {proposal && phase === 'styling' && <p className="reason"><b>Mika's reasoning:</b> {proposal.reason}</p>}
            </div>
          )}
        </section>

        <section className="closet" aria-label="Closet">
          <div className="sec-head">
            <h2>Closet</h2>
            <span className="muted">{phase === 'styling' ? 'Tap to swap. Tap an extra again to take it off.' : phase === 'planning' ? 'Mika is planning the week…' : busy ? 'Mika is busy…' : ''}</span>
          </div>
          {SLOTS.map((slot) => (
            <div key={slot} className="rail">
              <h3>{SLOT_LABEL[slot]}</h3>
              <div className="items">
                {ITEMS.filter((i) => i.slot === slot).map((i) => {
                  const st = game.closet[i.id];
                  const on = outfit[slot] === i.id && phase !== 'result';
                  const fromMika = proposal?.outfit[slot] === i.id;
                  return (
                    <button
                      key={i.id}
                      className={`item ${on ? 'on' : ''} ${st.condition}`}
                      onClick={() => toggle(i)}
                      disabled={phase !== 'styling'}
                      aria-pressed={on}
                      title={`${i.name} · warmth ${i.warmth} · formality ${i.formality}${i.waterproof ? ' · waterproof' : ''}`}
                    >
                      <ItemThumb item={i} />
                      <span className="iname">{i.name}</span>
                      {st.condition === 'dirty' && <span className="tag dirty">Laundry</span>}
                      {st.condition === 'worn' && <span className="tag">Worn {st.wears}×</span>}
                      {fromMika && phase === 'styling' && <span className="tag mika" title="Mika's pick">Mika</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>

        <section className={`brain ${showTrace ? '' : 'collapsed'}`} aria-label="Agent reasoning">
          <div className="sec-head">
            <h2>Agent reasoning</h2>
            <button className="chip" onClick={() => setShowTrace((s) => !s)} aria-expanded={showTrace}>{showTrace ? 'Hide' : 'Show'}</button>
          </div>
          {showTrace && (
            <>
              <p className="muted small">{provider.label}. Tap a tool call to see its raw input and output.</p>
              <Reasoning trace={trace} busy={busy} />
              {game.memory.learned.length > 0 && (
                <div className="memory">
                  <h3>What Mika has learned</h3>
                  <ul>{game.memory.learned.map((l) => <li key={l}>{l}</li>)}</ul>
                </div>
              )}
            </>
          )}
        </section>
      </main>

      {toast && <div className="toast" role="status">{toast}</div>}
      <footer className="foot">
        Week seed {game.seed} · {game.season} · <button className="link" onClick={newWeek}>Start a new week</button>
      </footer>
    </div>
  );
}

function Meter({ label, value, lo, hi, max }: { label: string; value: number; lo: number; hi: number; max: number }) {
  const pct = (n: number) => `${Math.min(100, (n / max) * 100)}%`;
  const state = value < lo ? 'cold' : value > hi ? 'hot' : 'ok';
  return (
    <div className="meter">
      <div className="meter-label">
        <span>{label}</span>
        <b className={state}>{value} {state === 'ok' ? '· just right' : state === 'cold' ? '· too cold' : '· too warm'}</b>
      </div>
      <div className="track">
        <div className="zone" style={{ left: pct(lo), width: `calc(${pct(hi)} - ${pct(lo)})` }} />
        <div className={`needle ${state}`} style={{ left: pct(value) }} />
      </div>
    </div>
  );
}

function ScoreCard({ r, onNext, last }: { r: DayResult; onNext: () => void; last: boolean }) {
  return (
    <div className="score">
      <div className="score-top">
        <div className="big">{r.total}</div>
        <div>
          <b>Day score</b>
          <span className="muted">Rules {r.rules.score} × 60% + style {r.judge.score} × 40% · you kept {Math.round(r.agreement * 100)}% of Mika's picks</span>
        </div>
      </div>
      <ul className="checks">
        {r.rules.checks.map((c) => (
          <li key={c.id} className={c.passed ? 'pass' : 'fail'}>
            <span className="cl">{c.label}</span>
            <span className="bar"><i style={{ width: `${(c.points / c.max) * 100}%` }} /></span>
            <span className="pts">{c.points}/{c.max}</span>
            <span className="note">{c.note}</span>
          </li>
        ))}
      </ul>
      <p className="critique"><b>Style judge:</b> {r.judge.critique}</p>
      <button className="btn" onClick={onNext}>{last ? 'See the week' : 'Next day'}</button>
    </div>
  );
}

function Summary({ game, onNew }: { game: GameState; onNew: () => void }) {
  const h = game.history;
  const avg = Math.round(h.reduce((s, d) => s + d.total, 0) / Math.max(1, h.length));
  const agree = Math.round((h.reduce((s, d) => s + d.agreement, 0) / Math.max(1, h.length)) * 100);
  const best = [...h].sort((a, b) => b.total - a.total)[0];
  const revs = game.plan?.revisions ?? [];
  const mikaRevs = revs.filter((r) => r.by === 'mika');
  const playerRevs = revs.filter((r) => r.by === 'player');
  const stuck = game.days.filter((d) => !revs.some((r) => r.day === d.index)).length;
  const title = avg >= 88 ? 'Style icons' : avg >= 75 ? 'A strong week' : avg >= 60 ? 'Getting there' : 'A chaotic week';
  return (
    <div className="app summary">
      <header className="top">
        <div className="brand">
          <h1>{title}</h1>
          <p>Week average {avg} · you kept {agree}% of Mika's picks · best day {best?.day.weekday} ({best?.total})</p>
        </div>
        <button className="btn" onClick={onNew}>Play another week</button>
      </header>
      <ol className="lookbook">
        {h.map((d) => (
          <li key={d.day.index}>
            <Character outfit={d.worn} expression={d.total >= 80 ? 'happy' : d.total >= 60 ? 'unsure' : 'nope'} className="mini" />
            <b>{d.day.weekday}</b>
            <span>{d.day.occasion.label}</span>
            <span className="muted">{d.day.weather.tempC}°C · {SKY_LABEL[d.day.weather.sky]}</span>
            <span className="score-chip">{d.total}</span>
          </li>
        ))}
      </ol>
      <div className="memory wide">
        <h3>How the plan held up</h3>
        <p className="plan-stats">
          Mika re-planned {mikaRevs.length} {mikaRevs.length === 1 ? 'day' : 'days'} on her own · you restyled {playerRevs.length} · {stuck} of 7 days went exactly to the Sunday-night plan
        </p>
        {revs.length > 0 && (
          <ul className="revs">
            {revs.map((r, i) => (
              <li key={i}>
                <b>{game.days[r.day].weekday}</b> <span className={`who ${r.by}`}>{r.by === 'mika' ? 'Mika' : 'You'}</span> {describeChange(r.before, r.after)}
                <span className="muted"> · {r.reason}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {game.memory.learned.length > 0 && (
        <div className="memory wide">
          <h3>What Mika learned about you</h3>
          <ul>{game.memory.learned.map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
