# Validate Spec 001

[UI contract](contracts/scoring.md) · [Data model](data-model.md)

## Run from the repository root

Use Node 24, npm and an isolated browser profile.

```sh
npm ci
npm test -- src/engine/__tests__/scenarios-substitutions.test.ts
npm test -- src/pages/__tests__/GamePage.substitutions.test.tsx src/pages/__tests__/GamePage.pending-play.test.tsx
npm run check
npm run preview
```

Before the fix, the pinch-hit test showed Alex at the plate even though the saved substitution and highlighted row both showed Blake. On the implementation branch, all tests, lint, type checks and the PWA build must pass. Run both page suites together to validate their shared [game fixture](../../src/pages/__tests__/gamePageFixture.tsx).

## Set up a repeatable game

Open the preview URL under `/dugout/`. Create two teams with nine active players and two bench players each. Use a standard order without DH or everyone-bats. Put the pitcher ninth and Alex Lee (#1) first. Leave Blake Lee (#11) and Casey (#12) on the bench. Use separate player IDs on each team. Start with empty bases. For the home cases, record three away outs before making the substitution. Use a fresh game for each outcome.

## First appearance · SC-001

Open the batting team's lineup. In slot one choose **SUB → Pinch Hit → Blake**. Verify the highlight and At the Plate show Blake. Record one result per game for each side.

| Input | Expected result for Blake |
| --- | --- |
| In Play → 1B → Record Play | One AB, one hit, on first |
| Ball four times | One walk, zero AB, on first |
| HBP | One HBP, zero AB, on first |
| Looking three times | One AB, one strikeout, one out |
| In Play → Ground → 6 then 3 → Record Play | One AB, one out, bases empty |

In all ten cases verify slot two is up, one plate appearance for Blake and none for Alex. Inspect Logs and Box separately, then Stats. Verify the stored batter ID, any movement from batter, the replayed bases and individual totals in the automated checks. The diamond alone does not establish identity.

Confirm that choosing Blake immediately updates At the Plate with no follow-up tap. In the automated run verify zero extra database reads and network calls for batter selection after roster load. With fixed slots, substitutions and turn, changing pitch history must add zero resolver visits to pitches or events. Check that slot and substitution visits grow linearly as the lineup history grows.

## Timing and recovery · FR-001a and SC-003

1. Enter Ball, Ball, Looking. Open the pinch-hit picker without selecting a player. Tap In Play. Verify the replacement is blocked even in the open picker. Choose 1B and check again. Back once stays blocked. Back again returns to 2–1 with three pitches. Substitute Blake, re-enter the single and verify only Blake gets it.
2. Repeat without backing out. Record Alex's single. Confirm Alex gets the hit and no substitution appears. Verify the next batter can be replaced. Also check automatic home-run completion and a pending SUB P change targeting a batting pitcher.
3. In a fresh game substitute Blake at 2–1, then tap Ball. Choose top-bar Undo and confirm. Expect Alex at 3–1 with four pitches. Choose Undo Pitch and expect Alex at 2–1 with three. Repeat with a substitution in a different slot and verify the live count stays unchanged.
4. In a fresh game substitute Blake before the first pitch. Once saved, reopen and verify Blake is due. Record a single, reopen and verify one hit for Blake. Undo the hit, then undo the substitution. Expect Blake at the plate first, then Alex, with no hit or runner remaining.
5. Repeat step 4 on the production preview after the service worker controls the page. Go offline, reload the app and reopen via Games. Verify both saved states offline. Restore connectivity afterward. A test database remount alone cannot verify this.

## Pending runners and Undo

1. Have Alex single and bring Blake in as a pinch hitter for slot two. Leave Casey on the bench. Open Alex’s pinch-run picker, then tap In Play. Try selecting Casey. Repeat on the runner screen after selecting a double and marking Alex home. Both attempts must be blocked. Check that an unrelated position-only change is still available.
2. Confirm game-level Undo is disabled on both screens and after Back from runners. Finish the double with Alex scoring. Check the log and Box for Alex’s run and verify that Casey never entered. Top-bar Undo is now available.
3. Repeat from the starting state. Back twice to pitch entry. Verify the original count and runner, then pinch-run Casey for Alex. Repeat the Undo checks with prior events that changed bases, outs or inning, and with an unrelated substitution. A rejected attempt must leave the play and history intact. Verify a stale confirmation in the automated suite.

## Rotation and history · SC-002

Start with Alex's double. Choose Pinch Run for Blake at second. Play through the order and verify Blake bats next in that slot. Give Blake a hit. With the team fielding, replace Blake with Casey via Defensive Sub. Undo immediately to verify Blake returns. Reapply the substitution and play to Casey's turn. Verify Casey gets the new result and Alex and Blake keep their hits.

Repeat key cases in softball and with the last batting slot due. Check a position swap, a pitching change outside the order and an opposing-team substitution. Confirm unchanged batting identities and correct wrap to slot one. Record the browser, results and any gaps in the review.

## Two-way player totals

Use a separate DH-enabled game with “Pitcher also bats (two-way)” selected. Give Alex a single as the designated hitter. On that slot’s next turn, substitute Blake into the batting slot and record a groundout. Compare the change from the two players in Box and Stats. Alex contributes one hit in one at-bat and Blake contributes no hits in one at-bat. Other appearances by teammates still count. Check the team filter and all-teams view. Give Alex one more single in a second game with the same roster. Stats must now show two plate appearances and two hits for Alex across the games. Verify both batting sides with automated fixtures.

## Review regressions

1. Open WP with Alex on first. Pinch-run Blake for Alex. Confirm the draft closes, reopen WP and advance Blake to second. In a fresh game with Alex on third, pinch-run Blake, open WP and undo the substitution. Reopen WP and score Alex. Check the saved runner, scoreboard and Box. Repeat both cases with PB.
2. Open Pinch Run for Alex on first. Record a double with Alex scoring. The picker must close and Pinch Run must be disabled for Alex.
3. With Alex both DH and pitcher, record a single. Check that Pinch Hit and Pinch Run are disabled on the extra pitcher row. Pinch-run Blake in the DH slot. Alex still pitches and Blake bats on the next turn.
4. Start with eight one-pitch home runs. At 2–1 on the ninth batter, change the batting team's nonbatting pitcher. Check 11 pitches before the home run, 12 afterward and 12 on reload. Strike out three batters. The incoming pitcher starts at zero and has one after a first-pitch single. Repeat in softball.
5. After a single, replace the fielding pitcher. Record a safe pickoff attempt and a successful one. Verify both saved pitcher IDs. Record a first-pitch home run. Move a teammate to pitcher, record a two-pitch single and a safe pickoff, then reload. Verify the new pitcher's ID and two pitches. Move the previous pitcher back and verify the earlier one-pitch total.

## Acceptance review

On 2026-12-18, the original clean install passed 286 tests. After the review fixes, `npm run check` on Node 24.24.0 passed all 293 tests across 15 files, including 26 substitution engine tests and 47 scoring page tests. ESLint, both TypeScript projects and the production PWA build passed.

The production checks used isolated profiles in headless Chrome 159.0.8154.108 at 390 × 844. The first-play and two-way checks used teams created through New Game. The rotation and offline checks used seeded rosters and games. All scoring actions used the app controls.

| Area | Result |
| --- | --- |
| First appearance | All ten home and away cases passed. The highlighted player, plate, saved IDs, Logs, Box and Stats agreed. The automated tests also verified a single write, no extra reads or requests, and no pitch-history scans for batter selection. |
| Pending plays | Open pickers, SUB P, runner destinations, both Back steps, Record Play and automatic home runs passed. Undo stayed disabled after prior base, out, half-inning, inning and substitution events. The interaction suite also rejected a stale confirmation. |
| Rotation and history | Baseball and softball preserved Alex’s double and Blake’s single through Casey’s entry. Position swaps, opposing changes and a nonbatting pitcher change preserved the 2–1 count and final-slot wrap. |
| Two-way totals | Box and Stats counted each result once. Both Stats filters showed two appearances and two hits for Alex across two games. The page tests covered both teams and multiple appearances in one game. |
| Runner selections | WP and PB reopened with the correct runners after replacement and Undo. Box credited the restored run. The pinch-run picker closed after scoring. Only the two-way player's batting slot accepted Blake. The automated suite also covered a pitcher batting tenth. |
| Pitching credit | Both sports showed 11 → 12 pitches, 12 on reload and 0 → 1 in the next half. Chrome verified both pickoff results and a position swap followed by reload. Automated tests also covered Undo across the half and older games without pitcher IDs. |
| Offline recovery | Chrome confirmed service-worker control and served reloads offline. In both sports, reopening through Games preserved the substitution and then the hit. Undo returned Blake, then Alex. Undoing a live substitution kept four pitches at 3–1. Undo Pitch returned to three pitches at 2–1. Connectivity was restored afterward. |

All scenarios in this guide passed. Browser checks were limited to Chrome. Recovering unsaved pitches after a reload remains a separate [roadmap item](../../docs/ROADMAP.md#1-recover-a-live-at-bat).
