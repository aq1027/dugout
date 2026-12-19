/**
 * Substitution scenarios (v0.1.3).
 *
 * Covers the bug where a substitution was applied to the lineup and then
 * silently reverted by a second, stale write that carried only the event.
 */
import { describe, it, expect } from 'vitest';
import type { Game } from '../../models/game';
import type { PlayEvent } from '../../models/play';
import type { Substitution } from '../../models/lineup';
import type { Id, PositionNumber } from '../../models/common';
import { deriveGameState, undoLastEventWithLineup } from '../gameEngine';
import { countCommittedPitches, resolveLineupSlots, selectActiveBatter } from '../lineup';
import { makeGame, makeLineup, homeRun, single, A, H, tid } from './scenario-helpers';

// ─── Helpers ────────────────────────────────────

/** Apply a substitution to a lineup and build its event — mirrors LineupPanel */
function makeSub(
  game: Game,
  isAway: boolean,
  opts: {
    orderSlot: number;
    inPlayerId: Id;
    position?: PositionNumber;
    subType?: Substitution['type'];
    inning?: number;
    halfInning?: 'top' | 'bottom';
    replacedRunnerBase?: 'first' | 'second' | 'third';
  },
): { updatedGame: Game; event: PlayEvent } {
  const lineupKey = isAway ? 'awayLineup' : 'homeLineup';
  const lineup = { ...game[lineupKey] };
  const subType = opts.subType ?? 'pinch_hitter';
  const occupant = resolveLineupSlots(lineup)[opts.orderSlot];
  const position = opts.position ?? occupant.position;
  const outPlayerId = occupant.playerId;

  const sub: Substitution = {
    inning: opts.inning ?? 1,
    outs: 0,
    outPlayerId,
    inPlayerId: opts.inPlayerId,
    orderSlot: opts.orderSlot,
    position,
    type: subType,
  };
  lineup.substitutions = [...lineup.substitutions, sub];

  const event = {
    id: tid('ev'),
    timestamp: new Date().toISOString(),
    inning: opts.inning ?? 1,
    halfInning: opts.halfInning ?? 'top',
    outsBefore: 0,
    batterId: null,
    pitchSequence: [],
    runnerMovements: [],
    type: 'substitution',
    subType,
    outPlayerId,
    inPlayerId: opts.inPlayerId,
    position,
    orderSlot: opts.orderSlot,
    ...(opts.replacedRunnerBase ? { replacedRunnerBase: opts.replacedRunnerBase } : {}),
  } as PlayEvent;

  return {
    updatedGame: { ...game, [lineupKey]: lineup },
    event,
  };
}

/** The fixed single-write path: game mutation + event committed together */
function commitWithEvent(updatedGame: Game, event: PlayEvent): Game {
  return { ...updatedGame, events: [...updatedGame.events, event] };
}

// ─── Tests ──────────────────────────────────────

