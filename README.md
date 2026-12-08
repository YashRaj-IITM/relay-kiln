# Relay Kiln

**Fire your tile. Pass the pattern.**

A daily ceramic logic puzzle for Reddit, built with Devvit Web. Each day there is one 4×4 tile to glaze. Your left column has to meet the edge left by the **last Redditor who fired today**. Your right column becomes the **next player's** puzzle.

## Rules

- 4×4 tile with 4 fixed anchors (🔒) and 12 cells you can edit. Glazes: 1 Ash, 2 Celadon, 3 Ochre, 4 Cobalt.
- **Heat:** each row adds up to its heat target. Rows *may* repeat glazes.
- **Columns:** each column holds 1, 2, 3 and 4 exactly once.
- **Contact:** every Cobalt touches an Ash orthogonally, inside your own tile (diagonal contact doesn't count).
- **Seam:** every row where your left cell matches the inherited edge earns a seam spark. Score = `600 + 100 × sparks`. Any legal tile can fire. Sparks are a bonus, not a requirement.
- Signed-in players get one official firing per UTC day. The receipt is permanent. Practice afterwards is unlimited and never saved.

## The relay

- When you open the game signed in, the server pins your attempt to the latest committed tile in this subreddit today. If nobody has fired yet, you get the clearly labelled **House seed**. Your pinned edge never changes mid-attempt.
- Two players who open before either one fires share a parent, so the relay really branches. The result card shows the real parent → child link and how many players inherited from you.
- Guests always practise against the House seed, and nothing they do is written.

## Architecture

| Path | Role |
|---|---|
| `src/shared/rules.ts` | Pure validator, scoring and live feedback (also used by the client for previews) |
| `src/shared/api.ts` | Client/server types |
| `src/server/core/edition.ts` | UTC day → edition. The server clock is authoritative. Bank covers 2026‑12‑08..2027‑01‑11, then cycles |
| `src/server/data/editions.ts` | Generated per-day anchors / heat targets / House edge only. **No solutions.** |
| `src/server/core/relay.ts` | Attempt pinning, idempotent finish, publication (store injected so it can be tested) |
| `src/server/routes/api.ts` | `GET /api/today`, `POST /api/finish`, `GET /api/pulse` |
| `src/client/game.tsx`, `src/client/kiln/*` | Expanded game UI |
| `src/client/splash.tsx` | Inline feed card |

Redis keys use the prefix `kiln:v2:<subredditId>` and expire after 45 days: `attempt:<day>:<uid>` and `receipt:<day>:<uid>` (both create-once with SET NX, then re-read), `tile:<day>:<id>`, `feed:<day>` (zset, its newest member is the relay tail) and `kids:<day>:<parentId>` (zset). A tile is published only after its receipt is stored. Any retry repairs a publication that was interrupted. Counts come from `zCard` over idempotent zsets, so they are exact.

The full solution bank stays **outside this repo**. To regenerate the editions file, run `node tools/gen-editions.mjs <path/to/RELAY_KILN_SERVER_ONLY_BANK.json>`.

## Commands

```sh
npm run dev          # devvit playtest
npm run type-check   # tsc --build
npm run lint
npm test             # node test runner; set RELAY_KILN_BANK to the bank path to run the full-bank test
npm run build
```
