# ⚽ European Football Simulator 2002–2026 — Footy Game Master v3.0

A complete browser football career simulator built from the *Football Game Master* spec:
**Career Mode** (player life), **Club Mode** (club manager) and **Career Club Mode** (player + club owner),
a 2002→2026 world of 10 leagues (5 tier-1 + 5 tier-2) / 190 clubs / 3,776 players / 30 exclusive skills / 32 agents,
day-skip simulation, a £ GBP economy, and optional Firebase (Auth + Firestore) cloud saves.

Stack: Vite 6 · React 18 · TypeScript 5.8 · react-router 6 · zustand 5 · Firebase 11 · vitest 3.

---

## 1. Quick start

```bash
npm install
cp .env.example .env.local     # already filled with the public web config for footy-game-6ee0f
npm run dev                    # http://localhost:5173
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server with HMR |
| `npm run build` | `tsc --noEmit` + production bundle into `dist/` |
| `npm run preview` | Serve `dist/` on port 4173 |
| `npm run typecheck` | Type check only |
| `npm test` | 63 engine + integration tests (vitest) |
| `npm run build:seed` | Rebuild `src/data/seed.generated.json` from `src/data/seed-source.json` |
| `npm run seed:firestore` | Upsert the normalized seed into Firestore (Admin SDK) |
| `npm run publish:pages` | Build the app and sync `dist/` into `docs/` for GitHub Pages |

**Security:** only the public *web* config lives in `.env.local` (`VITE_FIREBASE_*`, prefixed `VITE_` so they are
shipped to the browser by design). Never put a service-account key, Admin SDK credential or private key in
`.env*`, `src/`, `public/` or the bundle. Admin credentials are only read by the Node seeder from
`GOOGLE_APPLICATION_CREDENTIALS` at run time.

---

## 2. What is implemented

### Game modes
* **Career** — create a player (name, position, nation, free-point allocation of 80), live a 2002→2026 career:
  club moves, contracts, wages, agent offers, media interviews, ratings, awards, growth/decline.
* **Club** — pick one of the 96 clubs, manage squad, line-up, tactics, transfers, finances and a full season calendar.
* **Career Club** — player + club owner: creates a custom club (name, crest colours, league, budget), replaces a seed
  club and keeps the custom identity across every panel (`seedForSave()` merges the custom club into the seed view).

### Simulation
* Calendar: double round-robin league fixtures per historical format, 5 domestic cups, UCL/UEL/UECL league phases,
  transfer windows, season rollover with promotions/relegations and history rows.
* Historical league sizes (`LEAGUE_FORMAT_HISTORY`): PL 20, LL 20, SA 18→20 (2004), BL 18, L1 20→18 (2023);
  missing top-flight slots are filled with generated promoted clubs (`L1_P1`, …) so fixture counts always match the era.
* Match engine: Poisson xG from attack/defence + abilities, full narrative, penalties (shoot-outs in cups), attendance,
  ratings, injuries, cards, man of the match.
* Day-skip: `Next Day`, `To Match Day`, `To Next Fixture`, `Skip Week`, `Skip to Season End` — every day ticks NPC
  growth, training, contracts, offers, news and social feed, with a log returned to the UI.
* NPC auto-growth by age bracket, ability XP, valuation and wage formulas, TS-token shop.

### Abilities, skills, agents
* 22 abilities per player, including **penalties** (added to every player).
* **Ability points** are earned three ways only:
  * filling an **XP bar** — training grants ~100 XP/day, so a 1000 XP bar fills in **≈ 10 training days**;
    a bar grants `abilityPointsPerBar` points. Training never grants a point per day.
  * **match XP** (wins, goals, assists, clean sheets) and the season free-point grant.
  * **TS tokens: 10 TS = 1 ability point** (`TS_PER_ABILITY_POINT`), converted from the Player page.
* 30 exclusive skills, levels 0–10, position-gated pools, paid for with Time-Skip tokens.
* 20 named agents + 12 auto-generated, offer generation, counter-offers, contract negotiation, youth promotion.

### Career: academy, class tier, agent & contract (v3.1)
* **Youth academy start** — a career player created at 16–17 is registered in the club's **U19 academy league**
  (`save.academy`): youth fixtures, 0.6× match XP, no first-team apps. He is **called up to the first team at 17**
  when his overall is ≥ `PROMOTION_RATING` (62); otherwise he graduates at 19.
* **Class tier** — `Rare → Special → Rising Star → World Class → Legendary`, recalculated from the overall rating
  every day (news item on a step up). The tier drives the **goal & assist %**: a Legendary player is involved in
  a goal in **≥ 90 %** of his matches (`goalInvolvementChance()`).
* **Agent** — every career player is represented by an agent (auto-picked by rating/tier, upgraded to an Elite
  agent for World Class+). The agent's *standing* grows with performances and drives **how many offers** arrive.
* **Offers** — generated at the **season end** (`reason: 'season_end'`), in the **January window**
  (`reason: 'mid_season'`) and by the agent after good runs (`reason: 'agent'`). They appear in the
  **Transfers → My agent** tab and as a stop-trigger modal (accept / reject).
* **Contract renegotiation** — when the player's value outgrows his contract, the agent requests new terms
  (`wageK`, `goalBonusK`, `lengthYears`, `releaseClauseM`, `signingFeeK`). The renewal panel on the Player page and
  in My agent shows the value-based minimums the agent will accept.

### Economy & media
* All money in **GBP (£)**: transfer fees, wages (weekly → annual), sponsors, prize money, stadium income,
  balance sheet with "in the black / in the red" status.
* News feed, social reactions, media interviews with branching answers and reputation effects.

### Persistence
* Local: `localStorage` (`footy.saves.v3`, `footy.activeSave.v3`) — always on, works offline.
* Cloud (optional): Firebase Auth (anonymous guest by default; Email/Password + Google in Settings) and Firestore
  saves scoped per owner. Saves are written debounced, day-skip logs synced to `dayLogs`.
* If the Firebase project is not provisioned (Auth not enabled → HTTP 400 `CONFIGURATION_NOT_FOUND`) the app detects
  it with a pre-flight probe and runs in **Local mode** with an explanation on the landing page, Settings and
  Seed & Data panel instead of failing silently. Disable the probe with `VITE_FIREBASE_PROBE=false`.

### Seed pipeline & audit
Raw JSON → `buildSeed()` (OCR fixes, club↔league overrides, alias merges, squad fillers, generated clubs demoted to
`<league>2`, agents, audit) → `src/data/seed.generated.json` (also built at runtime).

Current audit: **3,776 players (786 curated) · 190 clubs · 10 leagues · 30 skills · 32 agents · 140 auto-fixes · 16 manual checklist items.**

---

## 3. Project layout

```
src/
  core/        pure engines: abilities, skills, calendar, match, matchday, season, daySkip,
               transfers, media, economy, lineup, newGame, seed, seedBuilder, normalize, types
  firebase/    client.ts (env config, init, auth, cloud save helpers), seedFirestore.ts, seedRunner.ts
  state/       store.ts — zustand store, mutate() → structuredClone → engine → persist
  ui/          Landing, GameShell + 12 panels (Dashboard, Squad, Lineup, Player, Skills, Transfers,
               Tables, News, History, Finance, Seed & Data, Settings), TriggerModals,
               InstallGuide (Add to Home Screen button + guide modal)
  i18n/        English + Myanmar labels
  data/        seed-source.json (raw upload), seed.generated.json (normalized)
