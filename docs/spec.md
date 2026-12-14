# CoachBoard: product specification

This is the specification I wrote before any code existed, translated from French. It was given to Claude Code as the starting brief; the architecture proposal, the data model and the step plan were then reviewed and approved by me before implementation.

## Context and goal

I am an engineering student and the coach of a university basketball team (French university championship, FFSU). I want to build an open-source application, published on my GitHub, that helps a coach:

1. **record actions live during a game** from a phone: shots placed on a court, free throws, fouls and score;
2. get accurate statistics (shooting percentages, shot chart, fouls);
3. create and share a **playbook** of plays drawn on a court;
4. use a **ready-to-use AI agent** that analyses the team's data with tools and advises the coach.

The project is a **showcase for AI apprenticeship applications**. It must prove that I can:

- ship an application that is **ready to use** and easy to install;
- **channel and supervise an AI as an agent**: tools, guardrails, transparency and evaluation.

The code must be clean, tested and well documented.

## v1 priorities

1. **Everything works** end to end, with no blocking bug, locally on the device.
2. **The look is attractive and polished**: it is what people see first on GitHub.
3. **The AI agent is complete** (tools, guardrails, transparency, evaluation).

Out of scope for v1: any server, player and coach accounts, and automatic sync. They only appear in the README "Roadmap" section. No server code.

## Main constraint: no server to run

- No server to maintain, no hosting to pay, and the app **never uses my AI credits or my account**.
- **Local-first** architecture:
  - a **100% client-side PWA** (static files), no backend;
  - **published for free on GitHub Pages** by a GitHub Actions workflow on every push to `main`;
  - every version is also published as a **ZIP archive in GitHub Releases**, so anyone can host it elsewhere;
  - **all data is stored on the user's device**, in IndexedDB via Dexie;
  - once installed, the app **works offline**. Only AI calls need the network.
- **Data protection on the device** (the number one risk when everything is local):
  - Safari on iPhone can clear data of a site or PWA unused for a few weeks. The app requests **persistent storage** (`navigator.storage.persist()`) and shows in Settings whether it was granted;
  - a **full backup** (all teams, games and the playbook) can be exported to one file and restored with Zod validation;
  - a **backup reminder** is shown regularly (after each validated game, and if the last backup is more than 7 days old), with the last backup date visible in Settings.
- **AI with each user's own key (Bring Your Own Key)**:
  - in Settings, the user picks a provider and enters **their own API key**;
  - calls go **directly from the browser to the provider**, with no intermediate server;
  - providers: **Anthropic (Claude)** (direct browser access header), **OpenAI**, a **generic OpenAI-compatible provider** with a configurable base URL (Mistral, Groq, OpenRouter, LM Studio…). Some providers block browser calls (CORS): the app **detects it** and explains it clearly. **Local Ollama (free) is the default provider** (model `qwen3`) when the coach has saved no key; the settings recommend the coach's own key (Claude first) for more power and reliability, and the assistant explains when Ollama is not running or the model is missing: document `OLLAMA_ORIGINS`, and state that **it only works from the computer running Ollama** (HTTPS site, HTTP Ollama: mixed content is blocked on a phone);
  - a "Test connection" button distinguishes invalid key, CORS block and unreachable server;
  - the key is stored **only on the device**, never included in exports, backups or logs, and can be deleted in one click;
  - a clear warning explains where the key is stored and recommends a key with a spending limit;
  - without a key, **every non-AI feature remains available**.
- **Sharing between people, without any server**, through files and QR codes:
  - export and import of a game, the playbook or the team as a `.json` file, shared with the phone's share sheet (as `.txt` when the browser refuses `.json`, as Chrome on Android does);
  - **bulk actions** on the teams, games and playbook lists: a selection mode, deletion confirmed with the real cascade and undoable for 10 seconds (games in progress cannot be selected), and export of the selection as one file: `coachboard-bundle` (teams and/or games, never giving the right to record) or `coachboard-play`, or CSV spreadsheets (roster, results, player stats) with the separator and decimals of the app language;
  - **handing live entry from one phone to another** (coach to assistant): by file first. A QR code holds about 3 KB, too little for a full game, so QR codes are only for small content or as a **numbered sequence of QR codes** reassembled with verification. After the hand-off, **the first phone becomes read-only** for that game;
  - players import the playbook and statistics read-only.

## Platforms: one app for phone and web

- **One codebase** that works on a computer (prepare games, analyse, draw the playbook) and on a phone (installed like a real app).
- A **Progressive Web App**: manifest, service worker for offline use, an install banner for iPhone and Android, and a notification when a new version is available.
- **Responsive**: live entry and playbook viewing are phone-first in portrait; analysis and the editor are desktop-first.
- No app store for now, but code organised so it can be wrapped with Capacitor later.

