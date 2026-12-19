// @vitest-environment jsdom
import { standardGame, startGame } from './gamePageFixture'
import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { db } from '../../db'
import { deriveGameState } from '../../engine/gameEngine'
import { computeBattingStats } from '../../engine/statsEngine'
import { homeRun, threeOuts, A } from '../../engine/__tests__/scenario-helpers'
import { StatsPage } from '../StatsPage'

it('shows the loaded leadoff batter before a change', async () => {
  const { remount, saved } = await startGame()
  await saved(0)
  await remount()
  expect(document.querySelector('.batter-name')?.textContent).toBe('#1 Alex Lee')
})

it('shows Blake at the plate immediately after replacing Alex in slot one', async () => {
  const { tap, sub, saved } = await startGame()
  expect(document.querySelector('.batter-name')?.textContent).toBe('#1 Alex Lee')
  await tap('Away')
  await sub(0, 'Pinch Hit')
  // Observe only selection, before the fixture reads back the saved game.
  const writes = vi.spyOn(db.games, 'put')
  const reads = (['get', 'getAll', 'getKey', 'getAllKeys', 'count', 'openCursor', 'openKeyCursor'] as const)
    .flatMap(method => [vi.spyOn(IDBObjectStore.prototype, method), vi.spyOn(IDBIndex.prototype, method)])
  const fetch = vi.spyOn(globalThis, 'fetch')
  const xhr = vi.spyOn(XMLHttpRequest.prototype, 'send')
  await tap('#11 Blake Lee')
  expect(writes).toHaveBeenCalledTimes(1)
  for (const read of reads) expect(read).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
  expect(xhr).not.toHaveBeenCalled()
  const record = await saved(1)
  expect(record.awayLineup.substitutions[0].inPlayerId).toBe('a11')
  expect(document.querySelector('.current-batter .sub-player')?.textContent).toBe('#11 Blake Lee')
  expect(document.querySelector('.batter-name')?.textContent).toBe('#11 Blake Lee')
})

const outcomes = [
  { type: 'hit', taps: ['In Play →', '1B', 'Record Play ✓'], log: 'single', ab: 1, h: 1, outs: 0 },
  { type: 'walk', taps: ['Ball', 'Ball', 'Ball', 'Ball'], log: 'BB', ab: 0, h: 0, outs: 0 },
  { type: 'hit_by_pitch', taps: ['HBP'], log: 'HBP', ab: 0, h: 0, outs: 0 },
  { type: 'strikeout', taps: ['Looking', 'Looking', 'Looking'], log: 'ꓘ', ab: 1, h: 0, outs: 1 },
  { type: 'out', taps: ['In Play →', 'Ground', 'SS (6)', '1B (3)', 'Record Play ✓'], log: 'ground out (6-3)', ab: 1, h: 0, outs: 1 },
]

function rowNumbers(cell: HTMLElement, count: number) {
  return Array.from(cell.closest('tr')!.cells).slice(1, count + 1).map(td => Number(td.textContent))
}

