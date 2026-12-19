# Scoring screen contract

[Requirements](../spec.md) · [Data model](../data-model.md)

## Active batter

For either batting side, confirming a replacement immediately highlights that player in the lineup history and shows the same player and slot at the plate. The starter stays visible as history. No extra selection is required. A substitution elsewhere, a position-only swap or a nonbatting pitcher change cannot move the current batter.

## Pending play

| Action | Result | Can the scorer replace participants or use game-level Undo? |
| --- | --- | --- |
| Tap In Play | Show outcomes and add one pitch | No |
| Select a result needing runner decisions | Show runner destinations for the same batter | No |
| Back from runners | Discard tentative runner choices and return to outcomes | No |
| Back from outcomes | Remove just the in-play pitch and restore the prior count | Normal eligibility resumes |
| Record Play or select an automatic home run | Save once and clear the pending play | Normal eligibility resumes |

Protect the batting side’s current slot and every runner on base when In Play was tapped, even after marking a runner scored or out. Check the actual target of pinch hits, pinch runs, defensive replacements and SUB P, including a picker opened before In Play. Keep lineup inspection and unrelated position-only changes available.

Disable top-bar Undo throughout both pending screens. Reject a previously opened confirmation if the play is now pending, even if the last event was unrelated. Leave saved history, count, bases, outs, inning, side and pending choices unchanged on rejection. Never queue an action. Show “Record the play or go back to pitch entry before replacing a batter or runner or using Undo.” Back within the play remains available. At pitch entry, Undo Pitch removes one pitch and top-bar Undo follows the existing event-history rules.

## Runner and pitcher changes

- Only batting slots offer Pinch Hit and Pinch Run. A two-way player's separate pitcher row remains available for a defensive change. Use the actual batting order length, including a pitcher who bats when everyone bats.
- Pinch Run requires the selected player to occupy a base for the batting team. Recheck the player and base on save. Recording or undoing an event closes any open substitution picker and between-pitch decision. Reopen WP or PB to choose destinations for the current runners.
- Both safe and successful pickoffs use the fielding pitcher shown on screen. If no pitcher is assigned, Pickoff is unavailable. A pitching change by the batting team leaves the fielding pitcher's count intact. Position swaps preserve earlier totals. New completed appearances count toward the pitcher who finishes them.

## Recorded credit

- Single, walk and HBP with empty bases leave the replacement on first. A strikeout or groundout adds one out. Each outcome records one appearance for the replacement and advances once.
- The log describes the result for that player. Box and Stats reflect the same recorded IDs. A zero-appearance starter may be absent from Stats. Earlier results remain with their original players. A player listed as both pitcher and designated hitter contributes each batting result once to Stats and Box totals. Counting restarts independently per game.
- After Alex doubles and Blake runs, Blake occupies second and takes the slot's next turn. If Casey replaces Blake, only Casey takes the subsequent turn. Undoing Casey's substitution restores Blake.

## Undo and reopening

At 2–1, replace Alex with Blake and record one ball. Undo the substitution at 3–1. Alex returns at 3–1 with the same four pitches. Undo Pitch now restores 2–1 and three pitches. Reopening offline after a saved substitution or completed hit preserves the active slot and saved result. Undoing the hit restores the replacement first. A second undo restores the previous player.
