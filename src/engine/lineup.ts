import type { DerivedGameState } from '../models/game';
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