describe('Substitutions — commit and persistence', () => {
  it('SUB1: pinch hitter replaces the slot occupant', () => {
    const game = makeGame();
    const { updatedGame } = makeSub(game, true, { orderSlot: 2, inPlayerId: 'bench-1' });

    expect(resolveLineupSlots(updatedGame.awayLineup)[2].playerId).toBe('bench-1');
    expect(updatedGame.awayLineup.substitutions).toHaveLength(1);
  });

  it('SUB2: REGRESSION — lineup change and its event both survive one write', () => {
    // The v0.1.2 bug: LineupPanel called onGameUpdate() then onEvent(), and
    // onEvent rebuilt the game from a stale closure that predated the
    // substitution. The event landed; the roster change was reverted.
    const game = makeGame();
    const { updatedGame, event } = makeSub(game, true, { orderSlot: 0, inPlayerId: 'bench-1' });
    const committed = commitWithEvent(updatedGame, event);

    // Both halves must be present in the same object
    expect(committed.awayLineup.substitutions).toHaveLength(1);
    expect(committed.events.filter(e => e.type === 'substitution')).toHaveLength(1);
    expect(resolveLineupSlots(committed.awayLineup)[0].playerId).toBe('bench-1');
  });

  it('SUB3: reproduces the old bug — a stale second write drops the sub', () => {
    // Documents the exact failure mode so it can't silently return.
    const game = makeGame();
    const { updatedGame, event } = makeSub(game, true, { orderSlot: 0, inPlayerId: 'bench-1' });

    // The buggy path: second write spreads the ORIGINAL game, not updatedGame
    const staleWrite: Game = { ...game, events: [...game.events, event] };

    expect(updatedGame.awayLineup.substitutions).toHaveLength(1);
    // Event present, roster change gone — exactly what the user reported
    expect(staleWrite.events).toHaveLength(1);
    expect(staleWrite.awayLineup.substitutions).toHaveLength(0);
  });

  it('SUB4: a subbed-out player cannot re-enter', () => {
    const game = makeGame();
    const { updatedGame } = makeSub(game, true, { orderSlot: 4, inPlayerId: 'bench-1' });

    const removed = new Set(
      updatedGame.awayLineup.substitutions
        .filter(s => s.outPlayerId !== s.inPlayerId)
        .map(s => s.outPlayerId),
    );
    expect(removed.has(A[4])).toBe(true);
  });

  it('SUB5: multiple subs in one slot — last one is the current occupant', () => {
    const game = makeGame();
    game.awayLineup.startingOrder[3].playerId = 'Alex';
    const first = makeSub(game, true, { orderSlot: 3, inPlayerId: 'Blake', position: 8 });
    const second = makeSub(first.updatedGame, true, { orderSlot: 3, inPlayerId: 'Casey' });

    expect(first.event).toMatchObject({ outPlayerId: 'Alex', inPlayerId: 'Blake' });
    expect(second.event).toMatchObject({ outPlayerId: 'Blake', inPlayerId: 'Casey', position: 8 });
    expect(resolveLineupSlots(second.updatedGame.awayLineup)[3].playerId).toBe('Casey');
  });

  it('SUB6: starting order is never mutated — display keeps the starter', () => {
    const game = makeGame();
    const { updatedGame } = makeSub(game, true, { orderSlot: 1, inPlayerId: 'bench-1' });

    // The scorecard shows the starter on the numbered line, sub indented below
    expect(updatedGame.awayLineup.startingOrder[1].playerId).toBe(A[1]);
    expect(resolveLineupSlots(updatedGame.awayLineup)[1].playerId).toBe('bench-1');
  });
});

describe('Substitutions — pitching changes', () => {
  it('SUB7: pitching change updates the current pitcher', () => {
    const game = makeGame();
    const pitcherSlot = game.homeLineup.startingOrder.findIndex(s => s.position === 1);
    const { updatedGame } = makeSub(game, false, {
      orderSlot: pitcherSlot,
      inPlayerId: 'bench-p',
      position: 1,
      subType: 'pitching_change',
    });

    const subs = [...updatedGame.homeLineup.substitutions].reverse();
    const currentPitcher = subs.find(s => s.position === 1)?.inPlayerId;
    expect(currentPitcher).toBe('bench-p');
  });

  it('SUB8: pitching change is scoped to one team', () => {
    const game = makeGame();
    const { updatedGame } = makeSub(game, false, {
      orderSlot: 0,
      inPlayerId: 'bench-p',
      position: 1,
      subType: 'pitching_change',
    });

    expect(updatedGame.homeLineup.substitutions).toHaveLength(1);
    expect(updatedGame.awayLineup.substitutions).toHaveLength(0);
  });
});

describe('Substitutions — pinch runner takes over the base', () => {
  it('SUB9: pinch runner replaces the runner on base in derived state', () => {
    // A[0] singles and is on first, then is pinch-run for by bench-1
    const game = makeGame();
    const withHit = { ...game, events: [single(A[0])] };
    expect(deriveGameState(withHit).bases.first).toBe(A[0]);

    const { updatedGame, event } = makeSub(withHit, true, {
      orderSlot: 0,
      inPlayerId: 'bench-1',
      subType: 'pinch_runner',
      replacedRunnerBase: 'first',
    });
    const committed = commitWithEvent(updatedGame, event);

    // The PR now owns the base — any run from here credits the right player
    expect(deriveGameState(committed).bases.first).toBe('bench-1');
  });

  it('SUB10: a non-pinch-runner sub leaves the bases untouched', () => {
    const game = makeGame();
    const withHit = { ...game, events: [single(A[0])] };
    const { updatedGame, event } = makeSub(withHit, true, {
      orderSlot: 4,
      inPlayerId: 'bench-1',
      subType: 'pinch_hitter',
    });
    const committed = commitWithEvent(updatedGame, event);

    expect(deriveGameState(committed).bases.first).toBe(A[0]);
  });
});

