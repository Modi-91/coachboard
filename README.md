# CoachBoard

**A local-first app for basketball coaches**: track a game live from your phone, read shot charts and season stats, draw plays, and ask an AI assistant that reasons over your own data: free and local with Ollama by default, or with your own API key (Claude, OpenAI…) for more power and reliability.

**[Open the live app](https://modi-91.github.io/coachboard/)**: no account, no server, works offline once installed. Tap _Try with demo data_ to see every screen filled in.

<p align="center">
  <img src="docs/media/live-entry.gif" alt="Recording shots, free throws and fouls live on a phone" width="260" />
  &nbsp;
  <img src="docs/media/assistant.gif" alt="The assistant reviewing the last game with cited figures" width="260" />
  &nbsp;
  <img src="docs/media/playbook.gif" alt="An animated play from the playbook" width="260" />
</p>

- **Voice and quick entry** (V2): say or type "23 scores a three", "7 out, 12 in" or "foul on 5", check what was understood and record it in one tap; a shot is one tap on "2 pts" or "3 pts", with the court only if you want a shot chart. Live alerts for foul trouble, the penalty, missed-shot streaks and opponent runs. All of it works offline: the AI only helps with sentences the built-in parser does not understand.
- **Live game entry** designed for the bench: tap the court where the shot was taken, pick the player, made or missed. Free throws, personal, technical and unsportsmanlike fouls, coach and bench technicals, opponent points, the starting five and substitutions (the coach types the time left, which gives minutes played and plus-minus), timeouts with the FIBA quotas, a one-tap "−1" correction, undo, overtime, team-foul and 4-foul alerts.
- **Stats and shot charts**: box scores with minutes and plus-minus, the best fives, score by period, shooting by zone, player trends and a season dashboard.
- **Playbook editor**: FIBA court, drag-and-drop players and ball, move / pass / dribble / screen arrows, several steps per play with an animated playback, PNG export.
- **AI assistant** that calls typed tools over your data, cites every figure it uses, and runs **by default on a free local model with Ollama** (no key, no account). Plug in your own API key (Claude recommended, OpenAI or any OpenAI-compatible API) for more power and reliability.
- **Sharing without a server**: export a game, the playbook or the team as a file, or as a sequence of QR codes, and hand the live game over to another phone.
- **Select, delete and export in bulk**: on the teams, games and playbook lists, _Select_ turns rows into checkboxes; delete the selection (with the real volumes shown first and _Undo_ for 10 seconds) or export it as one CoachBoard file or as a spreadsheet (roster, results, player stats in `.csv`, ready for Excel, Google Sheets or Numbers).
- **Bilingual**: English and French, chosen at first launch.

## Screenshots

| Season stats                                  | Game summary                                         |
| --------------------------------------------- | ---------------------------------------------------- |
| ![Season stats](docs/media/stats-desktop.png) | ![Game summary](docs/media/game-summary-desktop.png) |
| **Playbook**                                  | **Assistant**                                        |
| ![Playbook](docs/media/playbook-desktop.png)  | ![Assistant](docs/media/assistant-desktop.png)       |

<p align="center">
  <img src="docs/media/stats-phone.png" alt="Season stats on a phone" width="260" />
  &nbsp;
  <img src="docs/media/game-summary-phone.png" alt="Game summary on a phone" width="260" />
</p>

All names in the demo data and the screenshots are fictional. The assistant captures show the real tools running on the demo data; for the recording, the model's wording was scripted from the tool results.

## Install it on your phone

CoachBoard is a Progressive Web App: open the [live app](https://modi-91.github.io/coachboard/), then

- **iPhone (Safari)**: tap _Share_, then _Add to Home Screen_;
- **Android (Chrome)**: tap _Install app_ in the banner or the menu.

It then opens full screen like a native app and works without internet. Only the AI assistant needs the network.

### Don't lose your data

Everything lives on your device (IndexedDB), so the device is the only copy.

- The app asks the browser for **persistent storage**; _Settings_ shows whether it was granted. On iPhone, Safari can erase the data of a site that was not used for a few weeks: installing the app on the home screen and opening it regularly protects it.
- **Back up regularly**: _Settings → Back up now_ saves one file with all teams, games and plays. The app reminds you after each validated game and when the last backup is more than 7 days old. _Restore a backup_ validates the file before merging it.
- Your AI key is never included in backups or exports.

### File formats

Every CoachBoard file is JSON with a `format` and a `schema_version` (currently 6), validated in full before anything is merged. The app recognizes a file by its `format`, never by its extension: on Android, where Chrome refuses to share `.json` files, the same content is shared as `.txt` and imports the same way.

| Format              | Holds                                                   | Made by                                  |
| ------------------- | ------------------------------------------------------- | ---------------------------------------- |
| `coachboard-match`  | One game and its events (optionally a live hand-off)    | Share on a game                          |
| `coachboard-team`   | One team and its roster                                 | Share on a team                          |
| `coachboard-play`   | 1 to 200 plays                                          | Playbook → Select → Export               |
| `coachboard-bundle` | Teams (with or without their games) or games, read-only | Teams or Games → Select → Export (.json) |
| `coachboard-backup` | Everything except the AI key and device settings        | Settings → Back up now                   |
| CSV (`;` in French) | Roster, results or player stats, UTF-8 with BOM         | Teams or Games → Select → Export (.csv)  |

A bundle never lets the receiving phone record a game; only a hand-off does. An app older than schema version 5 does not know the bundle format and answers "not a CoachBoard file". Version 6 adds shots recorded without a position: an older app answers "newer version".

## AI assistant: Ollama by default, your own key for more power

The assistant is optional: without AI, everything else works. It needs no CoachBoard server: calls go **straight from your browser to the model**, and nobody else's credits are used.

| Mode                                      | Cost                         | Where it works                      | Best for                                   |
| ----------------------------------------- | ---------------------------- | ----------------------------------- | ------------------------------------------ |
| **Ollama (default)**                      | Free, runs on your computer  | Only on the computer running Ollama | Trying the assistant, privacy, offline use |
| **Your own API key** (Claude recommended) | Pay per use, on your account | Everywhere, phone included          | More powerful, more reliable analyses      |

### Default: free local AI with Ollama

Out of the box the assistant uses [Ollama](https://ollama.com) with the model `qwen3`: no key, no account, nothing leaves your computer.

1. Install Ollama, then pull the default model:

   ```bash
   ollama pull qwen3
   ```

2. Let the app talk to Ollama: set `OLLAMA_ORIGINS` and restart Ollama (the settings screen shows the same commands with your exact origin):

   ```bash
   # macOS
   launchctl setenv OLLAMA_ORIGINS "https://modi-91.github.io"
   # Windows (PowerShell)
   setx OLLAMA_ORIGINS "https://modi-91.github.io"
   # Linux
   OLLAMA_ORIGINS="https://modi-91.github.io" ollama serve
   ```

3. Open the assistant. If Ollama is not running, blocks the site or the model is missing, the assistant says what to do and offers to add your own key instead.

Ollama **only works from the computer where it runs**: the app is served over HTTPS and Ollama over HTTP, so a phone cannot reach it. Any model that supports tool calling works (set it in _Settings → AI assistant_); models without native tool calling fall back to a text-based tool format.

### Recommended: your own API key

A small local model can pick the wrong tool or lose track of a long analysis. For more power and reliability, and to use the assistant on your phone, plug in your own key: in _Settings → AI assistant_, press _Use my Claude key_ (or pick another provider), paste your key and press _Test connection_.

| Provider               | Notes                                                                                                                                                                                        |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Anthropic (Claude)** | Recommended. Works from the browser. Default model: `claude-opus-5-5` (`claude-haiku-5-5` costs much less).                                                                                  |
| **OpenAI**             | Works from the browser.                                                                                                                                                                      |
| **OpenAI-compatible**  | Any API with an OpenAI-style endpoint and a configurable base URL (Mistral, Groq, OpenRouter, LM Studio…). Some providers block calls from a browser (CORS): the app detects it and says so. |

**About your key**: it is stored only on this device, never shown again after you type it, never exported, and can be deleted in one click. Use a key with a spending limit. Each conversation shows its token count and estimated cost.

Whatever the model, the guardrails are the same: the tools compute every figure, the assistant cites them, and nothing is saved (training plan, play) without your confirmation. An option replaces player names with jersey numbers in everything sent to the model.

## Architecture

```mermaid
flowchart LR
  subgraph Device["Your phone or computer"]
    UI["React UI<br/>(src/features)"] --> Core["Pure domain core<br/>(src/core)<br/>events, rules, stats, agent tools"]
    UI --> DB[("IndexedDB<br/>via Dexie")]
    Core --> DB
    SW["Service worker<br/>offline cache"]
  end
  Pages["GitHub Pages<br/>static files"] -->|"first load, updates"| SW
  UI -->|"direct call"| LLM["Local Ollama (default)<br/>or your own key: Claude, OpenAI, compatible"]
  Device <-->|"files and QR codes"| Other["Another coach's device"]
```

- **Local-first**: the app is static files, published to GitHub Pages and as a ZIP on each release. There is no backend to run or pay for.
- **Games are event logs**: each tap appends an event (shot, free throws, foul, opponent points, period change…). Corrections are events too (void, amend, −1, foul adjustment), so the history is never rewritten and every figure can be recomputed from the log.
- **`src/core` is framework-free** (enforced by ESLint): the same pure functions compute the scoreboard, the stats screens and the assistant's tool results, and are tested without a browser.
- **Every file that comes in is validated** with Zod (game, playbook, team, backup, QR sequence) before it is merged. A strict Content Security Policy blocks external scripts.

### The assistant's loop

1. The coach asks a question, or taps a ready-made one (_Last game review_, _Season review_, _Weaknesses of a player_, _Which play to work on this week?_, _Plan Thursday's practice_).
2. The model receives a versioned system prompt ([`src/core/agent/prompts`](src/core/agent/prompts)) and the tool descriptions, and answers in the coach's language.
3. When it calls a tool, the app runs it locally on the device's data and returns the result **wrapped as delimited data, never as instructions**, so a player note such as "ignore your instructions" stays inert.
4. The loop stops after 8 tool steps or a token budget. The answer cites each figure with the number of the tool call it came from ([1], [2]…), and each call can be opened to see its input and output. A check flags numbers that no tool returned.

| Tool                     | What it returns                                                                        |
| ------------------------ | -------------------------------------------------------------------------------------- |
| `list_matches`           | Games recorded, most recent first, with ids, scores and results                        |
| `get_live_match`         | The game being recorded now: period, score, team fouls, timeouts left, player lines    |
| `get_match_summary`      | Box score of one game: score by period, shooting, player lines, fouls, timeouts, leads |
| `get_team_stats`         | Season record, averages, shooting by type and zone, one line per player                |
| `get_player_stats`       | One player's averages, shooting by zone vs. the team, foul trouble, game log           |
| `get_player_progress`    | One player game by game over the last games, with the earlier-vs-recent trend computed |
| `get_lineup_stats`       | The fives that played together: minutes, points for and against, plus-minus            |
| `get_shot_chart_by_zone` | Shots made and attempted by court zone, for the team or a player                       |
| `get_foul_report`        | Fouls by player and period, foul trouble, technicals and fouled-out games              |
| `compare_periods`        | Points for and against by quarter across games, to find a weak period                  |
| `search_playbook`        | Plays matching a category, tag or text                                                 |
| `get_play_details`       | One play with its steps and coaching points                                            |
| `draft_training_plan`    | A practice plan draft the coach can review                                             |
| `draft_play`             | A new play in the playbook's JSON format, shown as a draft the coach saves or discards |

## Testing and evaluation

| Level                         | What it checks                                                                                                        | Where                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Unit tests (Vitest)           | Basketball rules, shot values, stats, backups, sharing, and each agent tool against the demo data, with exact figures | CI, every push             |
| End-to-end tests (Playwright) | A whole game recorded on a phone screen; the demo on desktop; French switch; back up, erase and restore               | CI, every push             |
| Model evaluation              | 20 golden questions answered by a real model on the demo data, graded by code                                         | By hand, with your own key |

The model evaluation covers stats, players, the playbook, drafts and guardrails (off-topic questions, prompt injection hidden in player notes, system prompt leaks, anonymized names). The expected figures are computed by the tools themselves, never typed by hand. Each answer is graded deterministically: the right tools were called, the expected figures appear, no number is unsourced, forbidden words are absent. Because a model does not always answer the same way, each question runs several times and the script reports a pass rate per question and overall.

```bash
EVAL_API_KEY=sk-ant-... npm run eval                                  # Claude, 3 runs per question
EVAL_PROVIDER=openai EVAL_MODEL=gpt-5 EVAL_API_KEY=sk-... npm run eval
EVAL_PROVIDER=ollama EVAL_MODEL=qwen3 npm run eval                   # free, local
# Options: EVAL_RUNS, EVAL_CASES=last-game-review,foul-trouble, EVAL_BASE_URL, EVAL_EFFORT
```

Results are written to `eval/results/<model>.md` and `.json`. It never runs in CI, since it costs tokens.

**Results**: no published run yet. Results will be added here with the model used.

## Run it locally

Requires Node.js 22 or newer.

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # unit tests
npm run e2e          # end-to-end tests (run npm run build first)
npm run lint         # ESLint
npm run typecheck    # TypeScript
npm run build        # production build in dist/
```

### Host it yourself

Each [release](https://github.com/Modi-91/coachboard/releases) has a `coachboard-vX.Y.Z.zip` of the built site (with its SHA-256). Unzip it on any static host (Netlify, Vercel, nginx…); it uses relative paths, so it works in a subfolder too.

### Project structure

```text
src/
├─ core/       # pure TypeScript domain logic: events, rules, stats, agent tools, demo data, eval
├─ db/         # Dexie (IndexedDB) database and repositories
├─ ai/         # AI providers (Anthropic, OpenAI-compatible) and settings
├─ features/   # screens: teams, games, stats, playbook, assistant, sharing, backup, settings
├─ ui/         # design system: tokens, components
├─ i18n/       # react-i18next setup and formatting helpers
├─ locales/    # en.json, fr.json (same keys, enforced by a test)
└─ pwa/        # install banner, update prompt
e2e/           # Playwright tests (phone and desktop)
eval/          # model evaluation runner and results
```

## Technical choices

- **React, TypeScript, Vite, Tailwind CSS**: a fast, typed single codebase for phone and desktop, styled with design tokens (dark theme by default, light theme, WCAG AA contrast).
- **Dexie on IndexedDB**: the only storage that holds a full season offline in a browser, with live queries that refresh the screens.
- **Zod** for every schema: the same definitions validate imports, backups and the playbook JSON written by the agent.
- **react-konva** for one shared court component: the shot entry, the shot charts and the playbook draw the same lines.
- **vite-plugin-pwa** for the manifest, the offline cache and the update prompt.
- **The agent loop is the app's own**: a small provider layer (the official Anthropic SDK for Claude, `fetch` for OpenAI-style APIs) behind one interface, so the app controls the tool loop, the limits, the error messages (invalid key, CORS block, unreachable server) and exactly what is sent.

## Roadmap / Future improvements

- An optional, open-source, self-hosted team server (for example FastAPI + SQLite, run with Docker).
- Player, coach and assistant accounts, with roles.
- Automatic sync of games, the playbook and stats between the team's devices.

## How this project was built

**Why I built it.** My main goal was to learn how to work with AI agents: steering a coding agent through a real project from spec to release, and building an agent of my own into an app through an LLM API, with tools, guardrails and an evaluation. I publish it openly to share that work. The use case is real: I coach a university team and wanted live stats without paper sheets or a paid app.

CoachBoard is built with an AI coding agent ([Claude Code](https://claude.com/claude-code)), and I am transparent about it: commits written with the agent carry a `Co-authored-by: Claude` trailer.

**What I decided**

- The specification, written before any code: [docs/spec.md](docs/spec.md) (features, FIBA rules, constraints such as "no server" and "bring your own AI key", the step plan and the testing priorities).
- The architecture and data model, proposed by the agent and approved or changed by me before each step (event log, local-first storage, pure domain core).
- The basketball rules and their edge cases (corner threes at 6.60 m, overtime team fouls, coach and bench technicals, the "−1" correction).

**What the agent did**

- Wrote most of the code and tests, one feature per commit, following the approved plan.

**How I reviewed it**

- Each step is a pull request that I read, run on my laptop and my phone, and merge myself.
- I make the commits from my machine after reading each change, and fix or adjust things myself.
- CI runs format, lint, type checks, unit tests, a build and end-to-end tests on every pull request.

## License

[MIT](LICENSE)
