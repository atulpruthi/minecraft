import express from 'express'
import path from 'node:path'
import http from 'node:http'

import dotenv from 'dotenv'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import mysql from 'mysql2/promise'
import { WebSocketServer } from 'ws'

dotenv.config()

const PORT = Number(process.env.PORT ?? 8787)
const DIST_DIR = path.resolve(process.cwd(), 'dist')

const JWT_SECRET = String(process.env.JWT_SECRET ?? '')
if (!JWT_SECRET) {
  console.warn('[save-server] WARNING: JWT_SECRET is not set. Set it in .env for security.')
}

const pool = mysql.createPool({
  host: process.env.MYSQL_HOST ?? 'localhost',
  port: Number(process.env.MYSQL_PORT ?? 3306),
  user: process.env.MYSQL_USER ?? 'root',
  password: process.env.MYSQL_PASSWORD ?? '',
  database: process.env.MYSQL_DATABASE ?? 'minecraft',
  waitForConnections: true,
  connectionLimit: 10,
  enableKeepAlive: true,
})

const ensureSchema = async () => {
  try {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS users (
        id INT NOT NULL AUTO_INCREMENT,
        username VARCHAR(32) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uniq_users_username (username)
      ) ENGINE=InnoDB;
    `)
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS saves (
        user_id INT NOT NULL,
        slot VARCHAR(32) NOT NULL DEFAULT 'world1',
        edits JSON NOT NULL,
        state JSON NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, slot),
        CONSTRAINT fk_saves_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `)

    // Best-effort migration for older installs (single save per user).
    // These may fail depending on MySQL version/privileges; ignore errors.
    try {
      await pool.execute(`ALTER TABLE saves ADD COLUMN slot VARCHAR(32) NOT NULL DEFAULT 'world1'`)
    } catch {
      // ignore
    }
    try {
      await pool.execute(`ALTER TABLE saves DROP PRIMARY KEY, ADD PRIMARY KEY (user_id, slot)`)
    } catch {
      // ignore
    }
  } catch (e) {
    const code = e?.code ? String(e.code) : 'unknown'
    const msg = e?.message ? String(e.message) : String(e)
    console.warn(`[save-server] WARNING: Could not ensure DB schema (${code}). Check MySQL connection/permissions.`)
    console.warn(`[save-server] schema error: ${msg}`)
  }
}

// Must match client world size for wrap shifting in multiplayer.
// (If you change WORLD.sizeX/Z in src/voxel/constants.js, update these too.)
const MP_WORLD = {
  sizeX: Number(process.env.MP_WORLD_SIZE_X ?? 48),
  sizeZ: Number(process.env.MP_WORLD_SIZE_Z ?? 48),
  shiftStep: Number(process.env.MP_WORLD_SHIFT_STEP ?? 16),
}

const app = express()
app.use(express.json({ limit: '5mb' }))

// ---- Multiplayer (WebSocket) ----
// Lightweight real-time sync: player positions + block edits.
// This is an in-memory shared world (not persisted).
const server = http.createServer(app)
const wss = new WebSocketServer({ server, path: '/ws' })

const fatalListenError = (err) => {
  const code = err?.code ? String(err.code) : ''
  if (code === 'EADDRINUSE') {
    console.error(`[save-server] ERROR: Port ${PORT} is already in use.`)
    console.error(`[save-server] Close the other server using that port, or change PORT in .env.`)
  } else {
    console.error('[save-server] ERROR:', err)
  }
  process.exit(1)
}

server.on('error', fatalListenError)
wss.on('error', fatalListenError)

let nextConnId = 1
/** @type {Map<any, {id:number, username:string, room:string, pos:{x:number,y:number,z:number,yaw:number}}>} */
const clients = new Map()

const MP_DEFAULT_ROOM = String(process.env.MP_DEFAULT_ROOM ?? 'default')

