# Feature Specification: Correct batter credit after substitutions

**Feature Branch**: `001-fix-batter-credit`

**Created**: 2026-12-18

**Status**: Implemented and [verified](quickstart.md#acceptance-review), pending merge

**Input**: A scorer can bring in a pinch hitter and see the new player in the lineup while the scoring screen still names the starter. The starter then gets the replacement's hit. Make the scoring screen and player records agree with the lineup.

## Clarifications

### Session 2026-12-18

- Q: Can the scorer replace the current batter after tapping In Play but before recording the result? → A: Block the substitution until the scorer records the play or backs out to pitch entry.
- Q: What happens if the scorer undoes a substitution after the replacement has seen more pitches? → A: Restore the previous batter with the current count and keep every pitch in the live plate appearance.

The follow-up review extended the pending-play rule to runners already on base and to all game-level Undo actions. Back remains available to correct an unfinished play.

## User Scenarios & Testing

### User Story 1 - Score a pinch hitter's first play (Priority: P1)

As a scorer, I want the incoming player to appear at the plate immediately so I can record the next pitch without reselecting the batter.

**Why this priority**: A wrong player can receive credit even when the team score looks correct.

**Independent Test**: With the leadoff slot due, replace Alex with Blake and score a single. Compare the lineup, batter display, runner on first, log, box score and player totals.

**Acceptance Scenarios**:

1. **Given** Alex is due and the bases are empty, **when** Blake pinch hits, **then** the lineup and At the Plate both show Blake in slot one with no change to outs, score or batting order.
2. **Given** that substitution, **when** Blake singles, **then** Blake occupies first and receives exactly one plate appearance, at-bat and hit. Alex receives none. The log names Blake and slot two is up.
3. **Given** the same setup in separate games, **when** Blake walks, is hit by a pitch, strikes out or grounds out, **then** the log and individual totals credit only Blake for that result. Each safe outcome puts Blake on first and each out adds one out.
4. **Given** Alex has a 2–1 count, **when** Blake enters and singles on the next pitch, **then** the count stays 2–1 until the pitch and the single belongs to Blake.
5. **Given** Alex puts the ball in play, **when** the scorer tries to replace Alex while choosing the outcome or assigning runners, **then** the change is blocked. Recording a single credits Alex and puts Alex on first. No substitution is queued.
6. **Given** the same pending play, **when** the scorer backs out to pitch entry, **then** the pre-pitch count is restored and Blake can replace Alex. Re-entering the single credits Blake alone.
7. **Given** Alex is on first when Blake puts the ball in play, **when** the scorer tries to replace Alex with Casey during outcome selection or runner assignment, **then** the substitution is blocked even through a picker opened earlier. Recording a double with Alex scoring credits Alex with the run. In a separate attempt, backing out to pitch entry allows Casey to run for Alex.
8. **Given** a saved event precedes In Play, **when** the scorer tries game-level Undo during either pending screen or after backing from runners to outcomes, **then** Undo is unavailable regardless of the event. The score, bases, outs, inning, batting side and pending choices are unchanged by the attempt. Recording the play or returning to pitch entry restores normal Undo eligibility.

### User Story 2 - Keep the right player through the batting order (Priority: P2)

As a scorer, I want future appearances to follow the latest occupant of each slot while earlier results stay with the players who earned them.

**Why this priority**: An incorrect slot can affect multiple innings and both teams' reports.

**Independent Test**: Record Alex's double, bring in Blake to run, then play until that slot bats again.

**Acceptance Scenarios**:

1. **Given** Blake ran for Alex, **when** the order returns to their slot, **then** Blake bats and Alex retains the double.
2. **Given** Blake replaced Alex and Casey subsequently replaced Blake on defense, **when** their slot comes up, **then** Casey bats. Earlier appearances for Alex and Blake remain unchanged.
3. **Given** a change to another slot or the opposing team, **when** the scorer returns to the plate, **then** the current batter stays the same. A position-only swap or a pitching change outside the batting order also leaves batting identities unchanged.
4. **Given** Alex is listed as both pitcher and designated hitter, **when** Alex singles and Blake later replaces Alex in the batting slot and grounds out, **then** Alex has one plate appearance and one hit, Blake has one plate appearance and no hits, and the team totals include each result once. Another game with the same players contributes its own results.

### User Story 3 - Recover the correct batter (Priority: P3)

As a scorer, I want undo and reopening a game to respect the substitutions still in effect.

**Why this priority**: Correcting a mistake must not create a second attribution error.

**Independent Test**: After Blake singles as a pinch hitter, reopen the game offline, then undo the hit and substitution separately.

**Acceptance Scenarios**:

1. **Given** Blake replaced Alex before the first pitch, **when** the scorer reopens the game offline, **then** Blake is still due. Reopening after Blake singles shows Blake on first and one hit for Blake.
2. **Given** that single, **when** the scorer undoes the play, **then** Blake is at the plate again with the hit and base occupancy removed. **When** the scorer also undoes the substitution, **then** Alex is back in that slot.
3. **Given** Alex was replaced by Blake and then Casey, **when** only Casey's substitution is undone, **then** Blake occupies the slot.
4. **Given** Blake replaces Alex at 2–1 and takes a ball, **when** the scorer undoes the substitution at pitch entry, **then** Alex returns at 3–1. The pitch sequence and pitcher's total stay unchanged. Undoing that last pitch separately returns Alex to 2–1.

### Edge Cases

- Repeat the substitution with home and away batting and with the last slot due. The next batter after the last slot is the first active batter.
- Players sharing a surname must have separate totals. Use different jersey numbers to verify attribution.
- Replacing a different slot must leave the current batter's live count intact.

## Requirements

### Functional Requirements

- **FR-001**: The lineup and At the Plate MUST show the latest active player for the batting team's current slot immediately after a confirmed substitution.
- **FR-001a**: From the moment the scorer taps In Play until they record the play or return to pitch entry, Dugout MUST block replacement of the current batter and every runner on base at In Play, and disable game-level Undo. Back from runners to outcomes MUST retain both restrictions. Blocked attempts MUST leave no saved or queued changes. Lineup inspection and unrelated position-only changes remain available.
- **FR-002**: The substitution itself MUST preserve the slot, count, score and outs. A completed appearance MUST advance the order exactly once.
- **FR-003**: Every supported batting outcome MUST identify the active batter consistently in the play log, box score, player statistics and any movement of the batter onto the bases.
- **FR-004**: A pinch runner or defensive replacement taking a batting slot MUST inherit future turns in that slot. Existing plays MUST keep their original attribution. Each player’s batting results MUST contribute exactly once per game to player and team totals, even if the player has multiple roles.
- **FR-005**: Changes outside the slot MUST leave its batter unchanged. A defensive position change alone MUST preserve batting order.
- **FR-006**: Reopening offline and undoing a play or substitution MUST reflect the latest remaining occupant, with no duplicate credit or lost earlier results. At pitch entry, undoing a batter substitution MUST preserve the full live pitch sequence, current count and pitcher's total, including pitches thrown after the substitution.
- **FR-007** — Pinch hits and pinch runs MUST target a batting slot. A pinch run MUST replace the runner currently on the recorded base. A substitution or Undo that changes the runners MUST invalidate open wild pitch and passed ball decisions.
- **FR-008** — Pickoff attempts and newly completed pitch sequences MUST identify the current fielding pitcher. A team changing pitchers while batting MUST leave its opponent’s pitch total unchanged.

### Key Entities

- **Batting slot** — One team's place in the batting order, with a starter and any subsequent replacements.
- **Substitution** — The change from the outgoing player to the incoming player at a particular point in the game.
- **Plate appearance** — A player's turn and its recorded result, including any movement of the batter onto the bases.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Across the five first-play outcomes in Story 1 for each team, all ten cases show the same player in the lineup, at the plate and in the recorded result, with zero extra scorer actions.
- **SC-002**: In the chained substitution scenario, all earlier hits stay with their original players and only the latest occupant receives the next result. The two-way scenario in Story 2 adds exactly two plate appearances, two at-bats and one hit across Alex and Blake.
- **SC-003**: All four recovery scenarios return the expected player and totals after each step, with no duplicate appearances or pitches. Undoing the substitution at 3–1 leaves the count at 3–1.
- **SC-004** — The [five review checks](quickstart.md#review-regressions) preserve runner and pitcher identity. Box and the scoreboard agree on the run. After a change by the batting team, the opposing pitch count goes from 11 to 12, stays at 12 after reload, and the incoming pitcher starts the next half at zero.

## Assumptions

- Use existing substitution eligibility and game rules. This scope covers baseball and softball with a valid batting order. No new re-entry, lineup formation or DP/FLEX rules are introduced.
- The existing scoring convention for inherited counts applies. League-specific exceptions for assigning strikeouts after a mid-count replacement are a separate rules decision.
- Existing saved games use their recorded substitutions for future turns. Historical corrections and recovering unfinished pitches across a reload are separate roadmap items.