describe.each([
  { team: 'Away', half: 'top', starter: 'a1', blake: 'a11', index: 'awayBatterIndex' },
  { team: 'Home', half: 'bottom', starter: 'h1', blake: 'h11', index: 'homeBatterIndex' },
] as const)('$team pinch hitter', ({ team, half, starter, blake, index }) => {
  it.each(outcomes)('credits the replacement for a $type', async ({ type, taps, log, ab, h, outs }) => {
    const game = standardGame()
    if (half === 'bottom') game.events = threeOuts(1, 'top', A)
    const { tap, saved, sub, user } = await startGame(game)
    const before = game.events.length
    if (type === 'hit') await tap('Ball', 'Ball', 'Looking')
    await tap(team)
    await sub(0, 'Pinch Hit')
    await tap('#11 Blake Lee')
    expect(document.querySelector('.current-batter .sub-player')?.textContent).toBe('#11 Blake Lee')
    expect(document.querySelector('.batter-name')?.textContent).toBe('#11 Blake Lee')
    expect(document.querySelector('.batter-order')?.textContent).toBe('#1')
    expect(document.querySelector('.count-display')?.textContent).toBe(type === 'hit' ? '2-1' : '0-0')
    const changed = await saved(before + 1)
    expect(changed.events.at(-1)).toMatchObject({
      type: 'substitution', batterId: null, orderSlot: 0, outPlayerId: starter, inPlayerId: blake,
    })
    expect(deriveGameState(changed)).toMatchObject({ [index]: 0, awayScore: 0, homeScore: 0, outs: 0 })

    await tap(...taps)
    const record = await saved(before + 2)
    const { events } = record
    const play = events.at(-1)!
    expect(play).toMatchObject({ type, batterId: blake, halfInning: half, inning: 1 })
    if (type === 'hit') {
      expect(play.pitchSequence.map(p => p.result)).toEqual(['ball', 'ball', 'strike_looking', 'in_play'])
    }
    for (const movement of play.runnerMovements) expect(movement.runnerId).toBe(blake)
    expect(deriveGameState(record)).toMatchObject({
      [index]: 1, outs, bases: { first: outs ? null : blake, second: null, third: null },
    })
    expect(document.querySelector('.batter-order')?.textContent).toBe('#2')
    const bb = Number(type === 'walk')
    const so = Number(type === 'strikeout')
    expect(computeBattingStats(events, blake)).toMatchObject({
      pa: 1, ab, h, bb, so, hbp: Number(type === 'hit_by_pitch'),
    })
    expect(computeBattingStats(events, starter).pa).toBe(0)

    await tap('Logs')
    expect(document.querySelector('.game-log')?.textContent).toContain(`#11 Blake Lee — ${log}`)
    await tap('Box')
    const box = within(screen.getByText(`Batters - ${team}`).closest('table')!)
    expect(rowNumbers(box.getByText('Lee, B'), 6)).toEqual([ab, 0, h, 0, bb, so])
    expect(rowNumbers(box.getByText('Lee, A'), 6)).toEqual([0, 0, 0, 0, 0, 0])

    cleanup()
    render(<StatsPage />)
    await user.selectOptions(screen.getByRole('combobox'), await screen.findByRole('option', { name: team }))
    expect(rowNumbers(screen.getByText('#11 Blake Lee'), 2)).toEqual([1, h])
    expect(screen.queryByText('#1 Alex Lee')).toBeNull()
  })
})

it.each([
  { type: 'hit', taps: ['HR'], to: 'home', log: 'home run' },
  { type: 'error', taps: ['Error', 'SS (6)', 'Record Play ✓'], to: 'first', log: 'E6' },
  { type: 'fielders_choice', taps: ['FC', 'SS (6)', '2B (4)', 'Record Play ✓'], to: 'first', log: 'FC (6-4)' },
  { type: 'dropped_third_strike', taps: ['Drop K', '1B', 'Record Play ✓'], to: 'first', log: 'Dropped 3rd strike (safe)' },
])('keeps the replacement ID through $log', async ({ type, taps, to, log }) => {
  const { tap, sub, saved } = await startGame()
  const force = type === 'fielders_choice'
  if (force) await tap('In Play →', '1B', 'Record Play ✓')
  if (type === 'dropped_third_strike') await tap('Looking', 'Looking')
  await tap('Away')
  await sub(force ? 1 : 0, 'Pinch Hit')
  await tap('#11 Blake Lee', 'In Play →', ...taps)
  const record = await saved(force ? 3 : 2)
  const play = record.events.at(-1)!
  expect(play).toMatchObject({ type, batterId: 'a11' })
  expect(play.runnerMovements).toContainEqual({ from: 'batter', to, runnerId: 'a11' })
  if (force) expect(play.runnerMovements).toContainEqual({ from: 'first', to: 'out', runnerId: 'a1' })
  const h = Number(to === 'home')
  expect(computeBattingStats(record.events, 'a11')).toMatchObject({ pa: 1, ab: 1, h })
  expect(computeBattingStats(record.events, force ? 'a2' : 'a1').pa).toBe(0)
  await tap('Logs')
  expect(document.querySelector('.game-log')?.textContent).toContain(`#11 Blake Lee — ${log}`)
  await tap('Box')
  expect(rowNumbers(screen.getByText('Lee, B'), 3)).toEqual([1, h, h])
  cleanup()
  render(<StatsPage />)
  expect(rowNumbers(await screen.findByText('#11 Blake Lee'), 2)).toEqual([1, h])
})