const normalizeRoom = (raw) => {
  const s = String(raw ?? '').trim()
  const cleaned = s.replace(/\s+/g, '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
  return cleaned
}

/** @type {Map<string, {edits:{x:number,y:number,z:number,t:number}[]}>} */
const roomState = new Map()

const getRoomState = (room) => {
  const key = normalizeRoom(room) || MP_DEFAULT_ROOM
  let st = roomState.get(key)
  if (!st) {
    st = { edits: [] }
    roomState.set(key, st)
  }
  return { key, st }
}

const safeJsonParse = (raw) => {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

const send = (ws, msg) => {
  if (!ws || ws.readyState !== 1) return
  try {
    ws.send(JSON.stringify(msg))
  } catch {
    // ignore
  }
}

const broadcast = (msg, exceptWs = null) => {
  for (const ws of clients.keys()) {
    if (exceptWs && ws === exceptWs) continue
    send(ws, msg)
  }
}

const broadcastRoom = (room, msg, exceptWs = null) => {
  for (const [ws, c] of clients.entries()) {
    if (c.room !== room) continue
    if (exceptWs && ws === exceptWs) continue
    send(ws, msg)
  }
}

const scrubUsername = (u) => cleanUsername(u) || 'player'

wss.on('connection', (ws, req) => {
  const id = nextConnId++
  const client = {
    id,
    username: 'player',
    room: MP_DEFAULT_ROOM,
    pos: { x: 0, y: 0, z: 0, yaw: 0 },
    lastChatAt: 0,
  }
  clients.set(ws, client)

  // If a token is provided as a query string, use it to label the player.
  // Also supports room selection: /ws?room=myroom
  try {
    const url = new URL(req.url, 'http://localhost')
    const room = normalizeRoom(url.searchParams.get('room'))
    if (room) client.room = room
    const token = url.searchParams.get('token')
    if (token) {
      const payload = jwt.verify(token, JWT_SECRET || 'dev-secret')
      if (payload?.username) client.username = scrubUsername(payload.username)
    }
  } catch {
    // ignore
  }

  const { key: roomKey, st } = getRoomState(client.room)
  client.room = roomKey

  // Initial payload
  send(ws, {
    type: 'init',
    you: { id: client.id, username: client.username },
    room: roomKey,
    players: Array.from(clients.values())
      .filter((c) => c.room === roomKey)
      .map((c) => ({ id: c.id, username: c.username, pos: c.pos })),
    edits: st.edits,
  })
  broadcastRoom(roomKey, { type: 'playerJoin', player: { id: client.id, username: client.username, pos: client.pos } }, ws)

  ws.on('message', (data) => {
    const text = typeof data === 'string' ? data : data?.toString?.('utf8')
    if (!text) return
    const msg = safeJsonParse(text)
    if (!msg || typeof msg !== 'object') return

    if (msg.type === 'hello') {
      // Optional login labeling.
      const username = scrubUsername(msg.username)
      client.username = username
      broadcastRoom(client.room, { type: 'playerMeta', id: client.id, username }, null)
      return
    }

    if (msg.type === 'pos') {
      const p = msg.pos
      if (!p || typeof p !== 'object') return
      const x = Number(p.x)
      const y = Number(p.y)
      const z = Number(p.z)
      const yaw = Number(p.yaw)
      if (![x, y, z, yaw].every((n) => Number.isFinite(n))) return
      client.pos = { x, y, z, yaw }
      // relay to others
      broadcastRoom(client.room, { type: 'pos', id: client.id, pos: client.pos }, ws)
      return
    }

    if (msg.type === 'shiftRequest') {
      const dx = Number(msg.dx)
      const dz = Number(msg.dz)
      if (![dx, dz].every((n) => Number.isInteger(n))) return
      if (dx === 0 && dz === 0) return
      if (Math.abs(dx) > MP_WORLD.shiftStep || Math.abs(dz) > MP_WORLD.shiftStep) return

      const { key: roomKey, st } = getRoomState(client.room)

      const wrapInt = (v, size) => ((v % size) + size) % size
      const wrapF = (v, size) => {
        let n = v
        while (n < 0) n += size
        while (n >= size) n -= size
        return n
      }

      // Apply shift to all connected player positions
      for (const c of clients.values()) {
        if (c.room !== roomKey) continue
        c.pos.x = wrapF(c.pos.x + dx, MP_WORLD.sizeX)
        c.pos.z = wrapF(c.pos.z + dz, MP_WORLD.sizeZ)
      }

      // Apply shift to the shared edit stream
      st.edits = st.edits.map((e) => ({
        x: wrapInt(e.x + dx, MP_WORLD.sizeX),
        y: e.y,
        z: wrapInt(e.z + dz, MP_WORLD.sizeZ),
        t: e.t,
      }))

      // Broadcast the shift to everyone (including requester)
      broadcastRoom(roomKey, { type: 'shift', dx, dz }, null)

      // Also broadcast updated positions so peers snap correctly
      for (const c of clients.values()) {
        if (c.room !== roomKey) continue
        broadcastRoom(roomKey, { type: 'pos', id: c.id, pos: c.pos }, null)
      }
      return
    }

    if (msg.type === 'edits') {
      const edits = msg.edits
      if (!Array.isArray(edits) || edits.length === 0) return
      const accepted = []
      for (const e of edits) {
        if (!e || typeof e !== 'object') continue
        const x = e.x
        const y = e.y
        const z = e.z
        const t = e.t
        if (![x, y, z, t].every((n) => Number.isInteger(n))) continue
        accepted.push({ x, y, z, t })
      }
      if (accepted.length === 0) return

      const { key: roomKey, st } = getRoomState(client.room)
      st.edits = st.edits.concat(accepted)
      // Prevent unbounded memory growth
      if (st.edits.length > 20000) st.edits = st.edits.slice(st.edits.length - 20000)

      broadcastRoom(roomKey, { type: 'edits', edits: accepted }, ws)
      return
    }

    if (msg.type === 'chat') {
      const now = Date.now()
      if (now - Number(client.lastChatAt ?? 0) < 200) return
      client.lastChatAt = now

      const text = String(msg.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
      if (!text) return
      broadcastRoom(client.room, { type: 'chat', id: client.id, username: client.username, text, at: now }, ws)
      return
    }
  })

  ws.on('close', () => {
    clients.delete(ws)
    broadcastRoom(client.room, { type: 'playerLeave', id: client.id }, null)

    const stillUsed = Array.from(clients.values()).some((c) => c.room === client.room)
    if (!stillUsed) roomState.delete(client.room)
  })
})

setInterval(() => {
  // Basic keepalive + cleanup
  for (const [ws, c] of clients.entries()) {
    if (ws.readyState !== 1) {
      clients.delete(ws)
      broadcastRoom(c.room, { type: 'playerLeave', id: c.id }, null)
      const stillUsed = Array.from(clients.values()).some((cc) => cc.room === c.room)
      if (!stillUsed) roomState.delete(c.room)
    } else {
      try {
        ws.ping()
      } catch {
        // ignore
      }
    }
  }
}, 15000)

// If a production build exists, serve it (so one server can host the game + saves).
// Run: npm run build ; npm run server
try {
  // express.static will throw if path is invalid in some environments
  app.use(express.static(DIST_DIR))
} catch {
  // ignore
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true })
})