## Visual direction

- Modern, sporty, clean, inspired by sports stats apps. **Dark theme by default** (readable in a gym and on the bench) and a light theme.
- Colors: an accent (basketball orange), green for "made", red for "missed" and ejection, orange for the 4-foul alert. Colors are defined once as design tokens; contrast meets WCAG AA.
- Typography: a readable font, tabular figures for scores and stats, and a very large score during entry.
- Court: one clean, consistent drawing everywhere (same lines and colors in entry, shot chart and playbook).
- Interactions: immediate feedback on every tap (and light vibration on phones), discreet animations, empty states that invite action, skeleton loading.
- Accessibility: touch targets of at least 48 px during entry, keyboard navigation on desktop, information never conveyed by color alone.
- Quality screenshots and GIFs for the README (with demo data).

## Tech stack

- **App**: React, TypeScript, Vite, Tailwind CSS, Recharts, **react-konva** for the court, vite-plugin-pwa, Dexie (IndexedDB) and Zod.
- **Business logic** (statistics, foul rules, shot value, agent tools) in a **pure TypeScript module with no UI dependency**, thoroughly tested.
- **Quality**: Vitest, Playwright for a few end-to-end tests (including live entry on a phone screen), ESLint and Prettier, GitHub Actions for lint, tests and deployment.

## Repository language

Everything on GitHub is in **English**: commits (Conventional Commits), branches, issues and pull requests, code and comments, README and docs, agent system prompts and tool descriptions.

## Bilingual interface: English and French

- Fully available in English and French; the user chooses on a **first-launch screen** (browser language preselected); stored on the device and changeable in Settings.
- **react-i18next**, no hard-coded text, `locales/en.json` and `locales/fr.json` with English keys, English fallback.
- Dates and numbers formatted per language. Errors handled by **codes** (e.g. `PLAYER_FOULED_OUT`) translated in the UI.
- **The AI agent answers in the user's language**; prompts stay in English with an output-language parameter.
- Basketball terms translated correctly (free throw / lancer franc, zone defense / défense de zone, screen / écran).
- A test checks that `en.json` and `fr.json` contain exactly the same keys.

## Features

### 1. Team and roster

One or more teams: name, season, roster with first name, last name and usual number. No accounts in v1.

### 2. Game setup

Date, opponent, competition, home or away; **format**: 4 quarters or 2 halves; **players present** and their **jersey number for this game** (prefilled, editable, no duplicates).

### 3. Live entry during the game (core feature)

Fast, readable, usable with one hand, big buttons, minimal steps.

- **Field shot (3 taps max)**: tap the spot on a FIBA half court, pick the player in a grid of big jersey buttons, then "Made" or "Missed". The value (2 or 3) is **deduced from the position** relative to the FIBA three-point line: **6.75 m on the arc** and **6.60 m in the corners** (straight portions, 0.90 m from the sidelines). It can be corrected in one tap.
- **Free throw**: player, then made or missed; a series can be entered (e.g. 2 attempted, 1 made).
- **Our team's foul**: player, then type: personal, technical, unsportsmanlike or disqualifying. A **coach / bench technical** button, recorded against the coach, not counted in team fouls.
- **Opponent**: quick +1, +2, +3 buttons, and an "Opponent foul" button counting their team fouls per period.
- **"−1" button**: "Point or foul?", then "Which team?", then: opponent point (their score −1); opponent foul (their period team fouls −1); our foul (pick among players with fouls; their last foul is removed, updating alerts and team fouls); our point (a −1 adjustment on our score that does **not** change shooting percentages, with a hint to use the history to fix a wrong shot). Every −1 is a **correction event** (never a silent deletion), visible in the history and itself undoable. Score and fouls never go below 0.
- **Always visible**: live score of both teams (ours computed from shots, free throws and adjustments), current period with "Next period", team fouls of both teams in the period.
- **Overtime**: on a tie at the end of regulation, "Next period" offers a **5-minute overtime**, as many times as needed, for both formats. FIBA: overtime team fouls **are added to the last period**. Overtimes appear in per-period stats and filters.
- **Foul alerts (FIBA, configurable)**: 4 fouls in orange; 5 fouls in red and no longer selectable; also out after 2 technicals, 2 unsportsmanlike, 1 technical + 1 unsportsmanlike, or a disqualifying foul. The coach is ejected after 2 personal technicals, or 3 technicals including the bench. A team penalty alert at the period limit (4 per quarter; configurable for halves).
- **Corrections and end of game**: a big "Undo last action" button and a history where any action can be corrected or cancelled. **Every change creates a new correction event that references the original. Nothing is ever erased.** An end-of-game summary that the coach validates.
- **Data model**: every action is an **event** with a UUID, the device id and a **per-device sequence number** incremented on each event (it defines the order, since phone clocks are unreliable; the time is kept for display only), the period, the author, and the action type and data. Score and statistics are **always recomputed from events**, never stored separately. No action may be lost if the app closes or the phone restarts. Merging events on import is **idempotent**.

