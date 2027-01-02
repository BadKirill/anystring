# Anystring knowledge index (agent entry)

Portable protocol (all tools): [`AGENT_PROTOCOL.md`](AGENT_PROTOCOL.md)

**Read this first** on any code-change request. Do **not** scan the whole repo.
Route via tags → open only matching **local** area pages → open source files from
the file map. Local `docs/knowledge/` is the General Wiki snapshot base — do not
open Notion for ordinary indexing. After structural changes: `npm run knowledge:refresh`,
update docs, `npm run knowledge:check`. External Wiki only on explicit request
(+ read-back). No commit/PR wiki automation.

## Selective reading protocol

1. Classify the task (tags below).
2. Open `docs/knowledge/areas/<page>.md` for each matched tag (usually 1–3 pages).
3. Open only listed source files; prefer tests next to modules you touch.
4. Skip unrelated layers. `src/core/` stays pure TS — never import platform code into it.
5. If the change adds/renames modules, public APIs, storage keys, audio constants,
   UI flows, or CI — update `CATALOG.md`, `graph.json`, affected area pages, then
   run `npm run knowledge:check` (local only).

Machine graph: [`graph.json`](graph.json) · Human catalog: [`CATALOG.md`](CATALOG.md)

Validate locally: `npm run knowledge:check` (also part of `npm run check` and CI).
Refresh inventory: `npm run knowledge:refresh`.

## Tag → area routing

| Tags / task keywords                                                                                                      | Read                                                           |
| ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| pitch, mic, capture-health, worklet, clarity, AGC, noise-floor, reference tone, start/stop, autostart                     | [audio.md](areas/audio.md)                                     |
| note, MIDI, Hz, cents, octave, nearestPitch, concert-pitch                                                                | [core-music.md](areas/core-music.md)                           |
| stabilizer, pluck synth, jitter, lock                                                                                     | [core-signal.md](areas/core-signal.md)                         |
| manual-guard, capo, intonation, tuning, preset, analyzer, string target, chromatic, custom draft, My tunings, string lock | [core-tunings.md](areas/core-tunings.md)                       |
| analytics, telemetry, attempts, funnel, review prompt, opt-out, TelemetryDeck                                             | [analytics.md](areas/analytics.md)                             |
| gauge, sheet, picker, swipe, InstallHint, UI copy, screen tabs, splash                                                    | [components.md](areas/components.md)                           |
| useTunerState, draft save, manual/auto string, Strings/Chromatic screen, checkmarks                                       | [state.md](areas/state.md)                                     |
| localStorage, v2 keys, migrate, persist                                                                                   | [storage.md](areas/storage.md)                                 |
| vitest, playwright, stub mic, e2e, maestro, WebView diagnostics, coverage                                                 | [testing.md](areas/testing.md)                                 |
| CI, performance, deploy, Pages, workflows, tuner lifetime                                                                 | [ci-cd.md](areas/ci-cd.md)                                     |
| Capacitor, iOS, Android, native build, permissions, store submission                                                      | [native-shell.md](areas/native-shell.md)                       |
| eslint, prettier, complexity, stack limits                                                                                | [patterns-and-rules.md](areas/patterns-and-rules.md)           |
| vite, PWA, tsconfig, package scripts                                                                                      | [tooling.md](areas/tooling.md)                                 |
| architecture, data flow, layers                                                                                           | [architecture.md](areas/architecture.md)                       |
| SDD, TDD, SOLID, Linus, spec, red-green-refactor, how to write code                                                       | [sdd-tdd.md](areas/sdd-tdd.md)                                 |
| edge case, edge-case coverage, 80% catalog                                                                                | [sdd-tdd.md](areas/sdd-tdd.md), [testing.md](areas/testing.md) |
| capture lifetime, cancel microphone startup, pending permission, track cleanup                                            | [audio.md](areas/audio.md)                                     |
| “where is file X?” / full inventory                                                                                       | [file-index.md](areas/file-index.md)                           |

## Hard constraints (always)

- **SDD + TDD** (Linus taste + SOLID): spec → failing test → implement → refactor.
  See [sdd-tdd.md](areas/sdd-tdd.md).
- Mic: `echoCancellation`, `noiseSuppression`, `autoGainControl` **false**.
- Pitch window: **8192** samples (bass ~43 Hz).
- Functions ≤ 50 lines; complexity/cognitive ≤ 10; nesting ≤ 3.
- Edge-case coverage ≥ 80% (`src/quality/edgeCases.ts`). New features add their
  boundaries to that catalog with tests.
- No `any`, `!`, `@ts-ignore`. Prefer pure data + functions.
- `npm run check` before finishing.
- Branch + PR per change; no drive-by docs unless asked (except this knowledge tree when it must stay accurate).

## External Wiki (explicit only)

Local base: `docs/knowledge/` (General Wiki snapshot). Ordinary indexing never
calls Notion.

| Mirror | URL                                                                    | Command (manual)           |
| ------ | ---------------------------------------------------------------------- | -------------------------- |
| GitHub | https://github.com/BadKirill/anystring/wiki                            | `npm run knowledge:wiki`   |
| Notion | https://app.notion.com/p/Anytune-Wiki-3a57e1830c32800c8d3be98bdb534bc4 | `npm run knowledge:notion` |

Run these **only** when the user asks. Afterward: **read-back** the remote page.
No commit/PR automation for wiki sync.
