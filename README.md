# Relay Kiln

**Fire your tile. Pass the pattern.**

A daily collaborative ceramic logic puzzle built for Reddit with **Devvit Web**. Each UTC day presents one shared 4×4 stoneware tile to glaze. Your left column meets the edge left by the **last Redditor who fired today**; your right column becomes the **next player's** starting edge.

**Play on Reddit:** [r/RelayKiln](https://www.reddit.com/r/RelayKiln/) (`relay-kiln` · `v0.0.1.49`)

---

## Gameplay Rules & Scoring

Every tile is a **4×4 grid** with **4 fixed anchors** and **12 editable cells** glazed using four mineral glazes:

| Value | Glaze | Non-color cue |
|---|---|---|
| `1` | Ash | Charcoal slate |
| `2` | Celadon | Sage celadon |
| `3` | Ochre | Warm ochre |
| `4` | Cobalt | Deep cobalt |

### Legal Tile Rules
1. **Heat:** Each row must sum to its displayed row heat target. Rows *may* repeat glazes.
2. **Columns:** Each column must contain `1`, `2`, `3`, and `4` exactly once.
3. **Cobalt–Ash Contact:** Every `4` (Cobalt) must touch at least one `1` (Ash) orthogonally (up, down, left, or right) inside your own tile. Diagonal contact does not satisfy chemistry.
4. **Inherited Seam (Bonus):** Your left column (`col 0`) sits beside the inherited edge from a prior Redditor (or the `House seed`). Every matching row joins with a warm gold seam and diamond worth **+100 bonus points**.

### Scoring
- Any legal completed 4×4 board can fire (`seam` matches are an unpenalized bonus, not mandatory for legality):
  ```text
  score = 600 + 100 × seam_matches   (600, 700, 800, 900, or 1000)
  ```
- Signed-in Redditors receive **one official firing per UTC day** with a permanent receipt. Unlimited unsaved practice is available afterwards and for guests.

---

## Daily Puzzle Mechanism

- **Authoritative UTC Clock:** Daily editions roll over at `00:00 UTC` (`kiln-v1:YYYY-MM-DD`).
- **Certified Edition Bank:** 35 consecutive daily puzzles (`2026-12-08` through `2027-01-11`), deterministically cycling modulo 35 thereafter under fresh daily IDs. Dates before the bank start run as labeled practice.
- **No Client/Public Solutions:** Only public puzzle definitions (`anchors`, `row_targets`, `house_edge`) live in [src/server/data/editions.ts](src/server/data/editions.ts). The private solution bank stays strictly outside the repository and is never bundled or exposed via any API route.

---

## Social Relay & Inheritance Mechanism

- **Pinned Parent Attempt:** Opening an official daily attempt pins the player (`SET NX` + re-read) to the latest published tile in that subreddit for that UTC day—or to the **House seed** if nobody has fired yet. Your inherited edge never mutates mid-attempt.
- **Authentic Branching Lineage:** Two players who open the kiln before either fires share the same pinned parent, producing a genuine branching lineage tree rather than a fabricated linear feed.
- **Idempotent Publication & Crash Recovery:** Receipts are committed first (`SET NX`), then linked into the day's `feed` and `kids` sorted sets. Interrupted publication (`relayPending`) repairs automatically on retry or reopen without duplicating receipts or inflating counts (`zCard` over idempotent sets).
- **Privacy & Provenance:** Public lineage uses opaque tile identifiers (e.g. `Tile #A7C3F`) rather than exposing user IDs or free-text handles. Full parent boards are withheld until after the viewer commits their own tile.

---

## Technical Architecture

- **Frontend:** React 19, Vite, system editorial typography (`ui-serif` / `ui-sans-serif` / `tabular-nums`), handcrafted stoneware CSS (`src/client/kiln/kiln.css`), inline feed splash (`splash.html`) and expanded workbench (`game.html`).
- **Backend:** Node.js v22 serverless runtime on Devvit Web, Hono router, Redis persistence via `@devvit/web/server`.
- **Shared Rules Engine:** Pure TypeScript validator, scoring, and live partial-board constraint analysis shared identically by client preview and authoritative server validation.

| Path | Responsibility |
|---|---|
| `src/shared/rules.ts` | Pure validator, scoring (`600 + 100 × seam`), and live cell/row/column analysis |
| `src/shared/api.ts` | Client/server API contract (`TodayResponse`, `FinishRequest`, `FinishResponse`, `PulseResponse`) |
| `src/server/core/edition.ts` | Authoritative UTC day-to-edition mapping and rollover handling |
| `src/server/data/editions.ts` | Public per-day board definitions only (generated without solutions) |
| `src/server/core/relay.ts` | Attempt pinning, idempotent receipt storage, branching relay publication, crash recovery |
| `src/server/routes/api.ts` | `GET /api/pulse`, `GET /api/today`, `POST /api/finish` |
| `src/server/routes/menu.ts` | Moderator custom post creation menu action |
| `src/server/routes/triggers.ts` | `onAppInstall` automatic post creation |
| `src/client/splash.tsx` | Inline Reddit feed card with illustrative 4×4 relay diagram and live daily pulse |
| `src/client/game.tsx` | Responsive two-column desktop / single-column mobile workbench and SaveBanner |
| `src/client/kiln/Board.tsx` | Interactive 4×4 ceramic grid, locked anchors, heat targets, column checks, and gold seams |
| `src/client/kiln/Result.tsx` | Museum-style exhibition placard with parent→child lineage, outgoing edge, and receipt copy |
| `src/client/kiln/useKiln.ts` | Client state lifecycle, draft persistence, idempotent save classification |
| `tools/gen-editions.mjs` | Build-time generator stripping solutions from the private handover bank |

### Redis Key Schema
Prefix: `kiln:v2:<subredditId>` (45-day TTL):
- `attempt:<day>:<uid>` — pinned parent attempt (`SET NX`)
- `receipt:<day>:<uid>` — immutable daily receipt (`SET NX`)
- `tile:<day>:<id>` — published tile record
- `feed:<day>` — sorted set of published tiles (newest tail becomes next parent)
- `kids:<day>:<parentId>` — sorted set of published child tiles inheriting from `<parentId>`

---

## Installation & Development

### Prerequisites
- Node.js `>= 24.0.0` (see `.nvmrc`)
- Reddit Developer Platform CLI (`devvit`)

### Local Setup & Commands
```sh
npm install
npm run dev          # Start Devvit playtest watcher
npm run build        # Production Vite build (dist/client + dist/server)
npm run type-check   # TypeScript project reference build check (tsc --build)
npm run lint         # ESLint across src/**/*.{ts,tsx}
npm test             # Run unit test suite (node --test)
```

To run the full 268-solution bank certification tests locally (when the external handover bank is available):
```sh
RELAY_KILN_BANK=/path/to/RELAY_KILN_SERVER_ONLY_BANK.json npm test
```

To regenerate public editions without solutions:
```sh
node tools/gen-editions.mjs /path/to/RELAY_KILN_SERVER_ONLY_BANK.json
```

---

## Verification & Testing Results

All automated checks pass on the release commit:
- **`npm run type-check`** (`tsc --build`): **Passed** (0 errors)
- **`npm run lint`** (`eslint 'src/**/*.{ts,tsx}'`): **Passed** (0 errors, 0 warnings)
- **`npm test`** (`node --test "src/**/*.test.ts"`): **21 / 21 tests passed**
  - `src/server/tests/relay.test.ts` (**11/11 passed**): guest House practice isolation, end-to-end parent→child inheritance, branching concurrency pinning, concurrent tab idempotency, malformed/invalid board rejection, UTC rollover handling, pre-bank practice mode, crash-mid-publish recovery & TTL repair, unconfirmable write error handling, and parent board redaction pre-solve.
  - `src/server/tests/rules.test.ts` (**10/10 passed**): full-bank certification (35 daily boards, 268 valid solutions, 101 certified edges, 101 perfect-match feasibility, 70 multi-solution cases, 59 distinct outgoing edges), zero-solution guarantee in `editions.ts`, consecutive UTC dates, `600 + 100 × seam` scoring, orthogonal Cobalt–Ash chemistry, and live partial-board analysis.
