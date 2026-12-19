// @vitest-environment jsdom
import { standardGame, startGame } from './gamePageFixture'
import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { db } from '../../db'
import { deriveGameState } from '../../engine/gameEngine'
import { computeBattingStats } from '../../engine/statsEngine'
import { threeOuts, A } from '../../engine/__tests__/scenario-helpers'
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