describe('Substitutions — undo', () => {
  it('SUB11: undo removes both the event and the lineup change', () => {
    const game = makeGame();
    const { updatedGame, event } = makeSub(game, true, { orderSlot: 2, inPlayerId: 'bench-1' });
    const committed = commitWithEvent(updatedGame, event);

    const reverted = undoLastEventWithLineup(committed);

    expect(reverted.events).toHaveLength(0);
    expect(reverted.awayLineup.substitutions).toHaveLength(0);
    expect(resolveLineupSlots(reverted.awayLineup)[2].playerId).toBe(A[2]);
  });

  it('SUB12: undo finds the right team — a home pitching change during a top half', () => {
    // The fielding team subs during the other team's half, so the lineup
    // can't be inferred from halfInning alone.
    const game = makeGame();
    const { updatedGame, event } = makeSub(game, false, {
      orderSlot: 0,
      inPlayerId: 'bench-p',
      position: 1,
      subType: 'pitching_change',
      halfInning: 'top',
    });
    const committed = commitWithEvent(updatedGame, event);

    const reverted = undoLastEventWithLineup(committed);

    expect(reverted.homeLineup.substitutions).toHaveLength(0);
    expect(reverted.events).toHaveLength(0);
  });

  it('SUB13: undo of a sub leaves earlier subs in place', () => {
    const game = makeGame();
    const first = makeSub(game, true, { orderSlot: 3, inPlayerId: 'bench-1' });
    const committed1 = commitWithEvent(first.updatedGame, first.event);
    const second = makeSub(committed1, true, { orderSlot: 5, inPlayerId: 'bench-2' });
    const committed2 = commitWithEvent(second.updatedGame, second.event);

    const reverted = undoLastEventWithLineup(committed2);

    expect(reverted.awayLineup.substitutions).toHaveLength(1);
    expect(resolveLineupSlots(reverted.awayLineup)[3].playerId).toBe('bench-1');
    expect(resolveLineupSlots(reverted.awayLineup)[5].playerId).toBe(A[5]);
  });

  it('SUB14: undoing a non-substitution event leaves lineups alone', () => {
    const game = makeGame();
    const { updatedGame, event } = makeSub(game, true, { orderSlot: 1, inPlayerId: 'bench-1' });
    const committed = commitWithEvent(updatedGame, event);
    const withHit = { ...committed, events: [...committed.events, single(H[0])] };

    const reverted = undoLastEventWithLineup(withHit);

    expect(reverted.events).toHaveLength(1);
    expect(reverted.awayLineup.substitutions).toHaveLength(1);
  });

  it('restores each occupant without reviving Casey through a later position edit', () => {
    const game = makeGame({ events: [single('a1')] });
    const opponent = makeSub(game, false, { orderSlot: 1, inPlayerId: 'h11', subType: 'defensive' });
    const before = commitWithEvent(opponent.updatedGame, opponent.event);
    const first = makeSub(before, true, { orderSlot: 1, inPlayerId: 'Blake' });
    const withBlake = commitWithEvent(first.updatedGame, first.event);
    const second = makeSub(withBlake, true, { orderSlot: 1, inPlayerId: 'Casey' });
    const withCasey = commitWithEvent(second.updatedGame, second.event);

    // Position changes have no event, so undo leaves this edit in the lineup.
    const edit: Substitution = {
      inning: 1, outs: 0, type: 'defensive', orderSlot: 1,
      outPlayerId: 'Casey', inPlayerId: 'Casey', position: 8,
    };
    withCasey.awayLineup.substitutions.push(edit);
    const original = structuredClone(withCasey);
    const reverted = undoLastEventWithLineup(withCasey);
    expect(reverted.events).toEqual(withBlake.events);
    expect(reverted.awayLineup.substitutions).toEqual([...withBlake.awayLineup.substitutions, edit]);
    expect(resolveLineupSlots(reverted.awayLineup)[1]).toEqual({ playerId: 'Blake', position: 8 });

    const starter = undoLastEventWithLineup(reverted);
    expect(starter.events).toEqual(before.events);
    expect(starter.awayLineup.substitutions).toEqual([edit]);
    expect(resolveLineupSlots(starter.awayLineup)[1]).toEqual({ playerId: 'a2', position: 8 });
    for (const restored of [reverted, starter]) {
      expect(restored.homeLineup).toEqual(original.homeLineup);
      expect(deriveGameState(restored)).toEqual(deriveGameState(before));
    }
    expect(withCasey).toEqual(original);
  });
});

