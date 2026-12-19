import { useEffect, useState, useCallback, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { db } from '../db'
import type { Game } from '../models/game'
import type { Player } from '../models/player'
import { displayPlayerName } from '../models/player'
import type { Id, Count } from '../models/common'
import type { PlayEvent, Pitch, SubstitutionEvent } from '../models/play'
import { deriveGameState, undoLastEventWithLineup, pitchesToRestoreAfterUndo } from '../engine/gameEngine'
import { resolveLineupSlots, selectActiveBatter } from '../engine/lineup'
import { Scoreboard } from '../components/Scoring/Scoreboard'
import { GameStateDisplay } from '../components/Scoring/GameStateDisplay'
import { LineScore } from '../components/Scoring/LineScore'
import { AtBatPanel, type ScoringPhase } from '../components/Scoring/AtBatPanel'
import { BetweenABPanel } from '../components/Scoring/BetweenABPanel'
import { UndoButton, ConfirmDialog } from '../components/Scoring/UndoButton'
import { LineupPanel } from '../components/Scoring/LineupPanel'
import { GameLog } from '../components/Scoring/GameLog'
import { BoxScore } from '../components/Scoring/BoxScore'
import '../components/Scoring/Scoring.css'

export function GamePage() {
  const { gameId } = useParams<{ gameId: string }>()
  const navigate = useNavigate()
  const [game, setGame] = useState<Game | null>(null)
  // Mirrors `game` so async handlers never read a stale render closure
  const gameRef = useRef<Game | null>(null)
  const [players, setPlayers] = useState<Map<Id, Player>>(new Map())
  const [showLineScore, setShowLineScore] = useState(false)
  const [showLog, setShowLog] = useState(false)
  const [phase, setPhase] = useState<ScoringPhase>('pitch')
  const pending = phase !== 'pitch'
  const [liveCount, setLiveCount] = useState<Count>({ balls: 0, strikes: 0 })
  const [showLineup, setShowLineup] = useState<'away' | 'home' | null>(null)
  const [confirmAction, setConfirmAction] = useState<'end' | 'cancel' | 'delete' | null>(null)
  const [livePitchCount, setLivePitchCount] = useState(0)
  // Pitches handed back to the at-bat panel when an undo returns a batter to the plate
  const [restoredPitches, setRestoredPitches] = useState<Pitch[] | null>(null)

  // Keep the ref in sync after every commit, so handlers read current state
  useEffect(() => {
    gameRef.current = game
  }, [game])

  // Load game and players
  useEffect(() => {
    if (!gameId) return
    db.games.get(gameId).then(g => {
      if (!g) return
      setGame(g)
      // Load all players for both teams
      const teamIds = [g.awayTeamId, g.homeTeamId]
      db.players.where('teamId').anyOf(teamIds).toArray().then(ps => {
        const map = new Map<Id, Player>()
        for (const p of ps) map.set(p.id, p)
        setPlayers(map)
      })
    })
  }, [gameId])

  /** Single commit point — ref first so rapid successive calls stay consistent */
  const commitGame = useCallback(async (next: Game) => {
    gameRef.current = next
    setGame(next)
    await db.games.put(next)
  }, [])

  // Persist event and update game.
  // Reads the latest game from a ref rather than the render closure — a caller
  // that updates the game and records an event in the same tick must not have
  // its change clobbered by a stale `game`.
  const handleEvent = useCallback(async (event: PlayEvent) => {
    const current = gameRef.current
    if (!current) return
    // Replay ignores anything after the final out, so recording it would only
    // store a play that never shows up. The panels are hidden once the game is
    // over; this covers a tap that lands in the same tick.
    if (deriveGameState(current).isGameOver) return
    setRestoredPitches(null)
    await commitGame({
      ...current,
      events: [...current.events, event],
      status: 'in_progress',
      updatedAt: new Date().toISOString(),
    })
  }, [commitGame])

  // Undo last event — also reverts the lineup if the event was a substitution.
  // Stays available after the engine calls the game (walk-off, mercy rule) so a
  // mis-recorded final play can be taken back; only marking it Final locks it.
  const handleUndo = useCallback(async () => {
    const current = gameRef.current
    if (!current || pending) return
    const reverted = undoLastEventWithLineup(current)
    // Undoing a completed at-bat puts its batter back up with the count they
    // had before the final pitch. For any other event this is null: the panel
    // only reads it on mount, so an at-bat in progress keeps its own pitches.
    setRestoredPitches(pitchesToRestoreAfterUndo(current))
    await commitGame({
      ...reverted,
      status: reverted.events.length === 0 ? 'setup' : 'in_progress',
      updatedAt: new Date().toISOString(),
    })
  }, [commitGame, pending])

  // End game (mark as final)
  const handleEndGame = useCallback(async () => {
    const current = gameRef.current
    if (!current) return
    setPhase('pitch')
    await commitGame({ ...current, status: 'final', updatedAt: new Date().toISOString() })
    setConfirmAction(null)
  }, [commitGame])

  // Cancel/suspend game
  const handleCancelGame = useCallback(async () => {
    const current = gameRef.current
    if (!current) return
    setPhase('pitch')
    await commitGame({ ...current, status: 'suspended', updatedAt: new Date().toISOString() })
    setConfirmAction(null)
  }, [commitGame])

  // Delete game entirely
  const handleDeleteGame = useCallback(async () => {
    if (!game) return
    await db.games.delete(game.id)
    setConfirmAction(null)
    navigate('/games')
  }, [game, navigate])

  // Position change (defensive swap) — no event recorded
  const handlePositionChange = useCallback(async (updatedGame: Game) => {
    await commitGame(updatedGame)
  }, [commitGame])

  // Resume a suspended game
  const handleResumeGame = useCallback(async () => {
    const current = gameRef.current
    if (!current) return
    await commitGame({
      ...current,
      status: current.events.length > 0 ? 'in_progress' : 'setup',
      updatedAt: new Date().toISOString(),
    })
  }, [commitGame])

  if (!game) {
    return (
      <div className="home">
        <p>Loading game…</p>
        <Link to="/games">← Back to games</Link>
      </div>
    )
  }

  const state = deriveGameState(game)
  const slots = {
    away: resolveLineupSlots(game.awayLineup),
    home: resolveLineupSlots(game.homeLineup),
  }
  const batter = selectActiveBatter(slots, state)

  // Only saved bases matter here. Tentative destinations live in AtBatPanel.
  const canReplace = (index: number) => {
    if (!showLineup || !slots[showLineup][index]) return false
    const battingSide = batter.isAway ? 'away' : 'home'
    if (!pending || showLineup !== battingSide) return true
    const target = slots[showLineup][index]
    return index !== batter.orderIndex && !Object.values(state.bases).includes(target.playerId)
  }

  // Apply a game mutation (e.g. a lineup change) and record its event as ONE
  // write. Splitting these caused the substitution bug: the event write was
  // built from a pre-substitution `game` and reverted the roster change.
  const handleGameUpdateWithEvent = async (updatedGame: Game, event: SubstitutionEvent) => {
    if (!showLineup || gameRef.current !== game || !canReplace(event.orderSlot)) return
    if (slots[showLineup][event.orderSlot].playerId !== event.outPlayerId) return
    setRestoredPitches(null)
    await commitGame({
      ...updatedGame,
      events: [...updatedGame.events, event],
      status: 'in_progress',
      updatedAt: new Date().toISOString(),
    })
  }

  // Determine batting/pitching teams & current pitcher
  const battingTeamName = state.halfInning === 'top' ? game.awayTeamName : game.homeTeamName
  const pitchingTeamName = state.halfInning === 'top' ? game.homeTeamName : game.awayTeamName
  const pitchingSlots = batter.isAway ? slots.home : slots.away
  const currentPitcher = pitchingSlots.find(slot => slot.position === 1)?.playerId

  // Count committed pitches for current pitcher
  // Walk events in order, tracking pitcher changes via SubstitutionEvents
  let committedPitchCount = 0
  if (currentPitcher) {
    // Track the active pitcher for each fielding side as we walk events
    const activePitcher: { top: Id | null; bottom: Id | null } = {
      top: game.homeLineup.startingOrder.find(s => s.position === 1)?.playerId ?? null,
      bottom: game.awayLineup.startingOrder.find(s => s.position === 1)?.playerId ?? null,
    }
    for (const e of game.events) {
      if (e.type === 'substitution' && e.position === 1 && e.subType === 'pitching_change') {
        // Update the active pitcher for the fielding side
        const fieldingSide = e.halfInning === 'top' ? 'top' : 'bottom'
        activePitcher[fieldingSide] = e.inPlayerId
      }
      if (e.pitchSequence && e.pitchSequence.length > 0) {
        const fieldingSide = e.halfInning
        if (activePitcher[fieldingSide] === currentPitcher) {
          committedPitchCount += e.pitchSequence.length
        }
      }
    }
  }

  const pitcherDisplay = currentPitcher ? (() => {
    const p = players.get(currentPitcher)
    if (!p) return pitchingTeamName
    return displayPlayerName(p)
  })() : pitchingTeamName

  return (
    <div className="scoring-layout">
      {/* Top bar */}
      <div className="scoring-top-bar">
        <Link to="/games" style={{ fontSize: 14 }}>← Games</Link>
        <div className="bar-actions">
          {game.status !== 'final' && game.status !== 'suspended' && (
            <>
              {/* Discard any open confirmation when entering a play. */}
              <UndoButton key={pending ? 'pending' : 'ready'} canUndo={!pending && game.events.length > 0} onUndo={handleUndo} />
              <button onClick={() => setConfirmAction('end')}>End</button>
              {!state.isGameOver && <button onClick={() => setConfirmAction('cancel')}>Cancel</button>}
            </>
          )}
          <button onClick={() => { setShowLog(!showLog); if (!showLog) setShowLineScore(false); }}>
            {showLog ? 'Hide' : 'Logs'}
          </button>
          <button onClick={() => { setShowLineScore(!showLineScore); if (!showLineScore) setShowLog(false); }}>
            {showLineScore ? 'Hide' : 'Box'}
          </button>
        </div>
      </div>

      {/* Scoreboard */}
      <Scoreboard game={game} state={state} />

      {/* Collapsible line score + box score */}
      {showLineScore && (
        <>
          <LineScore
            state={state}
            awayTeamName={game.awayTeamName}
            homeTeamName={game.homeTeamName}
            innings={game.rules.innings}
          />
          <BoxScore game={game} state={state} players={players} />
        </>
      )}

      {/* Collapsible game log */}
      {showLog && <GameLog events={game.events} players={players} />}

      {/* Game context: batting / pitching + pitch count */}
      {!state.isGameOver && game.status !== 'final' && game.status !== 'suspended' && (
        <div className="game-context">
          <div className="context-item">
            <span className="context-label">Batting</span>
            <span className="context-value">{battingTeamName}</span>
          </div>
          <div className="context-item" style={{ textAlign: 'right' }}>
            <span className="context-label">Pitching</span>
            <span className="context-value">{pitcherDisplay}</span>
            <span className="context-value pitches" style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
              {committedPitchCount + livePitchCount} pitches
            </span>
          </div>
        </div>
      )}

      {/* Diamond + outs + count */}
      <GameStateDisplay state={state} liveCount={liveCount} />

      {/* Game over / final / suspended banners */}
      {(state.isGameOver || game.status === 'final') ? (
        <div className="game-over-banner">
          <h3>Final</h3>
          <div className="final-score">
            {game.awayTeamName} {state.awayScore} — {game.homeTeamName} {state.homeScore}
          </div>
          {game.status !== 'final' && (
            <p style={{ fontSize: 13, color: 'var(--color-text-muted)', margin: '8px 0 0' }}>
              Game over — no more plays can be recorded. Undo the last play if it was entered by mistake, or End to lock the score.
            </p>
          )}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12 }}>
            <button onClick={() => setConfirmAction('delete')} style={{ fontSize: 13, color: 'var(--color-error)' }}>
              Delete Game
            </button>
          </div>
        </div>
      ) : game.status === 'suspended' ? (
        <div className="game-over-banner" style={{ borderColor: 'var(--color-warning)' }}>
          <h3 style={{ color: 'var(--color-warning)' }}>Suspended</h3>
          <div className="final-score">
            {game.awayTeamName} {state.awayScore} — {game.homeTeamName} {state.homeScore}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12 }}>
            <button className="primary" onClick={handleResumeGame}>Resume Game</button>
            <button onClick={() => setConfirmAction('delete')} style={{ fontSize: 13, color: 'var(--color-error)' }}>
              Delete
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Team lineup buttons */}
          <div className="lineup-toggle-bar">
            <button
              className={showLineup === 'away' ? 'active' : ''}
              onClick={() => setShowLineup(showLineup === 'away' ? null : 'away')}
            >
              {game.awayTeamName}
            </button>
            <button
              className={showLineup === 'home' ? 'active' : ''}
              onClick={() => setShowLineup(showLineup === 'home' ? null : 'home')}
            >
              {game.homeTeamName}
            </button>
          </div>

          {pending && (
            <div className="helper-hint" role="status">
              Record the play or go back to pitch entry before replacing a batter or runner or using Undo.
            </div>
          )}

          {showLineup && (
            <LineupPanel
              key={showLineup}
              slots={slots[showLineup]}
              batter={batter}
              canReplace={canReplace}
              game={game}
              state={state}
              players={players}
              teamPlayers={[...players.values()].filter(p =>
                p.teamId === (showLineup === 'away' ? game.awayTeamId : game.homeTeamId)
              )}
              isAway={showLineup === 'away'}
              onGameUpdate={handlePositionChange}
              onGameUpdateWithEvent={handleGameUpdateWithEvent}
            />
          )}

          {/* A steal or pickoff would change the bases beneath a pending play. */}
          {!pending && (
            <BetweenABPanel game={game} state={state} players={players} onEvent={handleEvent} />
          )}

          {/* At-bat panel (pitches → outcome → runners) */}
          <AtBatPanel
            key={`${state.inning}-${state.halfInning}-${state.awayBatterIndex}-${state.homeBatterIndex}`}
            batter={batter}
            phase={phase}
            setPhase={setPhase}
            state={state}
            players={players}
            onEvent={handleEvent}
            restoredPitches={restoredPitches}
            onCountChange={setLiveCount}
            onPitchCountChange={setLivePitchCount}
          />
        </>
      )}

      {/* Confirm dialogs */}
      {confirmAction === 'end' && (
        <ConfirmDialog
          title="End Game"
          message="Mark this game as final? You can still view it but scoring will be locked."
          confirmLabel="End Game"
          onConfirm={handleEndGame}
          onCancel={() => setConfirmAction(null)}
        />
      )}
      {confirmAction === 'cancel' && (
        <ConfirmDialog
          title="Suspend Game"
          message="Suspend this game? You can resume it later."
          confirmLabel="Suspend"
          onConfirm={handleCancelGame}
          onCancel={() => setConfirmAction(null)}
        />
      )}
      {confirmAction === 'delete' && (
        <ConfirmDialog
          title="Delete Game"
          message={`Delete ${game.awayTeamName} @ ${game.homeTeamName}? This cannot be undone.`}
          confirmLabel="Delete"
          onConfirm={handleDeleteGame}
          onCancel={() => setConfirmAction(null)}
        />
      )}
    </div>
  )
}