const cleanUsername = (raw) => {
  const s = String(raw ?? '').trim()
  const cleaned = s.replace(/\s+/g, '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
  return cleaned
}

const cleanSlot = (raw) => {
  const s = String(raw ?? '').trim()
  const cleaned = s.replace(/\s+/g, '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
  return cleaned
}

const authRequired = (req, res, next) => {
  const header = String(req.headers.authorization ?? '')
  const m = header.match(/^Bearer\s+(.+)$/i)
  if (!m) return res.status(401).json({ error: 'Missing token' })
  try {
    const payload = jwt.verify(m[1], JWT_SECRET || 'dev-secret')
    req.user = payload
    next()
  } catch {
    res.status(401).json({ error: 'Invalid token' })
  }
}

app.post('/api/auth/register', async (req, res) => {
  const username = cleanUsername(req.body?.username)
  const password = String(req.body?.password ?? '')
  if (!username) return res.status(400).json({ error: 'Invalid username' })
  if (password.length < 4) return res.status(400).json({ error: 'Password too short' })

  try {
    const passwordHash = await bcrypt.hash(password, 10)
    const [result] = await pool.execute(
      'INSERT INTO users (username, password_hash) VALUES (?, ?)',
      [username, passwordHash]
    )

    const userId = result.insertId
    const token = jwt.sign({ id: userId, username }, JWT_SECRET || 'dev-secret', { expiresIn: '30d' })
    res.json({ ok: true, token, username })
  } catch (e) {
    const code = e?.code ? String(e.code) : ''
    const msg = e?.message ? String(e.message) : String(e)
    console.warn(`[save-server] register failed${code ? ` (${code})` : ''}: ${msg}`)
    if (e && e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Username already taken' })
    if (e && e.code === 'ER_NO_SUCH_TABLE') return res.status(500).json({ error: 'Database not initialized (missing tables).' })
    if (e && e.code === 'ER_BAD_DB_ERROR') return res.status(500).json({ error: 'Database not found. Check MYSQL_DATABASE.' })
    if (e && e.code === 'ER_ACCESS_DENIED_ERROR') return res.status(500).json({ error: 'MySQL access denied. Check MYSQL_USER/MYSQL_PASSWORD.' })
    if (e && e.code === 'ER_DBACCESS_DENIED_ERROR') return res.status(500).json({ error: 'MySQL DB access denied. Check privileges for MYSQL_DATABASE.' })
    if (e && e.code === 'ER_TABLEACCESS_DENIED_ERROR') return res.status(500).json({ error: 'MySQL table access denied. Check user privileges.' })
    if (e && e.code === 'ER_BAD_FIELD_ERROR') return res.status(500).json({ error: 'Database schema mismatch. Recreate the users table.' })
    if (e && (e.code === 'ECONNREFUSED' || e.code === 'ETIMEDOUT' || e.code === 'ENOTFOUND')) {
      return res.status(500).json({ error: 'Cannot connect to MySQL. Check MYSQL_HOST/MYSQL_PORT and that MySQL is running.' })
    }
    res.status(500).json({ error: `Register failed${code ? ` (${code})` : ''}` })
  }
})

app.post('/api/auth/login', async (req, res) => {
  const username = cleanUsername(req.body?.username)
  const password = String(req.body?.password ?? '')
  if (!username) return res.status(400).json({ error: 'Invalid username' })

  try {
    const [rows] = await pool.execute('SELECT id, password_hash FROM users WHERE username = ?', [username])
    const user = rows?.[0]
    if (!user) return res.status(401).json({ error: 'Invalid username or password' })

    const ok = await bcrypt.compare(password, user.password_hash)
    if (!ok) return res.status(401).json({ error: 'Invalid username or password' })

    const token = jwt.sign({ id: user.id, username }, JWT_SECRET || 'dev-secret', { expiresIn: '30d' })
    res.json({ ok: true, token, username })
  } catch {
    res.status(500).json({ error: 'Login failed' })
  }
})

app.get('/api/me', authRequired, async (req, res) => {
  res.json({ ok: true, user: { id: req.user.id, username: req.user.username } })
})

app.get('/api/saves', authRequired, async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT slot, updated_at FROM saves WHERE user_id = ? ORDER BY slot ASC', [req.user.id])
    const saves = (rows ?? []).map((r) => ({
      slot: cleanSlot(r.slot) || 'world1',
      savedAt: new Date(r.updated_at).getTime(),
    }))
    res.json({ ok: true, saves })
  } catch {
    res.status(500).json({ error: 'Failed to list saves' })
  }
})

app.get('/api/save', authRequired, async (req, res) => {
  const slot = cleanSlot(req.query?.slot) || 'world1'
  try {
    const [rows] = await pool.execute('SELECT edits, state, updated_at FROM saves WHERE user_id = ? AND slot = ?', [
      req.user.id,
      slot,
    ])
    const row = rows?.[0]
    if (!row) return res.status(404).json({ error: 'Not found' })

    const parseMaybeJson = (v) => {
      if (typeof v === 'string') {
        try {
          return JSON.parse(v)
        } catch {
          return null
        }
      }
      return v
    }

    const edits = parseMaybeJson(row.edits)
    const state = parseMaybeJson(row.state)
    if (!Array.isArray(edits) || !state || typeof state !== 'object') {
      return res.status(500).json({ error: 'Corrupt save data' })
    }

    res.json({ v: 1, slot, savedAt: new Date(row.updated_at).getTime(), edits, state })
  } catch {
    res.status(500).json({ error: 'Failed to load save' })
  }
})

app.post('/api/save', authRequired, async (req, res) => {
  const body = req.body
  if (!body || typeof body !== 'object') return res.status(400).json({ error: 'Invalid body' })
  const slot = cleanSlot(req.query?.slot ?? body.slot) || 'world1'
  const edits = body.edits
  const state = body.state
  if (!Array.isArray(edits)) return res.status(400).json({ error: 'Invalid edits' })
  if (!state || typeof state !== 'object') return res.status(400).json({ error: 'Invalid state' })

  try {
    await pool.execute(
      'INSERT INTO saves (user_id, slot, edits, state) VALUES (?, ?, CAST(? AS JSON), CAST(? AS JSON)) ON DUPLICATE KEY UPDATE edits = VALUES(edits), state = VALUES(state)',
      [req.user.id, slot, JSON.stringify(edits), JSON.stringify(state)]
    )
    res.json({ ok: true, slot })
  } catch {
    res.status(500).json({ error: 'Failed to write save' })
  }
})

app.delete('/api/save', authRequired, async (req, res) => {
  const slot = cleanSlot(req.query?.slot) || 'world1'
  try {
    await pool.execute('DELETE FROM saves WHERE user_id = ? AND slot = ?', [req.user.id, slot])
    res.json({ ok: true, slot })
  } catch {
    res.status(500).json({ error: 'Failed to delete save' })
  }
})

// SPA fallback when hosting the built client
app.get('*', async (req, res, next) => {
  if (req.path.startsWith('/api/')) return next()
  try {
    const indexPath = path.join(DIST_DIR, 'index.html')
    const fs = await import('node:fs/promises')
    const html = await fs.default.readFile(indexPath)
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.send(html)
  } catch {
    next()
  }
})

ensureSchema().finally(() => {
  server.listen(PORT, () => {
    console.log(`[save-server] listening on http://localhost:${PORT}`)
    console.log(
      `[save-server] mysql: ${process.env.MYSQL_HOST ?? 'localhost'}:${process.env.MYSQL_PORT ?? 3306}/${process.env.MYSQL_DATABASE ?? 'minecraft'}`
    )
  })
})