describe.each(['baseball', 'softball'] as const)('%s batting order', sport => {
  function rotationGame() {
    const game = standardGame()
    game.sport = sport
    game.innings = game.rules.innings = sport === 'softball' ? 7 : 9
    return game
  }

  it('keeps Alex’s double and Blake’s single when Casey takes the next turn', async () => {
    const { tap, sub, saved, user } = await startGame(rotationGame())
    await tap('In Play →', '2B', 'Record Play ✓', 'Away')
    const original = (await saved(1)).events[0]
    expect(original).toMatchObject({ batterId: 'a1', hitType: 'double' })
    await sub(0, 'Pinch Run')
    await tap('#11 Blake Lee')
    const pinchRun = await saved(2)
    const runner = { orderSlot: 0, outPlayerId: 'a1', inPlayerId: 'a11', position: 9, inning: 1 }
    expect(pinchRun.awayLineup.substitutions).toEqual([{ ...runner, type: 'pinch_runner', outs: 0 }])
    expect(pinchRun.events[1]).toMatchObject({
      ...runner, type: 'substitution', subType: 'pinch_runner', outsBefore: 0, replacedRunnerBase: 'second',
    })
    expect(deriveGameState(pinchRun).bases.second).toBe('a11')

    // Automatic home runs cycle the order without changing halves.
    await tap('Away')
    for (let i = 2; i <= 9; i++) await tap('In Play →', 'HR')
    expect(document.querySelector('.batter-name')?.textContent).toBe('#11 Blake Lee')
    await tap('In Play →', '1B', 'Record Play ✓')
    const hit = (await saved(11)).events.at(-1)
    expect(hit).toMatchObject({ batterId: 'a11', hitType: 'single' })
    const retireSide = async () => {
      for (let i = 0; i < 3; i++) await tap('Looking', 'Looking', 'Looking')
    }
    await retireSide()
    await tap('Away')
    screen.getByText('FLD')
    await sub(0, 'Defensive Sub')
    await tap('#12 Casey 12')
    const defense = await saved(15)
    const replacement = { orderSlot: 0, outPlayerId: 'a11', inPlayerId: 'a12', position: 9, inning: 1 }
    expect(defense.awayLineup.substitutions[1]).toEqual({ ...replacement, type: 'defensive', outs: 0 })
    expect(defense.events.at(-1)).toMatchObject({
      ...replacement, type: 'substitution', subType: 'defensive', halfInning: 'bottom', outsBefore: 0,
    })
    await tap('↩ Undo', 'Undo')
    expect((await saved(14)).awayLineup).toEqual(pinchRun.awayLineup)
    expect(document.querySelector('.active-sub .sub-player')?.textContent).toBe('#11 Blake Lee')
    await sub(0, 'Defensive Sub')
    await tap('#12 Casey 12', 'Away')
    await retireSide()
    for (let i = 5; i <= 9; i++) await tap('In Play →', 'HR')
    expect(document.querySelector('.batter-name')?.textContent).toBe('#12 Casey 12')
    await tap('In Play →', 'Ground', 'SS (6)', '1B (3)', 'Record Play ✓')
    const { events } = await saved(24)
    expect(events[0]).toEqual(original)
    expect(events[10]).toEqual(hit)
    expect(events.at(-1)).toMatchObject({ type: 'out', batterId: 'a12', inning: 2 })
    await tap('Logs')
    const log = document.querySelector('.game-log')?.textContent
    expect(log).toContain('#1 Alex Lee — double')
    expect(log).toContain('#11 Blake Lee — single')
    expect(log).toContain('#12 Casey 12 — ground out')
    await tap('Box')
    const box = within(screen.getByText('Batters - Away').closest('table')!)
    expect(rowNumbers(box.getByText('Lee, A'), 3)).toEqual([1, 0, 1])
    expect(rowNumbers(box.getByText('Lee, B'), 3)).toEqual([1, 1, 1])
    expect(rowNumbers(box.getByText('12, C'), 3)).toEqual([1, 0, 0])
    cleanup()
    render(<StatsPage />)
    await user.selectOptions(screen.getByRole('combobox'), await screen.findByRole('option', { name: 'Away' }))
    expect(rowNumbers(screen.getByText('#1 Alex Lee'), 2)).toEqual([1, 1])
    expect(rowNumbers(screen.getByText('#11 Blake Lee'), 2)).toEqual([1, 1])
    expect(rowNumbers(screen.getByText('#12 Casey 12'), 2)).toEqual([1, 0])
  })

  it('preserves the final batter and count through unrelated changes, then wraps to slot one', async () => {
    const game = rotationGame()
    game.rules.useDH = game.awayLineup.useDH = true
    game.awayLineup.startingOrder[8].position = 10
    game.awayLineup.startingOrder.push({ position: 1, playerId: 'a12' })
    game.events = A.slice(0, 8).map(id => homeRun(id))
    const { tap, sub, saved, remount } = await startGame(game)
    const checkTurn = () => {
      expect(document.querySelector('.batter-name')?.textContent).toBe('#9 Player 9')
      screen.getByText('2-1')
      screen.getByText('11 pitches')
    }
    await tap('Ball', 'Ball', 'Looking', 'Home')
    await sub(7, 'Defensive Sub')
    await tap('#11 Blake Lee', 'Away')
    checkTurn()
    await sub(1, 'Swap Position')
    await tap('#3 Player 3 (1B)')
    checkTurn()
    await tap('SUB P', '#11 Blake Lee')
    checkTurn()
    const record = await saved(10)
    expect(record.awayLineup.substitutions).toMatchObject([
      { orderSlot: 1, outPlayerId: 'a2', inPlayerId: 'a2', position: 3 },
      { orderSlot: 2, outPlayerId: 'a3', inPlayerId: 'a3', position: 2 },
      { orderSlot: 9, outPlayerId: 'a12', inPlayerId: 'a11', position: 1 },
    ])
    expect(record.events.slice(0, 8)).toEqual(game.events)
    await tap('In Play →', 'HR')
    expect((await saved(11)).events.at(-1)?.batterId).toBe('a9')
    expect(document.querySelector('.batter-name')?.textContent).toBe('#1 Alex Lee')
    expect(document.querySelector('.current-batter .lineup-order')?.textContent).toBe('1')
    screen.getByText('12 pitches')
    await remount()
    screen.getByText('12 pitches')
    for (let i = 0; i < 3; i++) await tap('Looking', 'Looking', 'Looking')
    screen.getByText('0 pitches')
    await tap('In Play →', '1B', 'Record Play ✓')
    screen.getByText('1 pitches')
    await tap('↩ Undo', 'Undo')
    screen.getByText('0 pitches')
    await tap('↩ Undo', 'Undo')
    screen.getByText('20 pitches')
  })
})

