# Data model · Active batter and saved credit

[Plan](plan.md) · [UI contract](contracts/scoring.md)

## Existing persisted records

| Record | Relevant fields | Relationship and validation |
| --- | --- | --- |
| [Game](../../src/models/game.ts) | id, awayLineup, homeLineup, rules, events | Use the game ID to separate games. Each side owns an independent batting order. Apply that game’s rotation rules and preserve the ordered event history. |
| [Lineup](../../src/models/lineup.ts) | startingOrder, substitutions | Keep the ordered starting slots and apply substitutions chronologically. |
| [LineupSlot](../../src/models/lineup.ts) | playerId, position | Identify a slot by side and zero-based index. Identify its occupant by player ID, independently of position and name. |
| Substitution | orderSlot, outPlayerId, inPlayerId, position, type, inning, outs | Append in chronological order. For a new substitution, the outgoing ID must be the current occupant. A pinch runner also needs the occupied base on the corresponding event. |
| [PlayEvent](../../src/models/play.ts) | batterId, pitcherId, pitchSequence, runnerMovements, inning, halfInning | Each completed appearance carries the batter who completed it. Every movement from batter uses that same player ID. Preserve other runners' IDs. Substitution events carry no batting credit. |

New completed appearances include an optional `pitcherId` for the pitcher who finished the appearance. Pickoffs still require this ID. The game retains the existing convention of counting a completed sequence together. Splitting an inherited count between pitchers remains a separate [roadmap question](../../docs/ROADMAP.md). No IndexedDB version change, migration or rewrite of saved events is needed.

For older appearances without that ID, start with the fielding team's original pitcher. Apply pitcher replacements from that lineup in event order, even when the team made the change while batting. Count only pitches from the half in which that team fields. Position-only swaps have no corresponding play event, so their exact timing cannot be reconstructed for older appearances.

## Derived values

1. `resolveLineupSlots(lineup)` returns independent copies of the starting slots. Visit substitutions in stored order. Ignore non-integer, negative or out-of-bounds indices. Never wrap a substitution index.
2. For a player change, update the specified slot's player and position. For a same-player record, apply only the position. Its recorded player ID must never overwrite the current occupant. Leave the input untouched.
3. Resolve the batting side from the half and select that side's derived batter index. Apply the existing modulo fallback for short nonempty orders consistently for the active slot and highlight. Keep advancement and rotation size in the engine. Valid orders are a spec precondition.
4. Use the resulting side, slot index and player ID to identify the active batter. A pitching change affects batting only when the replaced slot comes to bat. Keep starter and replacement history available for the log and box score.
5. For Stats, collect unique participant IDs from starters and player changes separately for each game and team. Count all recorded appearances for each participant once per game, including those before replacement. Preserve separate results in other games. This aggregation leaves the ordered slots and displayed substitution history intact.

## Lifecycle and invariants

- **Substitute at pitch entry.** Write the lineup change and its event together. The slot, count, pitch total, outs and score stay fixed. A pinch runner inherits the base through the existing replay rule.
- **Start a play.** Add one in-play pitch. Protect the active batting slot and all runners occupying bases at In Play, even if their tentative destination becomes home or out. Derive this protection from the pre-play state. Disable game-level Undo throughout outcome selection and runner assignment. Back to outcomes retains protection. Completion or Back to pitch entry releases it. See [phase transitions](contracts/scoring.md#pending-play).
- **Complete.** Store the original pitch sequence once, including the final pitch. Replay advances the batting order once. Avoid a second advancement when a runner also moves.
- **Undo a completed appearance.** Reuse `undoLastEventWithLineup` and `pitchesToRestoreAfterUndo` to return to the batter and pre-final-pitch count.
- **Undo a substitution at pitch entry.** Remove its matching lineup change and event. Resolve the previous occupant in the same slot. Preserve live pitches, including any after the change. Separate pitch undo removes only the last pitch.
- **Reopen.** Recompute the order, bases and credits from saved records. Reopening a game mid-count does not gain new recovery behavior in 001.
