// @vitest-environment jsdom
import { standardGame, startGame } from './gamePageFixture'
import { expect, it, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import { db } from '../../db'
import { deriveGameState } from '../../engine/gameEngine'
import { A, single, strikeout, threeOuts } from '../../engine/__tests__/scenario-helpers'

const undo = () => screen.getByText('↩ Undo') as HTMLButtonElement
const subButton = (slot: number) => document.querySelectorAll<HTMLButtonElement>('.lineup-slot-group .lineup-sub-btn')[slot]
const pick = (name: string) => screen.getByText(name, { selector: '.lineup-sub-option' }) as HTMLButtonElement

it('blocks an open picker until both Back steps, then credits the new hitter at 2-1', async () => {
  const { tap, sub, saved } = await startGame()
  await tap('Ball', 'Ball', 'Looking', 'Away')
  await sub(0, 'Pinch Hit')
  await tap('In Play →')
  screen.getByText('Record the play or go back to pitch entry before replacing a batter or runner or using Undo.')
  for (const step of ['1B', '← Back', '← Back']) {
    expect(pick('#11 Blake Lee').disabled).toBe(true)
    await tap('#11 Blake Lee')
    expect(document.querySelector('.batter-name')?.textContent).toBe('#1 Alex Lee')
    expect((await saved(0)).awayLineup.substitutions).toHaveLength(0)
    await tap(step)
  }
  screen.getByText('2-1')
  screen.getByText('3 pitches')
  await tap('#11 Blake Lee', 'In Play →', '1B', 'Record Play ✓')
  const record = await saved(2)
  expect(record.events[1].batterId).toBe('a11')
  expect(record.events[1].pitchSequence.map(p => p.result)).toEqual(['ball', 'ball', 'strike_looking', 'in_play'])
  expect(deriveGameState(record).bases.first).toBe('a11')
})

it.each(['1B', 'HR'])('does not queue a defensive replacement and releases after %s', async result => {
  const { tap, sub, saved } = await startGame()
  await tap('Away')
  await sub(0, 'Defensive Sub')
  await tap('In Play →')
  expect(pick('#11 Blake Lee').disabled).toBe(true)
  await tap('#11 Blake Lee', result)
  if (result === '1B') await tap('#11 Blake Lee', 'Record Play ✓')
  const record = await saved(1)
  expect(record.events[0]).toMatchObject({ type: 'hit', batterId: 'a1' })
  expect(deriveGameState(record).bases.first).toBe(result === '1B' ? 'a1' : null)
  expect(record.awayLineup.substitutions).toHaveLength(0)
  expect(undo().disabled).toBe(false)
  await sub(1, 'Pinch Hit')
  await tap('#11 Blake Lee')
  expect((await saved(2)).events[1]).toMatchObject({ outPlayerId: 'a2', inPlayerId: 'a11' })
})

it('checks the actual pitcher slot for SUB P, including an open picker', async () => {
  const game = standardGame()
  game.awayLineup.startingOrder[0].position = 1
  game.awayLineup.startingOrder[8].position = 9
  const { tap, saved } = await startGame(game)
  await tap('Away', 'SUB P', 'In Play →')
  expect(pick('#11 Blake Lee').disabled).toBe(true)
  await tap('#11 Blake Lee', '1B', '✕')
  expect((screen.getByText('SUB P') as HTMLButtonElement).disabled).toBe(true)
  await tap('SUB P', 'Record Play ✓')
  expect((await saved(1)).events[0].batterId).toBe('a1')
  expect((screen.getByText('SUB P') as HTMLButtonElement).disabled).toBe(false)
})

it.each(['Scored', 'OUT'])('protects a runner tentatively marked %s and preserves unrelated position edits', async dest => {
  const { tap, sub, saved, user } = await startGame()
  await tap('In Play →', '1B', 'Record Play ✓', 'Away')
  await sub(1, 'Pinch Hit')
  await tap('#11 Blake Lee', 'Ball')
  await sub(0, 'Pinch Run')
  const before = await saved(2)
  const writes = vi.spyOn(db.games, 'put')
  await tap('In Play →')
  expect(undo().disabled).toBe(true)
  expect(pick('#12 Casey 12').disabled).toBe(true)
  await tap('#12 Casey 12', '2B')
  const runner = within(screen.getByText('1B', { selector: '.runner-from' }).closest<HTMLElement>('.runner-row')!)
  await user.click(runner.getByText(dest))
  await tap('#12 Casey 12', '↩ Undo')
  expect(undo().disabled).toBe(true)
  expect(runner.getByText(dest).className).toContain('selected')
  expect(writes).not.toHaveBeenCalled()
  expect(await saved(2)).toEqual(before)
  expect(subButton(1).disabled).toBe(true)
  await user.selectOptions(screen.getAllByRole('combobox')[3], '8')
  expect((await saved(2)).awayLineup.substitutions.at(-1)).toMatchObject({
    orderSlot: 3, outPlayerId: 'a4', inPlayerId: 'a4', position: 8,
  })
  if (dest === 'Scored') {
    await tap('Record Play ✓')
    const record = await saved(3)
    expect(deriveGameState(record)).toMatchObject({ awayScore: 1, bases: { second: 'a11' } })
    expect(record.events[2].runnerMovements).toContainEqual({ from: 'first', to: 'home', runnerId: 'a1' })
    expect(undo().disabled).toBe(false)
    expect(screen.queryByText('#12 Casey 12', { selector: '.lineup-sub-option' })).toBeNull()
    await user.click(subButton(0))
    expect(pick('Pinch Run').disabled).toBe(true)
    await tap('Pinch Run')
    expect(await saved(3)).toEqual(record)
    await tap('Logs')
    expect(document.querySelector('.game-log')?.textContent).toContain('#1 Alex Lee scored')
    await tap('Box')
    const box = within(screen.getByText('Batters - Away').closest('table')!)
    expect(box.getByText('Lee, A').closest('tr')!.cells[2].textContent).toBe('1')
  } else {
    await tap('← Back')
    expect(undo().disabled).toBe(true)
    expect(pick('#12 Casey 12').disabled).toBe(true)
    await tap('← Back')
    expect(undo().disabled).toBe(false)
    screen.getByText('1-0')
    screen.getByText('2 pitches')
    expect(deriveGameState(await saved(2)).bases.first).toBe('a1')
    await tap('#12 Casey 12')
    expect(deriveGameState(await saved(3)).bases.first).toBe('a12')
  }
})

it.each([
  { prior: 'runner', events: [single('a1')] },
  { prior: 'out', events: [strikeout('a1')] },
  { prior: 'half change', events: threeOuts(1, 'top', A) },
  { prior: 'unrelated substitution', events: [] },
])('blocks even a stale Undo confirmation after a $prior', async ({ events }) => {
  const game = standardGame()
  game.events = events
  const { tap, sub, saved } = await startGame(game)
  if (!events.length) {
    await tap('Away')
    await sub(4, 'Defensive Sub')
    await tap('#11 Blake Lee')
  }
  const count = events.length || 1
  const before = await saved(count)
  await tap('↩ Undo')
  const confirm = screen.getByText('Undo')
  await tap('In Play →')
  fireEvent.click(confirm)
  for (const step of ['1B', '← Back', '← Back']) {
    expect(undo().disabled).toBe(true)
    await tap('↩ Undo')
    expect(screen.queryByText('Undo Last Play')).toBeNull()
    expect(await saved(count)).toEqual(before)
    await tap(step)
  }
  expect(undo().disabled).toBe(false)
  expect(screen.queryByText('Undo Last Play')).toBeNull()
})

it('returns to pitch entry after suspending and resuming an unfinished play', async () => {
  const { tap, saved } = await startGame()
  await tap('Away', 'In Play →', '1B', 'Cancel', 'Suspend')
  await screen.findByText('Suspended')
  await tap('Resume Game')
  await screen.findByText('0-0')
  expect(subButton(0).disabled).toBe(false)
  expect((await saved(0)).awayLineup.substitutions).toHaveLength(0)
})

it('protects only the batting side and keeps the original bases through runner decisions', async () => {
  const game = standardGame()
  game.events = [...threeOuts(1, 'top', A), single('h1', [], { halfInning: 'bottom' })]
  game.homeLineup.startingOrder[0].position = 1
  game.homeLineup.startingOrder[8].position = 9
  const { tap, sub, saved } = await startGame(game)
  await tap('Home', 'In Play →')
  expect(subButton(0).disabled).toBe(true)
  expect(subButton(1).disabled).toBe(true)
  expect((screen.getByText('SUB P') as HTMLButtonElement).disabled).toBe(true)
  expect(screen.queryByText('SB')).toBeNull()
  await tap('Away')
  await sub(1, 'Defensive Sub')
  await tap('#11 Blake Lee', 'Home', '1B')
  expect(subButton(0).disabled).toBe(true)
  expect(subButton(1).disabled).toBe(true)
  await tap('Record Play ✓')
  const record = await saved(6)
  expect(record.awayLineup.substitutions[0].inPlayerId).toBe('a11')
  expect(record.homeLineup.substitutions).toHaveLength(0)
  expect(record.events.at(-1)?.batterId).toBe('h2')
  expect(deriveGameState(record).bases).toEqual({ first: 'h2', second: 'h1', third: null })
  screen.getByText('SB')
})

it.each(['WP', 'PB'])('discards an open %s when a runner changes or a substitution is undone', async action => {
  const { tap, sub, saved } = await startGame()
  await tap('In Play →', '3B', 'Record Play ✓', action, 'Away')
  await sub(0, 'Pinch Run')
  await tap('#11 Blake Lee')
  expect(screen.queryByText('Confirm ✓')).toBeNull()
  await tap(action, 'Confirm ✓')
  const scored = await saved(3)
  expect(scored.events[2].runnerMovements).toEqual([{ runnerId: 'a11', from: 'third', to: 'home' }])
  await tap('↩ Undo', 'Undo', action, '↩ Undo', 'Undo')
  expect(screen.queryByText('Confirm ✓')).toBeNull()
  expect(deriveGameState(await saved(1)).bases.third).toBe('a1')
  await tap(action, 'Confirm ✓')
  const restored = await saved(2)
  expect(restored.events[1].runnerMovements).toEqual([{ runnerId: 'a1', from: 'third', to: 'home' }])
  expect(deriveGameState(restored).awayScore).toBe(1)
  await tap('Box')
  const box = within(screen.getByText('Batters - Away').closest('table')!)
  for (const row of ['Lee, A', 'Totals']) expect(box.getByText(row).closest('tr')!.cells[2].textContent).toBe('1')
})
