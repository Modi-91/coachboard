# CoachBoard

**Local-first PWA for basketball coaches**: live game tracking from a phone, shot charts, a playbook editor and a tool-using AI assistant that runs with your own API key.

> Work in progress. Steps 1 (foundation) and 2 (live game entry) of 7 are done. Screenshots, the full documentation and the roadmap arrive with the first release.

- **Live app**: https://modi-91.github.io/coachboard/
- **No server, no account**: everything is stored on your device (IndexedDB). The app works offline once installed.
- **Bilingual**: English and French.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest)
npm run lint       # ESLint
npm run build      # production build in dist/
```

Requires Node.js 22 or newer.

## Project structure

```text
src/
├─ core/       # pure TypeScript domain logic (no UI, no storage): schemas, rules, stats
├─ db/         # Dexie (IndexedDB) database and repositories
├─ ui/         # design system: tokens, components
├─ features/   # screens: onboarding, teams, settings
├─ i18n/       # react-i18next setup and formatting helpers
├─ locales/    # en.json, fr.json (same keys, enforced by a test)
└─ pwa/        # install banner, update prompt
```

`src/core` is kept framework-free on purpose (enforced by ESLint): the same functions power the UI, the statistics and the AI assistant's tools, and are tested without a browser.

## How this project was built

CoachBoard is built with an AI coding agent ([Claude Code](https://claude.com/claude-code)), and I am transparent about it: commits written with the agent carry a `Co-authored-by: Claude` trailer. Steering an agent well is part of what this project demonstrates.

**What I decided**

- The need: I coach a university team and wanted live stats without paper sheets or a paid app.
- The specification, written before any code: [docs/spec.md](docs/spec.md) (features, FIBA rules, constraints such as "no server" and "bring your own AI key", the step plan and the testing priorities).
- The architecture and data model, proposed by the agent and approved or changed by me before each step (event log, local-first storage, pure domain core).
- The basketball rules and their edge cases (corner threes at 6.60 m, overtime team fouls, coach and bench technicals, the "−1" correction).

**What the agent did**

- Wrote most of the code and tests, one feature per commit, following the approved plan.

**How I reviewed it**

- Each step is a pull request that I read, run on my laptop and my phone, and merge myself.
- I make the commits from my machine after reading each change, and fix or adjust things myself.
- Domain rules are covered by unit tests (`src/core`), and CI runs format, lint, type checks, tests and a build on every push.

## License

[MIT](LICENSE)
