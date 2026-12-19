# Dugout roadmap

Work through one spec at a time. Only the active item gets a spec directory. Move it to completed after its acceptance checks pass and the change merges, or record why it was deferred. Reorder the queue as game feedback comes in. Queue positions are priorities, independent of release versions.

## Active

**[001 · Correct batter credit after substitutions](../specs/001-fix-batter-credit/spec.md)** — Make the current batter and recorded play agree with the lineup, preserve earlier credits and verify undo. A silent scoring error can affect every later trip through the batting order.

## Next specs

| Order | Scope | What a scorer can verify |
| --- | --- | --- |
| 1 | Recover a live at-bat | Refresh, leave the game or suspend at 3–2, then resume offline with the same pitches, batter and count. Completing or undoing the play leaves no stale pitches. |
| 2 | Back up and restore games | Export one game or the entire local collection. Restore on another device, preview conflicts and recover from an invalid file without losing local records. |
| 3 | Extra-inning runner | With the option enabled, start each extra half with the correct runner on second. Verify substitutions, undo, scoring and disabled presets. |
| 4 | Softball DP/FLEX | Set up the batting and defensive roles, swap eligible players and verify substitutions against the selected softball rules. |
| 5 | Complete-game browser tests | Exercise setup through final score, offline reload, resume, undo and backup restoration in CI. Add focused interaction coverage with each earlier fix as it ships. |
| 6 | Install and reopen offline | Supply the missing manifest and home-screen icons. Verify launch, deep links and saved games after an app update on mobile. |
| 7 | Correct an earlier play | Preview the effect of a correction, reconcile dependent plays and verify regenerated totals. |

## Later candidates

Each row is a separate candidate. Reassess demand before starting it.

| Candidate | Outcome |
| --- | --- |
| Pitching statistics | Attribute pitches, innings and runs across pitching changes. |
| Fielding statistics | Credit putouts, assists and errors from fielding notation. |
| Seasons | Group games and filter team and player totals by season. |
| Standings | Derive standings from completed games in a season. |
| Mobile scoring speed | Measure and reduce taps for common plays during a live game. |
| Accessibility | Verify keyboard, screen-reader and high-contrast scoring flows. |
| Game sharing | Share a selected game with explicit consent. |
| Live spectators | Allow read-only following while scoring remains usable offline. |
| Device synchronization | Reconcile offline edits without overwriting another scorer's history. |

## Maintenance follow-up

The December 2026 refresh left four moderate npm findings in the development dependency tree through vite-plugin-pwa. npm proposed downgrading from 2.0.0 to 1.1.0. Recheck upstream fixes on the next dependency refresh and verify offline caching before changing the PWA tooling.
