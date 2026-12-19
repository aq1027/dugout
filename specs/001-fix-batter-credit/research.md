# Research for 001 · Batter credit

[Plan](plan.md) · [Requirements](spec.md)

## Where does the wrong ID enter the play?

**Decision.** Resolve the current slot once for the scoring screen using a pure lineup helper shared with the lineup views. Give the at-bat panel the resolved player ID and order index. Keep the starter rows and substitution history for display.

**Evidence.** The review reproduced a starter's name after a pinch hitter entered. In [AtBatPanel](../../src/components/Scoring/AtBatPanel.tsx), `getCurrentBatter` reads the starter. That ID feeds walks, strikeouts, HBP, automatic home runs, runner defaults and [playBuilder](../../src/engine/playBuilder.ts). [LineupPanel](../../src/components/Scoring/LineupPanel.tsx) and [PositionChangePanel](../../src/components/Scoring/PositionChangePanel.tsx) each have their own slot replay. [GameLog](../../src/components/Scoring/GameLog.tsx) and [BoxScore](../../src/components/Scoring/BoxScore.tsx) already consume recorded events.

**Alternatives.** Changing only the label leaves the event wrong. Reassigning historical events to today's occupant transfers earlier hits. Looking up a slot by name, jersey or position fails with similar names or position swaps.

## Which records define the active player?

**Decision.** Apply each team's ordered lineup changes by slot. Treat equal incoming and outgoing IDs as position updates only. Use the batter indices from [gameEngine](../../src/engine/gameEngine.ts), including existing order wrap rules.

**Evidence.** Position swaps write lineup records without play events. Undo can remove Alex → Blake while leaving a later Blake → Blake position record. Copying its player ID would reinstate Blake. A pitcher can also be appended outside the regular batting rotation by [LineupBuilder](../../src/components/GameSetup/LineupBuilder.tsx). A change there must never wrap to slot zero.

**Alternatives.** Replay of play events alone misses position edits. Filtering all pitchers would exclude pitchers who bat. Rewriting the stored lineup would lose the original batting order.

## How should the two user decisions interact?

**Decision.** Make the existing scoring phase visible to [GamePage](../../src/pages/GamePage.tsx). Keep pitches local to the mounted plate appearance. Block replacements of the batter and participants on base at In Play. Disable all game-level Undo while the result is unresolved, since reverting even a non-batting event can alter the bases or outs. At pitch entry, substitution undo retains the pitch sequence.

**Evidence.** The outcome and runner screens share a pending pitch. Runner defaults capture an ID before submission. A substitution between those steps could split batter and runner credit. The existing panel key depends on inning, half and batter indices, so changing the slot occupant can preserve live state. Pitcher totals already combine recorded and live pitches.

**Alternatives.** A key based on player ID would discard live pitches. A second independently managed lock can drift away from the phase. Disabling only the SUB button misses an open picker and SUB P. Saving partial pitches across reload is a separate roadmap item.

## How can a two-way player receive duplicate credit?

**Decision.** Count a player’s game once per team when collecting results for Stats. Keep batting slots and distinct appearances intact.

**Evidence.** [LineupBuilder](../../src/components/GameSetup/LineupBuilder.tsx) can save one ID for both designated hitter and pitcher. [StatsPage](../../src/pages/StatsPage.tsx) appends the entire game for each lineup entry. [BoxScore](../../src/components/Scoring/BoxScore.tsx) already counts unique IDs in its totals. Verify the difference with a failing Stats test before changing aggregation.

**Alternatives.** Deduplicating roster slots would change lineup behavior. Deduplicating players across all games would discard legitimate results.

## What testing boundary catches this regression?

**Decision.** Keep fast engine tests and add a Vitest file with jsdom, React Testing Library, user-event and fake-indexeddb. Exercise real routing, Dexie, panels and statistics. Use a production preview for the offline check.

**Evidence.** [The substitution tests](../../src/engine/__tests__/scenarios-substitutions.test.ts) reimplement slot resolution and build each outgoing ID from the starter. They can pass without rendering a changed batter. The diamond shows base occupancy, so also inspect saved runner IDs and replayed bases. Logs and Box are mutually exclusive. Stats omits players with no plate appearances.

**Alternatives.** A mocked page or another test-only resolver would bypass the defect. A full browser suite belongs to the broader roadmap. An in-memory database remount cannot prove service-worker caching.

All planning decisions are resolved. The test dependencies are proposed for implementation and have not been installed.