describe.each([
  { team: 'Away', lineup: 'awayLineup', alex: 'a1', blake: 'a11', opponents: 0 },
  { team: 'Home', lineup: 'homeLineup', alex: 'h1', blake: 'h11', opponents: 3 },
] as const)('$team two-way player', ({ team, lineup, alex, blake, opponents }) => {
  function twoWayGame() {
    const game = standardGame()
    game.rules.useDH = game[lineup].useDH = true
    const order = game[lineup].startingOrder
    order[0].position = 10
    order[8].position = 9
    order.push({ playerId: alex, position: 1 })
    if (team === 'Home') {
      // Keep the other Alex out of the combined Stats view.
      const away = game.awayLineup.startingOrder
      away.push(away.shift()!)
      game.events = threeOuts(1, 'top', ['a2', 'a3', 'a4'])
    }
    return game
  }

  it('allows a pinch runner for the batting slot only and keeps the separate pitcher', async () => {
    const { tap, sub, saved } = await startGame(twoWayGame())
    await tap('In Play →', '1B', 'Record Play ✓', team)
    await sub(9, 'Pinch Run')
    for (const label of ['Pinch Run', 'Pinch Hit']) {
      expect((screen.getByText(label) as HTMLButtonElement).disabled).toBe(true)
    }
    expect((screen.getByText('Defensive Sub') as HTMLButtonElement).disabled).toBe(false)
    await sub(0, 'Pinch Run')
    await tap('#11 Blake Lee')
    const record = await saved(opponents + 2)
    expect(record[lineup].substitutions).toMatchObject([{ orderSlot: 0, outPlayerId: alex, inPlayerId: blake }])
    expect(deriveGameState(record).bases.first).toBe(blake)
    expect(document.querySelector('.lineup-panel-pitcher')?.textContent).toContain('#1 Alex Lee')
    for (let i = 2; i <= 9; i++) await tap('In Play →', 'HR')
    expect(document.querySelector('.batter-name')?.textContent).toBe('#11 Blake Lee')
  })

  function checkBox(ab: number, hits: number) {
    const box = within(screen.getByText(`Batters - ${team}`).closest('table')!)
    expect(box.getAllByText('Lee, A')).toHaveLength(2)
    const [atBats, , totalHits] = rowNumbers(box.getByText('Totals'), 3)
    expect([atBats, totalHits]).toEqual([ab, hits])
  }

  it('counts each game once before and after a replacement and across two games', async () => {
    const { tap, sub, saved, remount, user } = await startGame(twoWayGame())
    async function checkStats(games: number, ab: number, hits: number, replaced: boolean) {
      cleanup()
      render(<StatsPage />)
      const option = await screen.findByRole('option', { name: team })
      for (const filter of ['all', team]) {
        if (filter === team) await user.selectOptions(screen.getByRole('combobox'), option)
        expect.soft(rowNumbers(screen.getByText('#1 Alex Lee'), 2)).toEqual([games, games])
        if (replaced) {
          expect.soft(rowNumbers(screen.getByText('#11 Blake Lee'), 2)).toEqual([1, 0])
        } else {
          expect(screen.queryByText('#11 Blake Lee')).toBeNull()
        }
        const totalAB = ab + (filter === 'all' ? games * opponents : 0)
        const avg = screen.getByText('Team AVG').previousElementSibling!.textContent
        expect.soft(Number(avg)).toBeCloseTo(hits / totalAB, 3)
      }
    }

    await tap('In Play →', '1B', 'Record Play ✓', 'Box')
    expect((await saved(opponents + 1)).events.at(-1)).toMatchObject({ batterId: alex, hitType: 'single' })
    checkBox(1, 1)
    await checkStats(1, 1, 1, false)

    await remount()
    for (let i = 2; i <= 9; i++) await tap('In Play →', 'HR')
    await tap(team)
    await sub(0, 'Pinch Hit')
    await tap('#11 Blake Lee', 'In Play →', 'Ground', 'SS (6)', '1B (3)', 'Record Play ✓', 'Box')
    const first = await saved(opponents + 11)
    expect(first.events.at(-1)).toMatchObject({ batterId: blake, type: 'out' })
    expect(first[lineup].substitutions).toMatchObject([{ orderSlot: 0, outPlayerId: alex, inPlayerId: blake }])
    expect(first[lineup].startingOrder[9]).toEqual({ position: 1, playerId: alex })
    checkBox(10, 9)
    await checkStats(1, 10, 9, true)

    const second = await startGame(twoWayGame())
    await second.tap('In Play →', '1B', 'Record Play ✓', 'Box')
    expect((await second.saved(opponents + 1)).events.at(-1)?.batterId).toBe(alex)
    checkBox(1, 1)
    await checkStats(2, 11, 10, true)
  })

  it('retains two distinct appearances for the same player in one game', async () => {
    const { tap, saved } = await startGame(twoWayGame())
    for (let i = 1; i <= 9; i++) await tap('In Play →', 'HR')
    await tap('Looking', 'Looking', 'Looking', 'Box')
    const record = await saved(opponents + 10)
    expect(record.events.filter(e => e.batterId === alex).map(e => e.type)).toEqual(['hit', 'strikeout'])
    checkBox(10, 9)
    cleanup()
    render(<StatsPage />)
    expect(rowNumbers(await screen.findByText('#1 Alex Lee'), 2)).toEqual([2, 1])
  })
})