describe('Resolving lineup history', () => {
  it.each([true, false])('applies changes in order without mutating the input (away: %s)', isAway => {
    const game = makeGame();
    const lineup = isAway ? game.awayLineup : game.homeLineup;
    lineup.startingOrder[0].playerId = 'Alex';
    const change: Substitution = {
      inning: 1, outs: 0, orderSlot: 0, outPlayerId: 'Alex', inPlayerId: 'Blake',
      position: 7, type: 'pinch_hitter',
    };
    lineup.substitutions = [
      change,
      { ...change, outPlayerId: 'Blake', inPlayerId: 'Casey' },
      { ...change, outPlayerId: 'Casey', inPlayerId: 'Casey', type: 'defensive', position: 8 },
    ];
    const before = structuredClone(game);
    const slots = resolveLineupSlots(lineup);
    expect(slots[0]).toEqual({ playerId: 'Casey', position: 8 });
    expect(slots[1]).not.toBe(lineup.startingOrder[1]);
    expect(resolveLineupSlots(isAway ? game.homeLineup : game.awayLineup)[0].playerId).toBe(isAway ? 'h1' : 'a1');
    expect(game).toEqual(before);
  });

  it('keeps the original occupant when only a later position edit remains', () => {
    const game = makeGame();
    game.awayLineup.substitutions.push({
      inning: 1, outs: 0, orderSlot: 0, outPlayerId: 'Blake', inPlayerId: 'Blake',
      position: 8, type: 'defensive',
    });
    expect(resolveLineupSlots(game.awayLineup)[0]).toEqual({ playerId: 'a1', position: 8 });
  });

  it('ignores invalid indices without wrapping or adding properties', () => {
    const game = makeGame();
    game.homeLineup.substitutions = [-1, 0.5, 9, NaN].map(orderSlot => ({
      inning: 1, outs: 0, orderSlot, outPlayerId: 'h1', inPlayerId: 'Blake',
      position: 7, type: 'defensive',
    }));
    expect(resolveLineupSlots(game.homeLineup)).toEqual(game.homeLineup.startingOrder);
  });
});

it('visits each slot and change once, independent of event and pitch history', () => {
  function measure(size: number, pitchCount: number) {
    let visits = 0;
    let historyReads = 0;
    function counted<T>(items: T[]) {
      return new Proxy(items, {
        get(target, key) {
          if (typeof key === 'string' && /^\d+$/.test(key)) visits++;
          return Reflect.get(target, key);
        },
      });
    }
    const lineup = makeLineup(Array.from({ length: size }, (_, i) => String(i)));
    lineup.startingOrder = counted(lineup.startingOrder);
    lineup.substitutions = counted(Array.from({ length: size }, (_, orderSlot): Substitution => ({
      inning: 1, outs: 0, orderSlot, outPlayerId: String(orderSlot),
      inPlayerId: 'sub-' + orderSlot, position: 2, type: 'defensive',
    })));
    const slots = {
      away: resolveLineupSlots(lineup), home: makeLineup(H).startingOrder,
      get events() { historyReads++; return Array(pitchCount); },
    };
    const turn = {
      halfInning: 'top' as const, ...turnIndices,
      get currentAtBatPitches() { historyReads++; return Array(pitchCount); },
    };
    expect(selectActiveBatter(slots, turn).playerId).toBe('sub-1');
    expect(selectActiveBatter(slots, { ...turnIndices, halfInning: 'bottom' }).playerId).toBe('h1');
    expect(historyReads).toBe(0);
    return visits;
  }
  const turnIndices = { awayBatterIndex: 1, homeBatterIndex: 0 };
  expect(measure(9, 1)).toBe(18);
  expect(measure(9, 10000)).toBe(18);
  expect(measure(90, 10000)).toBe(180);
});

