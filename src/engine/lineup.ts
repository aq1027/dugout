import type { Id, InningHalfType } from '../models/common';
import type { DerivedGameState, Game } from '../models/game';
import type { Lineup, LineupSlot } from '../models/lineup';

/** Replay the lineup without rewriting starter or substitution history. */
export function resolveLineupSlots(lineup: Lineup): LineupSlot[] {
  const slots = lineup.startingOrder.map(slot => ({ ...slot }));
  for (const { orderSlot, inPlayerId, outPlayerId, position } of lineup.substitutions) {
    if (!Number.isInteger(orderSlot) || orderSlot < 0 || orderSlot >= slots.length) continue;
    const slot = slots[orderSlot];
    // A position edit can outlive the substitution that brought that player in.
    if (inPlayerId !== outPlayerId) slot.playerId = inPlayerId;
    slot.position = position;
  }
  return slots;
}

type Turn = Pick<DerivedGameState, 'halfInning' | 'awayBatterIndex' | 'homeBatterIndex'>;

/** The engine advances the order. Only wrap here for short lineups. */
export function selectActiveBatter(slots: { away: LineupSlot[]; home: LineupSlot[] }, turn: Turn) {
  const isAway = turn.halfInning === 'top';
  const order = isAway ? slots.away : slots.home;
  const index = isAway ? turn.awayBatterIndex : turn.homeBatterIndex;
  const orderIndex = index % order.length;
  return { isAway, orderIndex, playerId: order[orderIndex].playerId };
}

export type ActiveBatter = ReturnType<typeof selectActiveBatter>;

/** Count a pitcher's saved sequences. Live pitches stay with the at-bat panel. */
export function countCommittedPitches(game: Game, half: InningHalfType, pitcherId: Id): number {
  const lineup = half === 'top' ? game.homeLineup : game.awayLineup;
  let legacyPitcher = lineup.startingOrder.find(slot => slot.position === 1)?.playerId;
  // Either team can replace its pitcher in either half. For older appearances,
  // identify changes by incoming player in this team's history, even while batting.
  const replacements = new Set(lineup.substitutions
    .filter(sub => sub.position === 1 && sub.inPlayerId !== sub.outPlayerId)
    .map(sub => sub.inPlayerId));

  let count = 0;
  for (const event of game.events) {
    if (event.type === 'substitution' && event.position === 1 && replacements.has(event.inPlayerId)) {
      legacyPitcher = event.inPlayerId;
    }
    if (event.halfInning === half && (event.pitcherId ?? legacyPitcher) === pitcherId) {
      count += event.pitchSequence?.length ?? 0;
    }
  }
  return count;
}