describe('Substitution recovery', () => {
  function expectTurn(name: string, count: string, pitches: number) {
    expect(document.querySelector('.batter-name')?.textContent).toBe(name)
    expect(document.querySelector('.count-display')?.textContent).toBe(count)
    expect(document.querySelector('.pitches')?.textContent).toBe(`${pitches} pitches`)
  }

  it.each([
    { pitches: [], count: '0-0', sequence: ['in_play'] },
    { pitches: ['Ball', 'Ball', 'Looking'], count: '2-1', sequence: ['ball', 'ball', 'strike_looking', 'in_play'] },
  ])('reopens both saved states and undoes a single at $count before undoing the substitution', async ({
    pitches, count, sequence,
  }) => {
    const game = standardGame()
    const { tap, sub, saved, remount } = await startGame(game)
    await tap('Away')
    await sub(0, 'Pinch Hit')
    await tap('#11 Blake Lee')
    const changed = await saved(1)
    await remount()
    expectTurn('#11 Blake Lee', '0-0', 0)
    expect(await saved(1)).toEqual(changed)
    expect(changed.awayLineup.substitutions).toHaveLength(1)
    expect(computeBattingStats(changed.events, 'a11').pa).toBe(0)

    await tap(...pitches, 'In Play →', '1B', 'Record Play ✓')
    const completed = await saved(2)
    await remount()
    expectTurn('#2 Player 2', '0-0', sequence.length)
    expect(await saved(2)).toEqual(completed)
    expect(completed.events[1].pitchSequence.map(p => p.result)).toEqual(sequence)
    expect(deriveGameState(completed)).toMatchObject({ awayHits: 1, awayBatterIndex: 1, bases: { first: 'a11' } })
    expect(computeBattingStats(completed.events, 'a11')).toMatchObject({ pa: 1, h: 1 })
    expect(computeBattingStats(completed.events, 'a1').pa).toBe(0)
    expect(document.querySelector('.base-first.occupied')).not.toBeNull()

    await tap('↩ Undo', 'Undo')
    const withoutHit = await saved(1)
    expectTurn('#11 Blake Lee', count, pitches.length)
    expect(withoutHit.events).toEqual(changed.events)
    expect(withoutHit.awayLineup).toEqual(changed.awayLineup)
    expect(deriveGameState(withoutHit)).toMatchObject({ awayHits: 0, awayBatterIndex: 0, bases: { first: null } })
    expect(document.querySelector('.base.occupied')).toBeNull()

    await tap('↩ Undo', 'Undo')
    const original = await saved(0)
    expectTurn('#1 Alex Lee', count, pitches.length)
    expect(original.awayLineup).toEqual(game.awayLineup)
    expect(deriveGameState(original)).toEqual(deriveGameState(game))
    expect((screen.getByText('↩ Undo') as HTMLButtonElement).disabled).toBe(true)
  })

  it('restores Blake after undoing only Casey and keeps the earlier runner and pitches', async () => {
    const { tap, sub, saved, remount } = await startGame()
    await tap('In Play →', '1B', 'Record Play ✓', 'Away')
    await sub(1, 'Pinch Hit')
    await tap('#11 Blake Lee')
    const first = await saved(2)
    await sub(1, 'Pinch Hit')
    await tap('#12 Casey 12')
    await saved(3)
    await remount()
    expectTurn('#12 Casey 12', '0-0', 1)
    await tap('Ball', '↩ Undo', 'Undo')
    const restored = await saved(2)
    expectTurn('#11 Blake Lee', '1-0', 2)
    expect(restored.events).toEqual(first.events)
    expect(restored.awayLineup).toEqual(first.awayLineup)
    expect(deriveGameState(restored)).toMatchObject({ bases: { first: 'a1' }, awayHits: 1 })
    await tap('In Play →', '1B', 'Record Play ✓')
    const result = await saved(3)
    expect(result.events[2]).toMatchObject({
      batterId: 'a11', pitchSequence: [{ result: 'ball' }, { result: 'in_play' }],
    })
    expect(deriveGameState(result).bases).toEqual({ first: 'a11', second: 'a1', third: null })
    expect(computeBattingStats(result.events, 'a12').pa).toBe(0)
    expectTurn('#3 Player 3', '0-0', 3)
  })

  it.each([
    { slot: 0, batter: '#11 Blake Lee', outgoing: 'a1' },
    { slot: 3, batter: '#1 Alex Lee', outgoing: 'a4' },
  ])('keeps all four pitches when undoing a change to $outgoing until Undo Pitch', async ({
    slot, batter, outgoing,
  }) => {
    const { tap, sub, saved } = await startGame()
    await tap('Ball', 'Ball', 'Looking', 'Away')
    expectTurn('#1 Alex Lee', '2-1', 3)
    await sub(slot, 'Pinch Hit')
    await tap('#11 Blake Lee')
    expectTurn(batter, '2-1', 3)
    expect((await saved(1)).events[0]).toMatchObject({
      type: 'substitution', outPlayerId: outgoing, inPlayerId: 'a11', pitchSequence: [],
    })
    await tap('Ball')
    expectTurn(batter, '3-1', 4)
    await tap('↩ Undo', 'Undo')
    const undone = await saved(0)
    expectTurn('#1 Alex Lee', '3-1', 4)
    expect(undone.awayLineup.substitutions).toHaveLength(0)
    await tap('↩ Undo Pitch')
    expectTurn('#1 Alex Lee', '2-1', 3)
    expect(await saved(0)).toEqual(undone)

    // Complete the appearance to check the actual pitches as well as the live count.
    await tap('In Play →', '1B', 'Record Play ✓')
    const record = await saved(1)
    expect(record.events[0].batterId).toBe('a1')
    expect(record.events[0].pitchSequence.map(p => p.result)).toEqual(['ball', 'ball', 'strike_looking', 'in_play'])
    expect(deriveGameState(record)).toMatchObject({ awayHits: 1, bases: { first: 'a1' } })
    expectTurn('#2 Player 2', '0-0', 4)
  })
})

