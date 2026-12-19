# Implementation Plan: Correct batter credit after substitutions

**Branch**: `001-fix-batter-credit` | **Date**: 2026-12-18 | **Spec**: [spec.md](spec.md)

## Summary

Resolve the current batting slot from the team's starting order and substitutions once, then use the same identity for the lineup, at-bat display, saved batter and runner movements. Protect the batter and runners during a pending play and disable game-level Undo. Count each player’s results once per game even when they fill two roles. Preserve the live pitches when undoing a substitution at pitch entry. Preserve existing records. For new appearances, save the fielding pitcher’s ID alongside the batter’s ID so position swaps can be replayed accurately.

## Technical Context

| Area | Decision |
| --- | --- |
| Language and platform | TypeScript 5.9, React 19, React Router 7, Vite 8. Offline-first browser PWA for phones and desktop. Node 24 in CI. |
| Storage | Dexie 4 and IndexedDB. New appearances include an optional pitcher ID on the existing play record. No migration, new service or runtime dependency. |
| Tests | Vitest 4. Keep engine tests in Node. Add jsdom, @testing-library/react, @testing-library/dom, @testing-library/user-event and fake-indexeddb as dev dependencies for the page test. Pin compatible versions through the lockfile during implementation. |
| Performance and scale | Two lineups in one local game. After normal game replay, resolve the batter in linear time over slots and substitutions, independent of pitch history. Require zero extra taps, network calls or database reads for selection. |
| Boundaries | Existing eligibility, order size and inherited-count rules. Exclude historical repairs, pitch recovery across reload, DP/FLEX, new pitcher rules and a general browser test suite. |

## Constitution Check

Both reviews evaluate design compliance. Acceptance remains to be demonstrated during implementation.

| Principle | Before research | After design and planned proof |
| --- | --- | --- |
| I. Credit the right player | Pass · one active identity per turn | Pass · check ten side/outcome combinations, saved IDs, log, base occupancy and individual totals |
| II. Preserve history | Pass · leave saved results intact | Pass · replay existing lineups, test chained replacements, position edits, undo and reopen |
| III. Offline scoring | Pass · all decisions local | Pass · exercise Dexie remount and a production-preview offline reload |
| IV. Test scorer actions | Pass · reproduce through the real page | Pass · require a failing pinch-hit test before the fix and verify the two clarification paths |
| V. Single active spec | Pass · only 001 | Pass · keep test tooling scoped to this regression and leave later features on the roadmap |

No exceptions required. Run `npm run check` and the [acceptance guide](quickstart.md) before merge. Document the fix under Unreleased in [the changelog](../../docs/CHANGELOG.md).

## Project Structure

### Documentation

- [Research](research.md) records the evidence and alternatives.
- [Data model](data-model.md) defines slot identity, persisted history and undo.
- [Scoring contract](contracts/scoring.md) describes visible behavior and phase transitions.
- [Quickstart](quickstart.md) defines automated and manual checks.

### Source code

| Paths relative to the repository | Planned responsibility |
| --- | --- |
| `src/engine/lineup.ts` (new) | Pure slot resolution and active batter selection |
| `src/components/Scoring/LineupPanel.tsx`, `PositionChangePanel.tsx` | Replace duplicate slot lookups. Protect active replacement controls in the live lineup panel. |
| `src/pages/GamePage.tsx`, `src/components/Scoring/AtBatPanel.tsx` | Share active identity and scoring phase, guard updates and preserve mounted pitch state |
| `src/engine/__tests__/scenarios-substitutions.test.ts` | Exercise the production resolver and repair chained substitution fixtures |
| `src/pages/StatsPage.tsx` | Collect each participant’s game once per team for batting totals |
| `src/pages/__tests__/gamePageFixture.tsx` (new) | Shared router, roster, database and remount helpers |
| `src/pages/__tests__/GamePage.substitutions.test.tsx` (new) | First appearances, rotation, two-way totals, recovery and selection costs |
| `src/pages/__tests__/GamePage.pending-play.test.tsx` (new) | Pending batter and runner protection, Back transitions and global Undo |
| `package.json`, `package-lock.json` | Test-only dependencies |

## Implementation approach

### 1. Establish the failing behavior

