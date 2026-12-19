# Dugout roadmap

Work through one spec at a time. Only the active item gets a spec directory. Move it to completed after its acceptance checks pass and the change merges, or record why it was deferred. Reorder the queue as game feedback comes in. Queue positions are priorities, independent of release versions.

## Active

**[001 · Correct batter credit after substitutions](../specs/001-fix-batter-credit/spec.md)** — Make the current batter and recorded play agree with the lineup, preserve earlier credits and verify undo. A silent scoring error can affect every later trip through the batting order.

**Reproduced in a component render.** With a pinch hitter in the leadoff slot, the scoring panel still showed the starter. [AtBatPanel](../src/components/Scoring/AtBatPanel.tsx) reads the starting order in `getCurrentBatter` and uses that player's ID for the play. [LineupPanel](../src/components/Scoring/LineupPanel.tsx) applies substitutions in `getCurrentSlots`. Check both screens against the saved play and box score. The [substitution tests](../src/engine/__tests__/scenarios-substitutions.test.ts) have their own slot lookup, which explains why they passed.

## Next specs

These notes capture the December 2026 review at commit `9dff2de`. Recheck the named code paths when starting each spec. Only the extra-inning and active batter findings were reproduced directly. The remaining entries describe code review findings or proposed features.

### 1. Recover a live at-bat