it('records both pickoff results for the reliever and counts pitches after a position swap', async () => {
  const { tap, saved, remount } = await startGame()
  await tap('In Play →', '1B', 'Record Play ✓', 'Home', 'SUB P', '#11 Blake Lee')
  await tap('Pickoff', 'Lee (1B)', 'Safe (Attempt)', 'Pickoff', 'Lee (1B)', 'Out! ✓')
  const record = await saved(4)
  expect(record.events.slice(2)).toMatchObject([
    { type: 'pickoff_attempt', pitcherId: 'h11', successful: false },
    { type: 'pickoff_attempt', pitcherId: 'h11', successful: true },
  ])
  await tap('In Play →', 'HR', 'SUB P', '#2 Player 2 (C)')
  screen.getByText('0 pitches')
  await tap('Ball', 'In Play →', '1B', 'Record Play ✓', 'Pickoff', '3 (1B)', 'Safe (Attempt)')
  expect((await saved(7)).events.at(-1)).toMatchObject({ type: 'pickoff_attempt', pitcherId: 'h2' })
  screen.getByText('2 pitches')
  await remount()
  screen.getByText('2 pitches')
  await tap('Home', 'SUB P', '#11 Blake Lee (C)')
  screen.getByText('1 pitches')
})

it('allows a pinch runner for a pitcher batting tenth when everyone bats', async () => {
  const game = standardGame()
  game.rules.everyoneBats = true
  game.awayLineup.startingOrder[8].position = 10
  game.awayLineup.startingOrder.push({ playerId: 'a12', position: 1 })
  game.events = A.map(id => homeRun(id))
  const { tap, sub, saved } = await startGame(game)
  await tap('In Play →', '1B', 'Record Play ✓', 'Away')
  await sub(9, 'Pinch Run')
  await tap('#11 Blake Lee')
  const record = await saved(11)
  expect(record.events.at(-1)).toMatchObject({ orderSlot: 9, replacedRunnerBase: 'first', outPlayerId: 'a12' })
  expect(deriveGameState(record).bases.first).toBe('a11')
})