public/        icons/ (apple-touch-icon, PWA + favicon PNGs), manifest.json, sw.js
scripts/       build-seed.mjs, seed-firestore.mjs, publish-pages.mjs
functions/     Cloud Functions: seedFirestore, grantSeedAdmin (asia-southeast1)
tests/         engines.test.ts (51), save.test.ts (12)
firestore.rules · firestore.indexes.json · firebase.json
```

---

## 4. Firestore schema & security rules

Collections (`COLLECTIONS` in `src/firebase/client.ts`):

| Collection | Doc id | Contents | Access |
| --- | --- | --- | --- |
| `meta` | `seed` | seed version, counts, timestamp | read: signed-in · write: `seedAdmin` |
| `leagues` | league id | 10 leagues (5 tier-1 + 5 tier-2), format history, prize tables | read: signed-in · write: `seedAdmin` |
| `clubs` | club id | 190 clubs (incl. `isGenerated`) | read: signed-in · write: `seedAdmin` |
| `players` | player id | 3,776 players (786 curated + 2,990 generated), 22 abilities, class tier | read: signed-in · write: `seedAdmin` |
| `skills` | skill id | 30 exclusive skills, levels, costs | read: signed-in · write: `seedAdmin` |
| `agents` | agent id | 20 named + 12 generated | read: signed-in · write: `seedAdmin` |
| `economy` | `tables` | GBP constants, wage/valuation curves | read: signed-in · write: `seedAdmin` |
| `saves` | save id | full `GameSave` (owner-scoped, `schemaVersion` number) | owner only |
| `dayLogs` | `saveId_entryId` | day-skip log entries | owner only |
| `interviews` | auto | media interview answers | owner only |
| `transfers` | auto | transfer offer archive | owner only |

`firestore.rules` denies everything else by default, enforces `ownerId == request.auth.uid` on owner data,
and requires the custom claim `seedAdmin == true` for seed writes.

Deploy rules + indexes:

```bash
npm i -g firebase-tools
firebase login
firebase use footy-game-6ee0f
firebase deploy --only firestore:rules,firestore:indexes
```

---

## 5. Seeding Firestore

1. **Normalize locally** (also refreshes `seed.generated.json`):
   ```bash
   npm run build:seed
   ```
2. **Dry run** — builds + validates without connecting:
   ```bash
   npm run seed:firestore -- --dry-run
   ```
3. **Write with the Admin SDK** (idempotent: deterministic ids + `set(..., {merge:true})`):
   ```bash
   export GOOGLE_APPLICATION_CREDENTIALS=/abs/path/serviceAccountKey.json
   npm run seed:firestore                 # skips if version matches
   npm run seed:firestore -- --force      # overwrite
   npm run seed:firestore -- --emulator   # local emulator (FIRESTORE_EMULATOR_HOST)
   npm run seed:firestore -- --project my-project
   ```
4. **Cloud Functions alternative** (`functions/src/index.ts`):
   ```bash
   cd functions && npm install && cd ..
   firebase deploy --only functions
   ```
   Call `grantSeedAdmin` once (first caller claims `seedAdmin`), then `seedFirestore` from the
   Seed & Data → Firestore seeder tab (admin-only) or the client SDK.

The service-account key is never bundled: the browser seeder only works for a signed-in `seedAdmin` and is disabled
in Local mode.

---

## 6. Enabling cloud saves (important)

The bundled web config points at project **footy-game-6ee0f**. At the time of writing that project answers
`HTTP 400 CONFIGURATION_NOT_FOUND` from Identity Toolkit, i.e. **Firebase Authentication is not enabled yet**.
The app therefore runs in Local mode (everything works, saves stay in this browser).

To switch cloud saves on — no code change needed:

1. Firebase Console → Authentication → **Get started**.
2. Sign-in method → enable **Anonymous**, **Email/Password** and **Google**.
3. Create the Firestore database (production mode) and deploy `firestore.rules` + `firestore.indexes.json`.
4. (Optional) deploy functions and seed the reference collections with section 5.
5. Reload the app: the badge flips from *Local mode* to *Cloud* and the landing page shows the project + account.

`VITE_FIREBASE_PROBE=false` skips the pre-flight check if you prefer the SDK to attempt sign-in directly.

---

## 7. Manual JSON cleanup checklist (from the audit)

The pipeline auto-fixes what is mechanical (54 fixes) and flags 12 items that need a human decision. All are listed
in-game under **Seed & Data → Manual checklist**. Summary:

| Area | Finding | Suggested action |
| --- | --- | --- |
| `players.declineStartAge` | P182 (Oliver Santos, GK, AS Roma) has `declineStartAge = 41`, outside 24–38 | Auto-clamped to 35; confirm the intended value in the source file |
| `progression.npcAutoGrowthByAge.ageRange` | OCR-corrupted ranges `"JJ - Jງ"`, `"JE - Je s"`, `"၃၀ ၃၂ နှစ်"` and Ligue 1 `"၁၀၁၂ ၅၀"` | Normalized to 22–25 / 30–32 / 30–32; fix the source rows |
| `agents` | Agent name truncated to `"Ali"` by OCR (should be **Fali Ramadani**) | `normalizeAgentName()` maps it; correct the source |
| `abilityLabelsBurmese.free_kick` | Burmese label is the untranslated English word `"Freekick"` | Replace with a Burmese label (e.g. "အခမဲ့ကန်ဘော") |
| `players.club` | Clubs listed under the wrong league (Dortmund, Bayern, Mallorca, Kaiserslautern under La Liga) | `CLUB_LEAGUE_OVERRIDE` reassigns them; verify the mapping |
| `clubs.leagueId` | Only 58 real clubs exist; the 5 leagues need 20/20/20/18/18 = 96 | 38 generated clubs (`isGenerated`) fill the gaps — replace with real clubs when available |
| `players.declineStartAge` | Six players (P036, P096, P097, P182, P235, P268) outside 24–38 (20, 23, 39, 40, 41) | Clamped to 35; review if intentional |
| `players.startingAge` / `debutYear` | Late debuts (2020+) keep `startingAge` as age at debut; age in 2002 is derived and clamped to 16 | Review derived ages |
| `players.club` | Both `"AS Roma"` and `"Roma"` exist as separate clubs | Merged via `CLUB_ALIASES`; check no other alias pairs remain |
| `players.position` | Positions SS (4), LM (2), RM (2) are outside the 4 role groups | Kept in data, mapped to nearest group (SS→ST, LM/RM→LW/RW) |
| `timeSkipTokenShop` | TS shop prices are in MMK/USD while the economy is £ GBP | Kept as real-money packs; no conversion applied |
| `players.club` | 0 of 96 clubs lack a goalkeeper | Squads are topped up at new-game time so every club fields a GK |

Also worth knowing: 81 duplicate player names exist in the sample (same name, different clubs) — ids stay unique.

---

## 8. Tests

```bash
npm test          # 63 passed
```

* `tests/engines.test.ts` (51) — abilities, XP, valuation, NPC growth, skills, calendar (round-robin, Swiss,
  cups, UCL/UEL/UECL), match sim, economy, transfers, media, lineup (career player guaranteed), new game,
  day skip, season end + rollover, **and the career systems**: training rate (no point per day), TS→ability-point
  conversion (10 TS = 1 pt), class-based goal involvement, academy start + promotion at 17, agent offer generation
  at the season end, renewal terms and accepting a career offer.
* `tests/save.test.ts` (12) — save lifecycle, custom club (Career Club), historical league sizes
  (Ligue 1 18/20, Serie A 18→20), promoted-club filling, season rollover, persistence round-trip.

---

## 9. Add to Home Screen (PWA)

Footy Master installs on iPhone, iPad and Android as a standalone app: its own icon, no browser
bars, and it launches offline.

**Live URL → https://xztka49-bit.github.io/Footy/**

### What is shipped

| File | Purpose |
| --- | --- |
| `public/icons/apple-touch-icon.png` | 180×180 iOS Home Screen icon (trophy shield + football crest) |
| `public/icons/icon-192.png`, `icon-512.png` | PWA icons (`purpose: any`) |
| `public/icons/maskable-512.png` | Android adaptive icon (`purpose: maskable`, full-bleed safe zone) |
| `public/icons/favicon-16.png`, `favicon-32.png` | Browser tab icon |
| `public/manifest.json` | `name`, `short_name`, `start_url`, `display: standalone`, `background_color`, `theme_color`, `icons`, app shortcuts |
| `public/sw.js` | Service worker: cache-first app shell, network-first navigation → instant launch + offline play |
| `src/ui/InstallGuide.tsx` | The **Add to Home Screen** button + step-by-step guide modal |

### Meta tags (`index.html`)

```html
<link rel="manifest" href="./manifest.json" />
<link rel="apple-touch-icon" sizes="180x180" href="./icons/apple-touch-icon.png" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
<meta name="apple-mobile-web-app-title" content="Footy Master" />
```

`viewport` uses `viewport-fit=cover` so the layout respects the iPhone notch and home indicator;
`@media (display-mode: standalone)` adds the safe-area padding.

### How the install button behaves

* **iOS Safari** — no install API exists, so the button opens a 4-step guide
  (Share → Add to Home Screen → Add → launch) with an inline drawing of the Share icon.
* **Android / Chrome** — the native `beforeinstallprompt` is captured and the button installs in
  one tap; the guide is the fallback when the prompt is unavailable.
* **Already installed** — the button becomes a static *On your Home Screen* badge
  (detected via `display-mode: standalone` and iOS `navigator.standalone`).

The button sits in the landing-page header, the in-game sidebar footer and **Settings → Add to
Home Screen**.

---

## 10. GitHub & hosting

The repository is hosted at **https://github.com/xztka49-bit/Footy**.

* **GitHub Pages** is configured as *Deploy from a branch* → `main` / `/docs`, and the app is served
  from **https://xztka49-bit.github.io/Footy/**. `vite.config.ts` uses `base: './'`, so the same build
  also works from any sub-path or a local file server.
* **Publishing** — `npm run publish:pages` builds the app and syncs `dist/` into `docs/` (with a
  `404.html` fallback and `.nojekyll`), then commit and push `docs/`:
  ```bash
  npm run publish:pages
  git add docs && git commit -m "Publish built app to docs/" && git push origin main
  ```
* **CI** — `npm run typecheck` and `npm test` run on every push. The workflow file lives at
  `.github/workflows/ci.yml`. If you push with a token that has no `workflow` scope, GitHub refuses
  workflow files — add them through the web editor (*Add file → Create new file*,
  path `.github/workflows/ci.yml`), or use a token with the `workflow` scope.
* **Optional Pages Actions** — `.github/workflows/deploy-pages.yml` builds `dist/` and publishes it
  through the GitHub Pages artifact flow. That requires **Settings → Pages → Source: GitHub Actions**,
  which replaces the `docs/` branch publishing above.
* `.env.local` (Firebase web config) is **git-ignored**; `.env.example` documents the public variables. Admin or
  service-account keys are never part of the frontend or the repository.
