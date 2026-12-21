# Sky Courier: Ring Run

A small, complete canvas flight game in TypeScript. You are a courier pilot:
thread golden rings to score, dodge storm clouds, mountain peaks and birds.
One hit — or the ground — ends the flight.

## How to play

| Input | Action |
| --- | --- |
| Hold `SPACE` / mouse button / touch | Climb |
| Release | Descend |
| `↑` / `↓` arrow keys | Fine climb / dive control |
| `ENTER` or click | Start / restart |

Scoring: flying through a ring is **+10**, dead-center through the ring is
**+20** total, merely crossing the ring's line outside the hole is **+2**.
Speed slowly increases the longer you survive. Best score is kept in
`localStorage`.

## Layout

```
program/v1/main.ts   the whole game (entry point)
index.html           page shell that loads the compiled game
tsconfig.json        TypeScript config (outDir: dist)
screenshots/         real gameplay screenshots
```

## Build & run

```sh
npm install
npx tsc -p tsconfig.json
# then serve the folder, e.g.
npx serve .        # or: python3 -m http.server
# open index.html in a browser
```

No runtime dependencies; the game is a single self-contained `main.ts`
(~600 lines) using only the Canvas 2D API.