### 4. Statistics (computed by code, never by the LLM)

Shooting (overall, 2PT, 3PT, FT percentages, attempts and makes); **shot chart** (green made, red missed) and a zone view (paint, mid-range, corner threes, top and wing threes) with filters by player, game, period and season; fouls by player, type and period, games finished with 4+ fouls, coach and bench technicals; score by period (overtimes included), evolution during the game, final margin; season record, averages and trends; individual player pages. Nothing may suggest statistics that are not recorded (rebounds, assists…).

### 5. AI coach agent

A **real tool-calling agent**, not a chatbot.

- **Read tools** (run locally on device data, described with Zod schemas): `list_matches`, `get_match_summary`, `get_team_stats`, `get_player_stats`, `get_shot_chart_by_zone`, `get_foul_report`, `compare_periods`, `search_playbook`, `get_play_details`.
- **Proposal tools** that change nothing without confirmation: `draft_training_plan`, `draft_play` (a play in playbook format, previewed on the court; accept, edit or reject).
- **Loop**: reason, call a tool, observe, with configurable maximum steps and tokens; the same loop for every provider; a clear fallback for models that handle tools poorly; today's date and weekday in the context.
- **Transparency**: the UI shows which tools were called, with which parameters and a summary of results; every number in the answer links to its source.
- **Guardrails**: never invent a number (must use a tool); refuse off-topic questions; write nothing without explicit confirmation; protection against instructions hidden in entered data: tool results are **always passed to the model as delimited data, never as instructions**, and the system prompt says so.
- **Ready-made use cases** as buttons: last game review, season review, weaknesses of a player, which play to work on this week, prepare Thursday's practice.
- **Monitoring and evaluation**: token count and estimated cost per conversation; **two-level evaluation** on demo data: deterministic tool tests in CI, and a manually run model evaluation script (golden questions, expected tools and numbers, refusals of off-topic and injection attempts), each question run several times, reporting a pass rate per question and overall with the model used. Results documented in the README; prompts and tool descriptions in dedicated versioned files.

### 6. Playbook with a court editor

FIBA half or full court; draggable offense 1–5, optional defenders and the ball; arrows for movement, pass (dashed), dribble (zigzag) and screen (T end); **several steps per play** with animated playback; name, category, tags, description and coaching points; stored as **versioned JSON** (`schema_version`) validated by Zod, also used by `draft_play`; duplicate, PNG export, file import/export; templates, undo/redo, snapping; desktop and tablet editing, smooth phone viewing offline. The court component is **shared** by shot entry, the shot chart and the playbook.

## Personal data (GDPR)

Data stays on the device; data sent to the AI provider is limited to what is needed and the user is informed; optional anonymisation of player names sent to the AI (replaced by numbers); deletion of a player and their data, full export and full deletion of device data; demo data and screenshots use **fictional names only**.

## Security

API key stored locally, never exported, never shown in clear after entry; a strict CSP and no unnecessary external scripts; Zod validation of every imported file before merging.

## Demo data

A "Try with demo data" button loading a fictional team of 10 players, 6 realistically generated games (credible percentages, free throws, fouls, opponent score, a few −1 corrections, distinct player profiles, at least one overtime game) and 6 plays (3 offense, 3 defense). The same data powers the tool tests and the agent evaluation.

## Documentation

An English README: overview, screenshots and GIFs, link to the live version, phone installation and data-safety advice, AI provider setup (including Ollama and CORS-blocking providers), architecture, agent evaluation results and how to rerun them, technical choices, and a **Roadmap / Future improvements** section (optional self-hosted team server, player/coach/assistant accounts with roles, automatic sync). MIT license.

## Working method

1. **Before coding**: propose the architecture, the data model, the agent tool list, the visual direction and the step plan, and wait for validation.
2. Then go step by step (1: PWA foundation; 2: game setup and live entry; 3: statistics; 4: AI settings, providers and agent; 5: playbook editor and `draft_play`; 6: sharing, hand-off, backup; 7: demo data, CI tool tests, evaluation script, E2E tests, polish, README and first release).
3. At the end of each step: run the tests, summarise what was done and how to test it, make a clear English commit, and wait for approval.
4. Test first: statistics, shot value by position (including 6.60 m corners), foul rules (overtime and coach fouls included), the −1 button and correction events, event ordering by sequence number and duplicate-free merge, and the agent tools.
5. Ask instead of assuming when something is unclear.