**Finding.** [AtBatPanel](../src/components/Scoring/AtBatPanel.tsx) holds individual pitches in memory. [GamePage](../src/pages/GamePage.tsx) saves the game when it records an event or suspends play. The [saved game](../src/models/game.ts) has no separate unfinished pitch sequence. The [engine's undo helper](../src/engine/gameEngine.ts) can recover pitches from a completed appearance, which leaves a gap when the scorer exits mid-count.

**Check.** Record a single, reach 3–2 with the next batter and add two fouls. Try a refresh, leaving for Games, and suspending then resuming separately. Reopen offline. The runner, batter, 3–2 count and all seven pitches must survive. Record ball four, then undo it. Check that the seven pitches return exactly once.

**Decide when specifying.** What happens to pending pitches when a runner makes the third out during the at-bat? Include a steal that keeps the inning alive as a comparison.

### 2. Back up and restore games

**Finding.** [TeamsPage](../src/pages/TeamsPage.tsx) offers team transfers. [exportImport.ts](../src/db/exportImport.ts) already has `exportGame`, `exportAllData` and `importData`, but the game and full-backup flows have no UI. Team import generates new IDs. Full import overwrites matching IDs after checking the version. The [database](../src/db/index.ts) also has a seasons table that the full export omits.

**Check.** Export one game and a whole collection. Restore each into an empty browser profile and compare rosters, substitutions, logs and totals. Then try an older backup against a newer local game, a team-only file and a malformed file. Verify that users can cancel without changing local records.

**Decide when specifying.** Define how to preview and resolve conflicts, which data a full backup includes and how older files will be handled.

### 3. Extra-inning runner

**Reproduced in the engine.** With `extraInningAutoRunner` enabled, 54 consecutive strikeouts produced a 0–0 tie after nine innings. The top of the tenth began with all bases empty. [RulesConfig](../src/components/GameSetup/RulesConfig.tsx) exposes the setting, but [advanceHalfInning](../src/engine/gameEngine.ts) clears the bases without placing a runner. [Situational batting stats](../src/engine/statsEngine.ts) reconstruct base occupancy separately, so the first batter's runners-in-scoring-position totals also need coverage.

**Check.** Repeat with the option on and off, in both halves, at a custom regulation length and after a substitution. Verify the eligible runner on second, a run scored, the first batter's stats, undo across the inning boundary and reopening the game.

**Decide when specifying.** Confirm runner eligibility and any exceptions for each supported league. Include an inning where the last out was a runner caught stealing, so the last out and previous batting slot are different people.

### 4. Softball DP/FLEX

**Finding.** [Presets](../src/engine/rules.ts) and [game setup](../src/components/GameSetup/NewGamePage.tsx) expose DP/FLEX and show it in the summary. [LineupBuilder](../src/components/GameSetup/LineupBuilder.tsx) receives the DH and everyone-bats settings but no DP/FLEX setting. [LineupPanel](../src/components/Scoring/LineupPanel.tsx) has no distinct DP/FLEX substitution handling.

**Check.** Compare the same softball roster with the option enabled and disabled. Try assigning the designated player and FLEX separately, changing who plays defense and substituting in the affected slot. Follow the batting order through a full rotation, then undo and reopen.

**Decide when specifying.** Verify the selected league's rules for batting eligibility, defensive roles, re-entry and transitions between nine and ten participants. Distinguish roster size from batting-order length.

### 5. Complete-game browser tests

**Finding.** All 234 tests at review time lived in [the engine suite](../src/engine/__tests__). The substitution example above shows how tests can agree with their own helpers while the live scoring screen differs. [CI](../.github/workflows/ci.yml) runs the project checks, but no test drives the scoring screens through browser storage and reload.

**Check.** Create teams, start a game, substitute a hitter, score a hit, reload offline, suspend, resume, undo a play and finalize. Compare the visible batter, bases, game log and box score at each transition. Add backup restoration once that flow exists. Keep focused interaction tests within each earlier fix so coverage starts immediately.

### 6. Install and reopen offline

**Finding.** [The manifest configuration](../vite.config.ts) names 192px and 512px PNG icons. [The Apple touch icon](../index.html) also references the 192px image. At review time [public](../public/) contained only the SVG favicon, and neither PNG appeared in the successful production build. Mobile installation and offline launch still need device verification.

**Check.** Verify each icon URL under the deployed `/dugout/` path, install from a clean profile and reopen a saved game in airplane mode after caching. Test a direct game link and an app update separately. Confirm the saved game survives.

### 7. Correct an earlier play

**Proposed feature.** [GamePage](../src/pages/GamePage.tsx) supports undoing the latest event and locks scoring when marked final. [The game engine](../src/engine/gameEngine.ts) replays the event history, while substitutions also live on the lineup. Editing an earlier result could invalidate later runner movements or player assignments.

**Check.** First change a single to a reached-on-error result with the same runner destinations and verify player and team totals. Then change it to an out when the runner later stole second. The scorer needs to see which later plays conflict and be able to cancel without altering the original game.

**Decide when specifying.** Define which changes can be replayed automatically, how conflicting plays are resolved and whether a final game can ever be reopened for corrections.

## Later candidates

These are product ideas. No defect or demand was established for them in the review. Each row can become a separate spec.

| Candidate | Starting point and first question |
| --- | --- |
| Pitching statistics | [GamePage](../src/pages/GamePage.tsx) counts pitches for the current pitcher. How should a mid-at-bat change and inherited runners appear in each pitcher's line? |
| Fielding statistics | [Play records](../src/models/play.ts) include notation such as 6-4-3. Can each position be mapped to the player on defense at that moment, including after a swap? |
| Seasons | [Games](../src/models/game.ts) have an optional season ID. [StatsPage](../src/pages/StatsPage.tsx) currently groups by team. How should unassigned games appear when filtering by season? |
| Standings | Start with a season containing final, suspended and tied games. Decide which games count and how ties affect ordering. |
| Mobile scoring speed | Measure taps and elapsed time for a routine out, single with runners and correction on a phone before choosing a layout change. |
| Accessibility | Score a half-inning by keyboard and screen reader. Check focus around dialogs, count announcements and runner destinations without relying on color. |
| Game sharing | Start from [single-game export](../src/db/exportImport.ts). Decide which roster details a recipient needs and what the scorer can omit. |
| Live spectators | Test a read-only view losing connectivity during a play. Decide how to show stale scores and catch up after reconnection without interrupting scoring. |
| Device synchronization | Compare two offline edits to the same game. Decide who can resolve conflicts and how to preserve both histories. |

## Maintenance follow-up

The December 2026 refresh left four moderate npm findings in the development dependency tree through vite-plugin-pwa. npm proposed downgrading from 2.0.0 to 1.1.0. Recheck upstream fixes on the next dependency refresh and verify offline caching before changing the PWA tooling.