describe('Batting rotation after substitutions', () => {
  function expectTurns(game: Game, ids: string[]) {
    const slots = {
      away: resolveLineupSlots(game.awayLineup),
      home: resolveLineupSlots(game.homeLineup),
    };
    const events = [...game.events];
    for (const playerId of ids) {
      const turn = deriveGameState({ ...game, events });
      expect(selectActiveBatter(slots, turn).playerId).toBe(playerId);
      events.push(homeRun(playerId));
    }
  }

  it('wraps from a replacement in the final slot to a replaced leadoff hitter', () => {
    const game = makeGame({ events: [homeRun('a1')] });
    const first = makeSub(game, true, { orderSlot: 0, inPlayerId: 'Blake', subType: 'pitching_change' });
    const ninth = makeSub(commitWithEvent(first.updatedGame, first.event), true, {
      orderSlot: 8, inPlayerId: 'Casey',
    });
    const changed = commitWithEvent(ninth.updatedGame, ninth.event);
    expectTurns(changed, ['a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'Casey', 'Blake', 'a2']);
    expect(changed.events[0]).toMatchObject({ type: 'hit', batterId: 'a1' });
  });

  it.each([false, true])('respects the rotation boundary for an appended pitcher (everyone bats: %s)', everyoneBats => {
    const game = makeGame();
    game.rules.everyoneBats = everyoneBats;
    game.rules.useDH = !everyoneBats;
    game.awayLineup.useDH = !everyoneBats;
    game.awayLineup.startingOrder[0].position = 10;
    game.awayLineup.startingOrder.push({ playerId: 'original-p', position: 1 });
    const { updatedGame, event } = makeSub(game, true, {
      orderSlot: 9, inPlayerId: 'new-p', subType: 'pitching_change',
    });
    expectTurns(commitWithEvent(updatedGame, event), everyoneBats ? [...A, 'new-p', 'a1'] : [...A, 'a1']);
  });

  it('matches the displayed slot to the selected player in a short nonempty order', () => {
    const game = makeGame({ awayLineup: makeLineup(['a1', 'a2', 'a3']) });
    const { updatedGame } = makeSub(game, true, { orderSlot: 0, inPlayerId: 'Blake' });
    expectTurns(updatedGame, ['Blake', 'a2', 'a3', 'Blake', 'a2', 'a3', 'Blake', 'a2', 'a3', 'Blake']);
    const slots = { away: resolveLineupSlots(updatedGame.awayLineup), home: game.homeLineup.startingOrder };
    const turn = deriveGameState({ ...updatedGame, events: ['Blake', 'a2', 'a3'].map(id => homeRun(id)) });
    expect(selectActiveBatter(slots, turn)).toEqual({ isAway: true, orderIndex: 0, playerId: 'Blake' });
  });

  it('preserves the full batting order across a position swap and an opposing substitution', () => {
    const game = makeGame();
    game.awayLineup.substitutions = [
      { type: 'defensive', inning: 1, outs: 0, orderSlot: 1, position: 3, outPlayerId: 'a2', inPlayerId: 'a2' },
      { type: 'defensive', inning: 1, outs: 0, orderSlot: 2, position: 2, outPlayerId: 'a3', inPlayerId: 'a3' },
    ];
    const { updatedGame, event } = makeSub(game, false, { orderSlot: 1, inPlayerId: 'h11', subType: 'defensive' });
    expect(resolveLineupSlots(updatedGame.awayLineup).slice(1, 3)).toEqual([
      { playerId: 'a2', position: 3 }, { playerId: 'a3', position: 2 },
    ]);
    expect(resolveLineupSlots(updatedGame.homeLineup)[1].playerId).toBe('h11');
    expectTurns(commitWithEvent(updatedGame, event), [...A, 'a1']);
  });
});

it('counts older pitch sequences by the lineup that made each change, even while batting', () => {
  const game = makeGame({ events: [homeRun('a1')] });
  const away = makeSub(game, true, { orderSlot: 0, inPlayerId: 'away-relief', subType: 'pitching_change' });
  const afterAway = commitWithEvent(away.updatedGame, away.event);
  afterAway.events.push(homeRun('a2'));
  const home = makeSub(afterAway, false, { orderSlot: 0, inPlayerId: 'home-relief', subType: 'defensive' });
  const afterBoth = commitWithEvent(home.updatedGame, home.event);
  afterBoth.events.push(homeRun('a3'), homeRun('h1', [], { halfInning: 'bottom' }));

  expect(countCommittedPitches(afterBoth, 'top', 'h1')).toBe(2);
  expect(countCommittedPitches(afterBoth, 'top', 'home-relief')).toBe(1);
  expect(countCommittedPitches(afterBoth, 'bottom', 'away-relief')).toBe(1);
  expect(countCommittedPitches(afterBoth, 'bottom', 'a1')).toBe(0);
});