Use a file-scoped jsdom environment. Load fake-indexeddb/auto before importing the Dexie singleton. Seed isolated games, teams and players including bench IDs. Mount GamePage in MemoryRouter at `/game/:gameId`. Await roster loading and saved writes, clean up between cases and remount against the same database for recovery. Drive the real controls. Use explicit expected player IDs independent of the function under test.

### 2. Share one lineup decision (FR-001 through FR-005)

Move slot resolution into the engine per the [data model](data-model.md). Derive the current side and index in GamePage and pass the resolved batter to AtBatPanel. Use the same active slot for lineup highlighting and guarding changes. Keep the existing starter and substitution history visible. Replace the test-only slot replay and make chained fixtures identify the actual outgoing player.

Check every event path, including automatic walks, HBP, strikeouts, home runs and the shared play builder. Assert that runner defaults and saved batter movements use the same ID. Check errors, fielder's choice and dropped third strikes alongside the ten core cases. Preserve prior event IDs and read historical totals from events. Verify Stats and Box independently.

In StatsPage, build a fresh set of player IDs per game and side from starters and incoming replacements before appending the game to each participant's totals. Preserve all appearances in that game and repeat for every other game. Verify each side and the all-teams view against the existing Box totals. Do not change DH eligibility or collapse batting slots.

For the resolver test, use the same lineup and derived turn with short and long pitch histories. Check that selection never accesses events or pitches. Count slot and substitution visits to catch repeated scans. In the page test observe reads and network requests after roster load through the updated batter display, excluding test queries and the expected substitution write. Assert no batter reselection or confirmation tap is needed.

### 3. Protect pending plays (FR-001a)

Lift the existing pitch/outcome/runners phase to GamePage as one controlled value. Keep pitch arrays and runner choices local to AtBatPanel. Reset the phase on completion, final Back and exit from live scoring. Runner Back returns to outcome. Avoid a second lock flag. The [contract](contracts/scoring.md) lists each transition.

At In Play, retain the batting side, current slot and occupied runner IDs from the pre-play state. Use the controlled phase to apply one guard at the lineup controls and GamePage write boundary. Compare the actual target side, slot and outgoing ID, including an already-open picker and SUB P. Tentative runner destinations cannot release protection. Allow inspection and unrelated position-only changes. Explain how to finish or back out. Reject blocked actions without saving or queuing them.

Pass false to UndoButton’s canUndo while either pending phase is active. Recheck the phase at confirmation before mutating history, regardless of the last event. Back from runners retains the restriction. Back to pitch entry or completion restores the usual event-based eligibility. Keep Undo Pitch separate.

### 4. Preserve count and history (FR-006)

Retain the inning, half and batting indices as the at-bat component key. Exclude occupant ID and event count from that key so substitution and undo preserve pitch state. Reuse the combined substitution write, `undoLastEventWithLineup` and `pitchesToRestoreAfterUndo`. Verify the difference between undoing a completed appearance and undoing only the replacement. Test a position-only record after a replacement followed by undo, so the departed player cannot reappear.

### 5. Recheck runners and pitchers (FR-007 and FR-008)

Tie the lineup picker and between-pitch controls to the last saved event. Validate the targeted slot and occupied base again before saving. Resolve the fielding pitcher once for the display, pickoffs and completed appearances. For older plays use the [lineup history fallback](data-model.md#existing-persisted-records).

## Verification and handoff

| Criterion | Automated proof | Manual proof |
| --- | --- | --- |
| SC-001 | Both sides × five outcomes, active slot and saved IDs | Compare lineup, plate, log, Box and Stats without extra taps |
| FR-001a | Batter and runners on base, open pickers, both Back steps, global Undo, SUB P and automatic completion | Verify explanation and no queued replacement |
| SC-002 | Pinch runner, chained changes, two-way totals across games, same surname, opposing team, position-only edit, order wrap | Score the rotation with distinct player numbers |
| SC-003 | All four recovery scenarios, including 2–1 → 3–1 → undo substitution → undo pitch | Reopen saved states offline on a cached production build |
| SC-004 | Runner eligibility, two-way slots, stale decisions, pitcher changes, pickoffs and older records | Repeat the [five review checks](quickstart.md#review-regressions) on the production build |

Planning ends with the design artifacts. Generate the implementation task list separately with `$speckit-tasks`.
