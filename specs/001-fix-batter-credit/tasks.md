---
description: "Implementation tasks for correct batter credit after substitutions"
---

# Tasks: Correct batter credit after substitutions

**Feature** [001](spec.md) · [Plan](plan.md) · [Research](research.md) · [Data model](data-model.md) · [Scoring contract](contracts/scoring.md) · [Validation guide](quickstart.md)

Paths in tasks are relative to the repository root. Each story has its own acceptance check. Within a phase, tasks marked [P] may run together as described below. Use the [constitution](../../.specify/memory/constitution.md) to guide regression coverage. Verify the original failure through the real scoring screen before changing production behavior.

## Phase 1 — Setup

- [X] T001 Run `npm ci` and `npm run check` with Node 24 against package.json and package-lock.json. Record any differences from the 234-test baseline in specs/001-fix-batter-credit/quickstart.md before adding dependencies.
- [X] T002 Add jsdom, @testing-library/react, @testing-library/dom, @testing-library/user-event and fake-indexeddb as dev dependencies in package.json and package-lock.json. Verify a clean install and keep the default Vitest environment for engine tests.

## Phase 2 — Shared foundation

- [X] T003 [P] Create src/pages/__tests__/GamePage.substitutions.test.tsx with file-scoped jsdom. Load fake-indexeddb/auto before the Dexie singleton. Seed isolated games, rosters and benches, mount the real GamePage at /game/:gameId via MemoryRouter, await roster loading and saved writes, and support remount before cleanup. Use the [repeatable game](quickstart.md#set-up-a-repeatable-game) as the baseline fixture.
- [X] T004 [P] Add explicit slot examples to src/engine/__tests__/scenarios-substitutions.test.ts for both teams, consecutive replacements, same-player position edits, ignored invalid indices and immutable inputs. Use fixed expected IDs. Exercise the existing lookup first and capture the failure where a position edit revives a removed player.
- [X] T005 In src/pages/__tests__/GamePage.substitutions.test.tsx, use SUB → Pinch Hit → Blake for Alex in slot one. Confirm the lineup updates and assert that At the Plate shows Blake. Run the test on the unmodified app and confirm it fails because Alex is still shown. Verify the failure is the wrong batter, independent of roster loading.
- [X] T006 Create src/engine/lineup.ts with pure resolveLineupSlots and active batter selection by half and engine index. Follow [data-model.md](data-model.md#existing-persisted-records) for Game.awayLineup, Game.homeLineup, Game.rules, Lineup.startingOrder, Lineup.substitutions, LineupSlot.playerId, LineupSlot.position, Substitution.orderSlot, Substitution.outPlayerId, Substitution.inPlayerId and Substitution.position. Apply the [derived rules](data-model.md#derived-values) for short orders, position edits and invalid slots.
- [X] T007 Replace the test-only currentSlots replay in src/engine/__tests__/scenarios-substitutions.test.ts with the production resolver. Use the actual outgoing occupant and position in makeSub, assert Alex → Blake → Casey explicitly and run the engine file. Pass only lineup and derived turn data into selection. Compare small and large fixtures with counted slot and substitution visits. Assert linear growth and zero accesses to events or pitch history with the same derived turn. Confirm T005 still exposes the disconnected UI.

**Checkpoint** The engine resolves the correct slot. The original page regression is still reproducible.

## Phase 3 — US1 · Score a pinch hitter's first play (P1, MVP)

**Goal** The lineup, pending play and saved result agree on the batter. Covers FR-001, FR-001a, FR-002, FR-003 and SC-001.

### Regression coverage

- [X] T008 [US1] Extract the reusable mounting, seeding, write-wait and cleanup helpers from src/pages/__tests__/GamePage.substitutions.test.tsx into src/pages/__tests__/gamePageFixture.tsx. Keep expected player IDs in the tests and verify T005 still fails for the original reason.
- [X] T009 [P] [US1] Extend src/pages/__tests__/GamePage.substitutions.test.tsx with the five outcomes for each side in [quickstart.md](quickstart.md). Use distinct IDs for players sharing a surname. Assert the active row, unchanged score and outs on substitution, saved IDs, replayed bases, individual credit and exactly one turn advance. Inspect Logs and Box separately, then Stats. Include a 2–1 inherited count and a single. After roster load, instrument Dexie reads and network requests through the batter display update. Require zero additional reads, requests or taps for selection. Exclude fixture assertions and the substitution write.
- [X] T010 [P] [US1] Add pending-play interaction tests in src/pages/__tests__/GamePage.pending-play.test.tsx using the shared fixture from T008 and file-scoped jsdom. Exercise [pending runners and Undo](quickstart.md#pending-runners-and-undo), including an open picker, tentative home and out destinations, both Back steps, SUB P, blocked top-bar Undo for any prior event and stale confirmation. Verify no saved or queued changes on rejection, unchanged pitch and runner state, continued lineup inspection and unrelated position changes, and release on normal submission, automatic home run or exit.

### Implementation

- [X] T011 [US1] In src/pages/GamePage.tsx and src/components/Scoring/AtBatPanel.tsx, pass the resolved batter and slot into the panel, remove the starter lookup and control the pitch, outcome and runners phases from GamePage. Keep live pitches local. Back from runners stays in outcome selection. Back to pitch entry removes only the in-play pitch. Reset on completion or exit.
- [X] T012 [P] [US1] Use the resolved ID for the display, automatic results, runner defaults and playBuilder input in src/components/Scoring/AtBatPanel.tsx. Check [data-model.md](data-model.md#existing-persisted-records) for PlayEvent.batterId, PlayEvent.runnerMovements, PlayEvent.pitchSequence, PlayEvent.inning and PlayEvent.halfInning across every path.
- [X] T013 [P] [US1] In src/pages/GamePage.tsx, use the controlled phase to guard the batting side’s active slot and pre-play runner IDs in both the lineup view and write handler. Disable game-level Undo throughout both pending phases and reject stale confirmation before mutation. Restore normal eligibility at pitch entry. Preserve the single write on acceptance under [data-model.md](data-model.md#existing-persisted-records) for Game.id and Game.events.
- [X] T014 [US1] In src/components/Scoring/LineupPanel.tsx, use the shared resolver and active slot for highlighting while retaining starter history. Disable replacements targeting the current batter or a protected runner, including open pickers, pinch hits, pinch runs, defensive subs and SUB P. Show how to finish or back out. Keep inspection and unrelated position changes available.
- [X] T015 [US1] In src/pages/__tests__/GamePage.substitutions.test.tsx, verify attribution for automatic home runs, errors, fielder's choice and dropped third strikes in addition to T009. Run `npm test -- src/pages/__tests__` and confirm the original regression and both pending-play exits pass.

**Independent test** Replace Alex with Blake, score a single and verify that Blake alone gets the hit and reaches first. Repeat all ten side/outcome combinations without extra scorer actions. During In Play, Back once from runners must keep the change blocked. Back again must restore pitch entry. Confirm a runner marked home stays protected and global Undo stays disabled until recording or backing out fully.

## Phase 4 — US2 · Keep the right player through the batting order (P2)

**Goal** Later turns follow replacements while earlier results stay intact. Covers FR-004, FR-005 and SC-002.

- [X] T016 [P] [US2] In src/engine/__tests__/scenarios-substitutions.test.ts, cover final-slot wrap, everyone-bats and short nonempty orders, a pitcher inside versus outside the rotation, opposing-side changes and a position-only swap. Verify the full order and unchanged original hit IDs.
- [X] T017 [P] [US2] In src/pages/__tests__/GamePage.substitutions.test.tsx, score Alex's double, run Blake at second, rotate to Blake for a hit, replace Blake on defense with Casey and score Casey's next turn. Check log, Box and Stats separately. Change a different slot mid-count and verify the current batter and count.
- [X] T018 [US2] After T017, add a failing two-way regression in src/pages/__tests__/GamePage.substitutions.test.tsx using the real StatsPage. Follow [the two-way scenario](quickstart.md#two-way-player-totals) on each side. Compare each game’s Box totals with the recorded results. Verify Stats player PA, hits and team average before and after substitution, with and without the team filter and across two games. Check that distinct plate appearances in one game still count.
- [X] T019 [P] [US2] In src/components/Scoring/LineupPanel.tsx, use the resolved outgoing player for chained changes, capture the pinch runner's occupied base and verify the change and event agree. Follow [data-model.md](data-model.md#existing-persisted-records) for Substitution.type, Substitution.inning, Substitution.outs, Substitution.orderSlot, Substitution.outPlayerId, Substitution.inPlayerId and Substitution.position. Keep position-only changes distinct.
- [X] T020 [P] [US2] Replace the duplicate getCurrentSlots in src/components/Scoring/PositionChangePanel.tsx with the shared resolver. Preserve slot indices and defensive swap behavior without adding a new screen.
- [X] T021 [P] [US2] In src/pages/StatsPage.tsx, collect each game’s starters and incoming players in a fresh set per side before accumulating batting totals. Follow [data-model.md](data-model.md#existing-persisted-records) for Game.id, Game.awayLineup, Game.homeLineup, Game.events, Lineup.startingOrder, Lineup.substitutions, LineupSlot.playerId and Substitution.inPlayerId, and [the aggregation rule](data-model.md#derived-values). Keep all roles and saved events intact.
- [X] T022 [US2] Run `npm test -- src/engine/__tests__/scenarios-substitutions.test.ts src/pages/__tests__` and check the rotation cases in specs/001-fix-batter-credit/quickstart.md for baseball and softball. Verify T018 passes and unrelated changes preserve the active slot and all previous credits.

**Independent test** Start with a fresh game. After the double, pinch run and defensive replacement, Alex keeps the double, Blake keeps the later hit and Casey gets only the next result. Separately confirm a pitcher who also bats contributes a single once per game across two games.

**T022 verification** · The production preview passed the baseball and softball rotation checks in headless Chrome 159.0.8154.108 at 390 × 844. Isolated games covered the pinch runner, chained defensive change and undo, Logs, Box, Stats, position swap, opposing substitution, nonbatting pitcher change and final-slot wrap at 2–1. The automated page tests covered two-way totals for both teams across two games. Offline reopening remains part of T029.

## Phase 5 — US3 · Recover the correct batter (P3)

**Goal** Restore the correct player after reopening or undoing, preserving pitches on substitution undo. Covers FR-006 and SC-003.

- [X] T023 [P] [US3] In src/engine/__tests__/scenarios-substitutions.test.ts, exercise undoLastEventWithLineup with chained changes and a remaining same-player position edit after undo. Verify the previous occupant returns and earlier plays and the opposite lineup stay unchanged.
- [X] T024 [P] [US3] In src/pages/__tests__/GamePage.substitutions.test.tsx, cover the four Story 3 scenarios. Remount after saved substitution and after the hit, undo hit then sub, undo Casey to Blake, and exercise 2–1 → substitute → ball → Undo → Undo Pitch. Assert player, bases, saved totals, pitch sequence and pitcher total at each applicable step.
- [X] T025 [US3] In src/pages/GamePage.tsx, verify and retain the inning, half and batting-index key through occupant changes. Reuse undoLastEventWithLineup and pitchesToRestoreAfterUndo for completed appearances. Preserve the mounted panel's live pitches on substitution undo per [data-model.md](data-model.md#lifecycle-and-invariants) for PlayEvent.pitchSequence. Make only corrections needed by T023–T024.
- [X] T026 [US3] Run the recovery cases in src/pages/__tests__/GamePage.substitutions.test.tsx. Verify Alex returns at 3–1 with four pitches and separate Undo Pitch restores 2–1 with three. Confirm a saved substitution or hit survives remount without duplication.

**Independent test** Reopen after a saved pinch-hit single and undo twice. Expect Blake, then Alex, with no hit or runner left. Separately undo a mid-count replacement and check that only Undo Pitch removes a pitch.

**T026 verification** · All five page recovery cases passed with the existing GamePage key and undo helpers. Headless Chrome 159.0.8154.108 served the production preview from the service worker while offline. Reopening through Games preserved the substitution and the single in both baseball and softball. Undo restored Blake, then Alex, and removed the hit and runner. The chained substitution and 3–1 count checks also passed offline. Connectivity was restored after each run.

## Phase 6 — Release checks and documentation

- [X] T027 [P] Document the scoring fix, pending runner and Undo restrictions, two-way player totals and count preservation under Unreleased in docs/CHANGELOG.md. Explain that earlier recorded credits stay intact.
- [X] T028 [P] Run `npm run check` from package.json. Verify lint, engine and interaction tests, both TypeScript projects and the production PWA build pass.
- [X] T029 Run `npm run preview` and complete specs/001-fix-batter-credit/quickstart.md against the production build in an isolated browser profile. Confirm service-worker control, go offline, reopen each saved state via Games and repeat the undo checks. Record the browser, outcomes and any unverified cases in the review.

## Phase 7 — Review follow-up

- [X] T030 Reproduce the five review findings in src/pages/__tests__/GamePage.pending-play.test.tsx and GamePage.substitutions.test.tsx before changing scoring code.
- [X] T031 In GamePage and BetweenABPanel, discard stale wild pitch and passed ball decisions on substitution or Undo. Verify saved movements and Box runs.
- [X] T032 In GamePage and LineupPanel, restrict offensive substitutions to batting slots and pinch runs to current runners. Recheck the selection at save and retire stale pickers.
- [X] T033 Use the resolved fielding pitcher for pickoffs and pitch counts. Test changes by either team, position swaps, earlier games, reload and Undo.
- [X] T034 Repeat `npm run check` and the production browser checks in quickstart.md, including the review cases.
- [X] T035 Record the acceptance results, scoring contract and compatibility decisions in this spec and update docs/CHANGELOG.md.

## Dependencies and execution order

Complete setup and the shared foundation first. In each story run the new tests before changing production code and confirm any failure reflects the intended regression. US1 supplies live batter selection for US2 and US3. US3 uses US2's chained replacement scenario. Finish both before release checks.

```text
T001 → T002 → (T003 + T004) → T005 → T006 → T007
US1   T008 → (T009 + T010) → T011 → (T012 + T013) → T014 → T015
US2   (T016 + T017) → T018 → (T019 + T020 + T021) → T022
US3   (T023 + T024) → T025 → T026
Final (T027 + T028) → T029
Review T030 → T031 → T032 → T033 → T034 → T035
```

## Parallel examples

- **US1** Run the credit matrix and pending-play tests in separate files after extracting the fixture. Then work on event attribution and the page's write guard in separate components after phase control is in place.
- **US2** Exercise engine rotation and page history together. After T018 the two lineup panels and Stats aggregation can be updated independently.
- **US3** Test the engine's undo history alongside the page's database remount and live-count flows.

## Implementation strategy

Deliver US1 as the first demonstrable increment after setup and foundation. Require the observed failure before the fix, then verify the ten cases and pending-play contract. Add rotation and history next, then recovery. Keep earlier checks passing at each checkpoint. Leave historical corrections, storage migrations and recovery of unsaved pitches across reload outside 001.
