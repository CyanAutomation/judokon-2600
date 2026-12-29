# judokon-2600 Documentation

## Project overview

judokon-2600 is a terminal-style, text-first battle simulator for JU-DO-KON! Classic Battle, built with TypeScript and Vite. Players select stats to compare against opponents drawn from the public Budokon catalogue API. Two game modes are available: **Classic** (fresh pair each round) and **Champion** (player judoka persists while opponents rotate). Matches resolve by comparing single stats per round until one side reaches the target score or 25 rounds expire. The match summary ranks stats by wins, then win rate, then display order to recommend a best stat. Sound effects (keyboard ticks and outcome beeps) and replay seeds are optional features.

## Local setup

Prerequisites: Node.js >= 26.0.0 < 27.

```sh
npm ci            # install locked dependencies
npm run dev       # start the Vite development server
npm run dev:sim   # use the local synthetic Budokon draw simulator
npm run dev:chaos # use local fixtures with a one-shot Budokon fault
npm run check     # lint + test + build quality gate
npm run build     # production build (tsc + vite build)
npm run test:e2e:chaos # exercise a local failure and recovery in Chromium
```

The development server serves the SPA at port 5173. `npm run dev` uses the live Budokon API; `npm run dev:sim` selects the simulator explicitly and serves offline draws from fictional fixtures; `npm run dev:chaos` injects a one-shot fault before using those fixtures. Production builds always select the live transport. The [simulator guide](budokon-simulator.md) describes fixtures, fault profiles, browser-test reuse, and differences from Budokon. Tests run via Vitest (`npm run test`).

## Repository layout

| Directory / File | Purpose |
| --- | --- |
| `src/api/` | Budokon client, live transport, caching, request/response validation, shared types (`StatKey`, `Judoka`, `Stats`) |
| `src/dev/budokon-simulator/` | Development-only simulated and fault-injected transports, profiles, typed fixtures, and tests |
| `src/audio.ts` | Sound-effect layer: keyboard tick and outcome beep synthesis via Web Audio API |
| `src/game/` | Core logic — `game.ts` (match creation, stat resolution, summary ranking), `orchestrator.ts` (draw buffer, round advancement, seed management) |
| `src/game/progression.ts` | Pure Player XP reward rules, versioned profile types, and the replacement-friendly local progression store contract |
| `src/main.ts` | Application bootstrap: state init, audio setup, dependency wiring |
| `src/pwa/` and `src/sw.js` | Production service-worker registration, update prompting, and the precached app shell |
| `src/state.ts` | Game-state type definitions, persistence helpers, and setup-step tracking |
| `src/ui/` | Rendering components, event handlers, input controls, templates for intro/match screens |
| `src/ui/components/player-progression.ts` | Reusable setup metrics, match XP summary, and progression reset dialog |
| `docs/player-progression.md` | Player XP API, storage consistency, migration, retention, and local API-boundary contract |
| `docs/test-contracts.md` | Stable requirement IDs for user-visible UI and gameplay test contracts |
| `docs/snackbar-plan.md` | Notification event policy, reserved layout, accessibility, and validation |
| `docs/caching.md` | Cache policies, observability, and runtime cache behavior |
| `.github/skills/` | Repository-specific contributor guidance: [general contribution](../.github/skills/judokon-contributor/SKILL.md), [UI accessibility](../.github/skills/judokon-ui-accessibility/SKILL.md), [testing](../.github/skills/judokon-testing/SKILL.md), [tactical assessment](../.github/skills/tactical-assessment/SKILL.md), [GitHub Actions](../.github/skills/github-actions-workflows/SKILL.md), and [Fallow](../.github/skills/fallow/SKILL.md) |
| [A2UI renderer](a2ui.md) | A2UI catalog boundary, reusable DOM primitives, host data model, rendering and fallback behavior |
| `package.json` | Dependency declarations and scripts (`dev`, `build`, `test`, `lint`, `check`) |
| `tsconfig.app.json` | TypeScript compilation targets for the application bundle |
| `vite.config.ts` | Vite build config; Vitest environment set to jsdom |
| `vercel.json` | Vercel deployment directives (framework, build command, output path, cache and security headers) |

## Key modules

- `src/game/orchestrator.ts` — Draw batch size of 6 judoka, 14 weight classes (−48 through +100 plus +78/+100 overweights), match lengths [3, 5, 10], and 650 ms resolution delay before revealing results.
- `src/game/game.ts` — `selectStat` compares player vs opponent values; `matchSummary` computes champion streak as consecutive trailing wins; `selectBestStat` sorts by wins desc, win rate desc, STAT_KEYS index asc.
- `src/ui/keyboardHandlers.ts` — Full keymap: mode (C/H), division (A/W), length (arrows/1–3), stat selection (1–5), next/replay (Enter/Space), quit (Esc/Q).
