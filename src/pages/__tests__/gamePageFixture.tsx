import 'fake-indexeddb/auto'
import { afterEach, expect, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { db } from '../../db'
import { makeGame } from '../../engine/__tests__/scenario-helpers'
import type { Game } from '../../models/game'
import type { Player } from '../../models/player'
import { GamePage } from '../GamePage'

afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  await Promise.all([db.games.clear(), db.players.clear(), db.teams.clear()])
})

export function standardGame() {
  const game = makeGame()
  for (const { startingOrder } of [game.awayLineup, game.homeLineup]) {
    startingOrder[0].position = 9
    startingOrder[8].position = 1
  }
  return game
}

async function seedGame(game: Game) {
  for (const side of ['away', 'home'] as const) {
    const teamId = game[`${side}TeamId`]
    const roster: Player[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12].map(number => ({
      id: side[0] + number, teamId, number, positions: [],
      firstName: number === 1 ? 'Alex' : number === 11 ? 'Blake' : number === 12 ? 'Casey' : 'Player',
      lastName: number === 1 || number === 11 ? 'Lee' : String(number),
    }))
    await db.players.bulkPut(roster)
    await db.teams.put({
      id: teamId, name: game[`${side}TeamName`], playerIds: roster.map(p => p.id),
      createdAt: game.createdAt, updatedAt: game.updatedAt,
    })
  }
  await db.games.put(game)
}

export async function startGame(game = standardGame()) {
  await seedGame(game)
  const user = userEvent.setup()
  async function remount() {
    cleanup()
    render(
      <MemoryRouter initialEntries={[`/game/${game.id}`]}>
        <Routes><Route path="/game/:gameId" element={<GamePage />} /></Routes>
      </MemoryRouter>,
    )
    await screen.findByText(/^#/, { selector: '.batter-name' })
  }
  await remount()

  async function saved(eventCount: number) {
    return waitFor(async () => {
      const record = await db.games.get(game.id)
      expect(record?.events).toHaveLength(eventCount)
      return record!
    })
  }
  async function tap(...labels: string[]) {
    for (const label of labels) await user.click(screen.getByText(label, { selector: 'button, button span' }))
  }
  async function sub(slot: number, action: string) {
    await user.click(document.querySelectorAll('.lineup-slot-group .lineup-sub-btn')[slot])
    await tap(action)
  }
  return { user, saved, remount, tap, sub }
}
