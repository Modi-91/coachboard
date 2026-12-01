# CoachBoard

**Local-first PWA for basketball coaches**: live game tracking from a phone, shot charts, a playbook editor and a tool-using AI assistant that runs with your own API key.

> Work in progress. Step 1 of 7 (foundation) is done. Screenshots, the full documentation and the roadmap arrive with the first release.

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

## License

[MIT](LICENSE)
