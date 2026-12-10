# Closet Co-op

**[▶ Play the live demo](https://claude.ai/artifact/JSnb44TRaBC3XJ3a1fTVb2)**: choose *Agent → Claude* to watch a real Claude agent play Mika on your own Claude account, or stay on the free mock agent.

A cozy co-op dress-up game where the main character is an AI agent.

On Sunday night Mika plans a whole week of outfits from a fuzzy **forecast**, each day's **occasion**, and the **laundry schedule**. Each morning she checks the plan against the real weather and what's actually clean, and revises it when reality disagrees. You're her co-stylist: swap pieces, veto her picks, and she'll react — agreeing, pushing back with a reason, or suggesting a compromise. Then a rules engine and a style judge score the day, the clothes get worn, and Mika remembers what you like.

The point of the project is the agent, not the paper doll: every decision Mika makes goes through real tool calls you can watch in the **Agent reasoning** panel.

## Play

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 41 tests: rules, tools, week planning, mock agent, Claude provider, API client
npm run build      # static build in dist/ (GitHub Pages, Netlify, Vercel)
```

Three agent modes, same tools, same trace:

| Mode | What runs Mika | Needs |
| --- | --- | --- |
| Mock (default) | A rule-based planner that walks the full tool loop | Nothing |
| Claude on claude.ai | Claude via the artifact `sample` capability, with page-side tools | A Claude account (the demo link) |
| Claude API | Claude Messages API with tool use, called from the browser | Your API key (kept in memory only) |

## How the agent works

```
UI (React)
 ├─ Dressing room: Mika (layered SVG) + weather window + speech bubble
 ├─ Closet rails (clean / worn / in the laundry)
 └─ Agent reasoning panel (live trace of thoughts and tool calls)
Game state ── week of 7 days, closet wear, laundry on Thursday, memory
Agent layer ── AgentProvider { propose, react, judge }
 ├─ MockProvider   (src/agent/mockProvider.ts)
 └─ ClaudeProvider (src/agent/claudeProvider.ts) over an LlmClient
     ├─ SampleClient    (claude.ai artifact runtime)
     └─ AnthropicClient (direct Messages API tool-use loop)
Tools (src/agent/tools.ts) ── get_forecast · draft_week_plan · get_week_plan · revise_plan ·
                              get_weather · get_occasion · recall_preferences ·
                              search_closet · check_item · preview_outfit · propose_outfit
Scoring ── rules engine 60% (src/game/rules.ts) + style judge 40% (LLM or mock)
```

**Two planning horizons.** On Sunday night the agent calls `get_forecast` and `draft_week_plan`, which plays the plan forward through the laundry rules (tops dirty after one wear, bottoms after three, laundry on Thursday) and rejects any plan that needs a dirty item, listing each clash. Each morning it calls `get_week_plan` and `get_weather`. If the forecast was wrong, or the player wore something planned for later, it calls `revise_plan` with a reason, then repairs any later days the change breaks. Every change is kept as a revision, so the week strip and the end-of-week summary can show who changed what and why.

**The daily loop.** Each day the agent gathers context (weather, occasion, its own tastes and memory), searches the closet, drafts an outfit, checks it with `preview_outfit`, and commits with `propose_outfit`. The tools are the only way to touch game state, so the agent can't invent clothes.

**Errors are part of the design.** `propose_outfit` refuses dirty items, wrong slots, unknown ids, and missing pieces, with a message the agent can act on ("Cashmere knit is dirty and in the laundry pile. Pick something clean."). The Claude agent gets these back as tool errors and re-plans. The mock agent deliberately plans before checking item conditions, so its trace shows the same recovery.

**Deterministic where it should be, generative where it helps.** Warmth, rain protection, dress code, completeness, and cleanliness are hard rules in code, unit tested, and the same in every mode. Taste (color harmony, vibe, repeats) goes to the judge: Claude when available, a rule-based judge otherwise.

**Graceful degradation.** If Claude finishes without proposing, returns junk JSON, or the viewer declines access, the game falls back to the mock agent or the mock judge and says so in the trace. A day is never blocked on the network.

**Memory.** After each day the game records vetoed items and the player's own additions, and turns repeated patterns into short facts ("The player keeps swapping out the red scarf."). The agent reads them through `recall_preferences`, and they nudge the mock planner's scoring.

## Project layout

```
src/
  data/       items (33), occasions (9), persona
  game/       types, seeded week + fuzzy forecast, rules engine, closet wear, plan simulation, session
  agent/      tools, mock agent + week planner, Claude provider, LLM clients, taste + mock judge, phrase bank
  ui/         Character (layered SVG + 5 expressions), week plan strip, weather window, reasoning trace
  App.tsx     game flow: planning → thinking → styling → reacting → judging → result → week summary
```

## Ideas for next steps

- Multiple characters with different personas styling each other.
- Save the week to local storage, and share a lookbook link.
- Evals: run 100 seeded weeks per provider and compare rules scores, error recoveries, and tool-call counts.
