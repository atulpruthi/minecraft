# Voxel Sandbox (Minecraft-like starter)

A tiny Minecraft-like voxel sandbox in the browser (Vite + Three.js).

## Run

```bash
npm run dev
```

Then open the URL Vite prints.

## Server-side Save (recommended)

Start both the Vite dev server and the save server:

```bash
npm run dev:all
```

### MySQL + Accounts setup

1) Create a MySQL database (default: `minecraft`) and run the schema:

```sql
-- run this in MySQL
SOURCE server/schema.sql;
```

2) Create your `.env` file (based on `.env.example`) and set:
- `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`
- `JWT_SECRET`

3) Open the game and use the **Account** panel (top-right) to Register/Login.

Notes:
- If you click **Play offline**, progress stays in your browser (localStorage) but won’t sync to MySQL.

Production-style (single server hosting the built game + saves):

```bash
npm run build
npm run server
```

Notes:
- The save server listens on `http://localhost:8787` by default.
- During `npm run dev`, Vite proxies `/api/*` to the save server.

## Multiplayer (real-time)

Multiplayer is enabled automatically when the save server is running.

```bash
npm run dev:all
```

Then open the Vite URL in **two browser tabs** (or two different browsers). You should see `MP: ON` in the HUD and other players moving around.

### Rooms (separate worlds)

To have different groups playing separate shared worlds, add a `room` query param:

- `http://localhost:5173/?room=default`
- `http://localhost:5173/?room=friends`

Players only see/sync with others in the same room.

Notes:
- Multiplayer uses an in-memory shared world on the server per room (not persisted yet).
- World shifting (void moving away) is coordinated by the server so all players stay in sync.

## Controls

- Click: lock mouse / start playing
- Arrow keys: move
- `Space`: jump
- Mouse 1 (left): break block
- Mouse 1 (left): hit mob (if close) / break block
- Mouse 2 (right): place block
- `1`-`8`: select block type
- `F5`: toggle 1st/3rd person
- `M`: spawn more mobs
- `P`: spawn an apple
- `T`: spawn a tree
- `L`: spawn a village (also spawns villagers)
- `R`: reset world (clears saved edits)
- `Esc`: unlock mouse

## Notes

- This is a simple, chunk-less world meant as a starter. Next step is adding chunk meshing, better collisions, and a block texture atlas.

## Mods

_(Coming soon.)_
