# ⚾ Dugout

An offline-first baseball and softball scorekeeper PWA. Score games pitch-by-pitch, manage lineups, track stats, and never lose a game record. All data stays on your device — no accounts, no servers, no subscriptions.

**[Try it live →](https://aq1027.github.io/dugout/)**

## Features

- Pitch-by-pitch scoring (ball, strike, foul, in play, HBP)
- Live scoreboard, count indicator, and diamond display
- MLB-style box score (AB/R/H/RBI/BB/K/AVG/OPS)
- Game event log with substitution tracking
- In-game lineup management (PH, PR, defensive subs, pitching changes)
- Line score by inning
- Team and roster management
- Dark, light, and system theme modes
- Installable as a PWA on any device
- Fully offline — all data stored in the browser via IndexedDB

## Tech Stack

- React 19 + TypeScript
- Vite 7
- PWA via vite-plugin-pwa (Workbox)
- IndexedDB via Dexie.js — no backend required
- Event-sourced game engine — full play-by-play history with undo

## Getting Started

### Prerequisites

- Node.js 24 (matches CI)
- npm

### Development

```sh
git clone https://github.com/aq1027/dugout.git
cd dugout
npm ci
npm run dev
```

The dev server starts at `http://localhost:5173/dugout/`.

To test on your phone or another device on the same network:

```sh
npm run dev -- --host
```

### Build

```sh
npm run build
npm run preview
```

## Project Structure

```
src/
├── components/       # React components
│   ├── GameSetup/    # Team selection, lineup builder
│   └── Scoring/      # AtBatPanel, Scoreboard, BoxScore, GameLog, LineupPanel
├── engine/           # Game engine (deriveGameState) and stats engine
├── hooks/            # Theme provider
├── models/           # TypeScript interfaces (Game, PlayEvent, Lineup, etc.)
├── pages/            # Route pages (Home, Teams, Games, GamePage, Stats)
├── db/               # Dexie schema and JSON export/import
└── utils/            # ID generation helpers
```

## Planning with Spec Kit

See the [roadmap](docs/ROADMAP.md) and [project constitution](.specify/memory/constitution.md). The repository includes Spec Kit 1.5.1 templates and Codex skills. Work on one spec at a time. Start the next item with `$speckit-specify`, clarify open questions, then use `$speckit-plan`, `$speckit-tasks`, `$speckit-analyze` and `$speckit-implement` on that feature branch. Routine maintenance can use a separate commit.

## Contributing

1. Clone the repo (`git clone https://github.com/aq1027/dugout.git`)
2. Create a feature branch (`git checkout -b feature/my-feature`)
3. **Run lint, tests, type checking and the production build before pushing.**
   ```sh
   npm run check
   ```
4. Commit your changes
5. Push your branch and open a PR

Use `npm run typecheck` for a quick check of both TypeScript projects.

## Releases

During 0.x development, bump the minor version for new features or incompatible changes and the patch version for compatible fixes. For example, from v0.1.4 a fix ships as v0.1.5 and the next feature release ships as v0.2.0. Document any data migration before releasing incompatible changes. After 1.0, incompatible changes require a major release.

Keep completed work under Unreleased in [the changelog](docs/CHANGELOG.md). At release time, group the changes under the new version, update the package and lockfile together with `npm version minor --no-git-tag-version` or its patch equivalent, and run `npm run check`. Tag the released commit once. Leave published tags intact.

## License

[MIT](LICENSE)
