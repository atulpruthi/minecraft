import './style.css'
import * as THREE from 'three'
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Sky } from 'three/examples/jsm/objects/Sky.js'

import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js'
import { BrightnessContrastShader } from 'three/examples/jsm/shaders/BrightnessContrastShader.js'
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js'

import { createAtlasTexture } from './voxel/atlas.js'
import {
  BLOCK,
  BLOCK_NAMES,
  CHUNK,
  WORLD,
  chunkCoord,
  chunkKey,
  inBounds,
  isCollidableType,
  worldToCell,
} from './voxel/constants.js'
import { buildChunkGeometry } from './voxel/mesher.js'
import { VoxelWorld, heightAt } from './voxel/world.js'
import { MobSystem } from './mobs/mobSystem.js'
import { ItemSystem } from './items/itemSystem.js'
import { AnimalChess } from './minigames/animalChess.js'
import { PlantSystem } from './plants/plantSystem.js'

const clamp01 = (n) => Math.max(0, Math.min(1, n))
const lerp = (a, b, t) => a + (b - a) * t
const lerpColor = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t)

const app = document.querySelector('#app')
app.innerHTML = `
  <div id="hud">
    <div id="title">Voxel Sandbox</div>
    <div id="help">Click to play • Arrows move • Space jump • Mouse1 break • Mouse2 place • 1-8 select • E eat • R reset • F5 view • C chess • Esc unlock</div>
    <button id="accountBtn" aria-label="Account" class="accountBtn">Account</button>
    <div id="auth" aria-label="Account" class="auth hidden"></div>
    <div id="brightness" aria-label="Brightness"></div>
    <div id="health" aria-label="Health"></div>
    <button id="eatBtn" aria-label="Eat" class="eatBtn">Eat Apple (E)</button>
    <div id="tracker" aria-label="Tracker"></div>
    <div id="status"></div>
    <div id="collection" aria-label="Collection"></div>
    <div id="crosshair" aria-hidden="true"></div>
  </div>
`

const statusEl = document.querySelector('#status')
const healthEl = document.querySelector('#health')
const collectionEl = document.querySelector('#collection')
const brightnessEl = document.querySelector('#brightness')
const authEl = document.querySelector('#auth')
const trackerEl = document.querySelector('#tracker')
const accountBtn = document.querySelector('#accountBtn')
const eatBtn = document.querySelector('#eatBtn')

const GAME_STATE_KEY = 'voxel_sandbox_state_v1'
const AUTH_TOKEN_KEY = 'voxel_auth_token_v1'
const AUTH_USERNAME_KEY = 'voxel_auth_username_v1'
const MP_ROOM_KEY = 'voxel_mp_room_v1'

const normalizeRoom = (raw) => {
  const s = String(raw ?? '').trim()
  const cleaned = s.replace(/\s+/g, '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
  return cleaned
}

const getMultiplayerRoom = () => {
  const roomFromUrl = normalizeRoom(new URLSearchParams(location.search).get('room'))
  if (roomFromUrl) {
    localStorage.setItem(MP_ROOM_KEY, roomFromUrl)
    return roomFromUrl
  }
  const stored = normalizeRoom(localStorage.getItem(MP_ROOM_KEY) ?? '')
  return stored || 'default'
}

const escapeHtml = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

let authToken = (localStorage.getItem(AUTH_TOKEN_KEY) ?? '').trim()
let authUsername = (localStorage.getItem(AUTH_USERNAME_KEY) ?? '').trim()
let authBusy = false
let authMsg = ''
let authMsgIsError = false

const setAuthStored = ({ token, username }) => {
  authToken = String(token ?? '').trim()
  authUsername = String(username ?? '').trim()
  if (authToken) localStorage.setItem(AUTH_TOKEN_KEY, authToken)
  else localStorage.removeItem(AUTH_TOKEN_KEY)

  if (authUsername) localStorage.setItem(AUTH_USERNAME_KEY, authUsername)
  else localStorage.removeItem(AUTH_USERNAME_KEY)
}

const clearAuthStored = () => {
  setAuthStored({ token: '', username: '' })
}

const showAuth = () => authEl.classList.remove('hidden')
const hideAuth = () => authEl.classList.add('hidden')

const toggleAuth = () => {
  renderAuthPanel()
  if (authEl.classList.contains('hidden')) showAuth()
  else hideAuth()
}

if (eatBtn) {
  eatBtn.addEventListener('click', (e) => {
    e.preventDefault()
    tryEatApple()
  })
}

// Allow reopening the auth panel (Register/Login) after playing offline.
accountBtn?.addEventListener('pointerdown', (e) => e.stopPropagation())
accountBtn?.addEventListener('click', (e) => {
  e.stopPropagation()
  toggleAuth()
})

window.addEventListener('keydown', (e) => {
  if (e.key === 'u' || e.key === 'U') {
    toggleAuth()
  }
})

const setAuthMessage = (msg, { error = false } = {}) => {
  authMsg = String(msg ?? '')
  authMsgIsError = !!error
  renderAuthPanel()
}

// ---- Multiplayer (WebSocket) ----
const MP = {
  ws: null,
  connected: false,
  yourId: null,
  room: getMultiplayerRoom(),
  peers: new Map(), // id -> { mesh, username }
  editQueue: [],
  editFlushTimer: null,
  lastPosSentAt: 0,
  lastShiftReqAt: 0,
}

const wsUrl = () => {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  // In dev, the API/save server is usually on 8787 while Vite is 5173/5174.
  const devPorts = new Set(['5173', '5174', '5175'])
  const port = !location.port || devPorts.has(location.port) ? '8787' : location.port

  const params = new URLSearchParams()
  if (MP.room) params.set('room', MP.room)
  if (authToken) params.set('token', authToken)
  const qs = params.toString()
  return `${proto}://${location.hostname}:${port}/ws${qs ? `?${qs}` : ''}`
}

const makeRemotePlayerMesh = (seed = 0) => {
  const group = new THREE.Group()
  const hue = (seed * 0.17) % 1
  const bodyMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(hue, 0.45, 0.55), roughness: 0.9 })
  const headMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL((hue + 0.04) % 1, 0.35, 0.72), roughness: 0.9 })

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.35), bodyMat)
  body.position.set(0, 1.0, 0)
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), headMat)
  head.position.set(0, 1.55, 0)
  group.add(body)
  group.add(head)

  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = false
    }
  })
  return group
}

const mpSend = (msg) => {
  try {
    if (!MP.ws || MP.ws.readyState !== WebSocket.OPEN) return
    MP.ws.send(JSON.stringify(msg))
  } catch {
    // ignore
  }
}

const mpQueueEdits = (editsToSend) => {
  if (!MP.connected) return
  if (!Array.isArray(editsToSend) || editsToSend.length === 0) return
  MP.editQueue.push(...editsToSend)

  if (MP.editFlushTimer) return
  MP.editFlushTimer = window.setTimeout(() => {
    MP.editFlushTimer = null
    if (!MP.connected || MP.editQueue.length === 0) return
    const batch = MP.editQueue.splice(0, MP.editQueue.length)
    mpSend({ type: 'edits', edits: batch })
  }, 60)
}

const applyEdits = (incomingEdits, { fromNetwork = false, rebuild = true } = {}) => {
  if (!Array.isArray(incomingEdits) || incomingEdits.length === 0) return

  /** @type {Set<string>} */
  const touched = new Set()
  /** @type {{x:number,y:number,z:number,t:number}[]} */
  const mpBulk = []

  for (const e of incomingEdits) {
    if (!e || typeof e !== 'object') continue
    const x = e.x
    const y = e.y
    const z = e.z
    const t = e.t
    if (![x, y, z, t].every((n) => Number.isInteger(n))) continue
    if (!inBounds(x, y, z)) continue

    world.set(x, y, z, t)
    world.applyEdit(edits, x, y, z, t)
    plants.onBlockSet(x, y, z, t)
    for (const ck of touchedChunksForBlock(x, y, z)) touched.add(ck)
  }

  if (rebuild) {
    for (const ck of touched) {
      const [cx, cy, cz] = ck.split(',').map((n) => Number(n))
      rebuildChunk(cx, cy, cz)
    }
  }

  if (!fromNetwork) {
    scheduleSave()
    mpQueueEdits(incomingEdits)
  }
}

const applyWorldShift = (dx, dz) => {
  if (!Number.isInteger(dx) || !Number.isInteger(dz)) return false
  if (dx === 0 && dz === 0) return true

  playerPos.x = wrapFloat(playerPos.x + dx, WORLD.sizeX)
  playerPos.z = wrapFloat(playerPos.z + dz, WORLD.sizeZ)

  world.shiftWrap(dx, dz)
  shiftEditsWrap(dx, dz)

  mobs.shiftWrap(dx, dz)
  items.shiftWrap(dx, dz)
  chess.shiftWrap(dx, dz)

  // Remote players
  for (const p of MP.peers.values()) {
    const m = p.mesh
    m.position.x = wrapFloat(m.position.x + dx, WORLD.sizeX)
    m.position.z = wrapFloat(m.position.z + dz, WORLD.sizeZ)
  }

  plants.scanWorld()
  rebuildAllChunks()

  hovered = null
  selection.visible = false
  return true
}

const maybeRequestWorldShift = () => {
  const margin = 10
  const step = CHUNK.size
  let dx = 0
  let dz = 0

  if (playerPos.x < margin) dx = step
  else if (playerPos.x > WORLD.sizeX - margin) dx = -step

  if (playerPos.z < margin) dz = step
  else if (playerPos.z > WORLD.sizeZ - margin) dz = -step

  if (dx === 0 && dz === 0) return false
  if (!MP.connected) return false

  const now = performance.now()
  if (now - MP.lastShiftReqAt < 180) return true
  MP.lastShiftReqAt = now
  mpSend({ type: 'shiftRequest', dx, dz })
  return true
}

const setPeer = (id, { username, pos }) => {
  if (id === MP.yourId) return
  const existing = MP.peers.get(id)
  if (!existing) {
    const mesh = makeRemotePlayerMesh(id)
    mesh.position.set(pos?.x ?? 0, pos?.y ?? 0, pos?.z ?? 0)
    scene.add(mesh)
    MP.peers.set(id, { mesh, username: username || 'player' })
  } else {
    if (username) existing.username = username
  }
}

const removePeer = (id) => {
  const p = MP.peers.get(id)
  if (!p) return
  scene.remove(p.mesh)
  MP.peers.delete(id)
}

const connectMultiplayer = () => {
  if (MP.ws && (MP.ws.readyState === WebSocket.OPEN || MP.ws.readyState === WebSocket.CONNECTING)) return

  try {
    MP.ws = new WebSocket(wsUrl())
  } catch {
    MP.ws = null
    MP.connected = false
    return
  }

  MP.ws.addEventListener('open', () => {
    MP.connected = true
    mpSend({ type: 'hello', username: authUsername || 'player', room: MP.room })
  })

  MP.ws.addEventListener('close', () => {
    MP.connected = false
    MP.yourId = null
    for (const id of MP.peers.keys()) removePeer(id)
    // retry after a short delay
    window.setTimeout(() => connectMultiplayer(), 1200)
  })

  MP.ws.addEventListener('message', (ev) => {
    let msg
    try {
      msg = JSON.parse(ev.data)
    } catch {
      return
    }
    if (!msg || typeof msg !== 'object') return

    if (msg.type === 'init') {
      MP.yourId = msg.you?.id ?? null
      if (msg.room) MP.room = normalizeRoom(msg.room) || MP.room
      if (Array.isArray(msg.players)) {
        for (const pl of msg.players) {
          if (!pl || typeof pl !== 'object') continue
          setPeer(pl.id, { username: pl.username, pos: pl.pos })
        }
      }
      if (Array.isArray(msg.edits)) {
        // Multiplayer uses a shared in-memory world on the server.
        // Reset local world to the deterministic base before applying shared edits.
        edits = []
        world.generate()
        plants.scanWorld()
        rebuildAllChunks()

        if (msg.edits.length) applyEdits(msg.edits, { fromNetwork: true, rebuild: true })
      }
      return
    }

    if (msg.type === 'playerJoin') {
      const pl = msg.player
      if (pl && typeof pl === 'object') setPeer(pl.id, { username: pl.username, pos: pl.pos })
      return
    }

    if (msg.type === 'playerLeave') {
      removePeer(msg.id)
      return
    }

    if (msg.type === 'playerMeta') {
      const p = MP.peers.get(msg.id)
      if (p && msg.username) p.username = msg.username
      return
    }

    if (msg.type === 'pos') {
      const id = msg.id
      if (id === MP.yourId) return
      const p = MP.peers.get(id)
      const pos = msg.pos
      if (!p || !pos) return
      if (![pos.x, pos.y, pos.z].every((n) => Number.isFinite(Number(n)))) return
      p.mesh.position.set(Number(pos.x), Number(pos.y), Number(pos.z))
      if (Number.isFinite(Number(pos.yaw))) p.mesh.rotation.y = Number(pos.yaw)
      return
    }

    if (msg.type === 'shift') {
      const dx = Number(msg.dx)
      const dz = Number(msg.dz)
      if (![dx, dz].every((n) => Number.isInteger(n))) return
      applyWorldShift(dx, dz)
      return
    }

    if (msg.type === 'edits') {
      if (Array.isArray(msg.edits)) applyEdits(msg.edits, { fromNetwork: true, rebuild: true })
      return
    }
  })
}

const apiFetch = async (url, options = {}) => {
  const headers = new Headers(options.headers ?? {})
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`)
  return fetch(url, { ...options, headers })
}

const authRequest = async (path, body) => {
  authBusy = true
  renderAuthPanel()
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

    const data = await res.json().catch(() => null)
    if (!res.ok) {
      const msg = data?.error || `Request failed (${res.status})`
      throw new Error(msg)
    }
    return data
  } finally {
    authBusy = false
    renderAuthPanel()
  }
}

const validateToken = async () => {
  if (!authToken) return false
  try {
    const res = await apiFetch('/api/me')
    if (!res.ok) throw new Error('Not logged in')
    const data = await res.json().catch(() => null)
    const username = data?.user?.username
    if (username) setAuthStored({ token: authToken, username })
    return true
  } catch {
    clearAuthStored()
    return false
  }
}

const renderAuthPanel = () => {
  // Prevent clicks inside the panel from locking pointer.
  authEl.onpointerdown = (e) => e.stopPropagation()
  authEl.onclick = (e) => e.stopPropagation()

  const busyAttr = authBusy ? 'disabled' : ''
  const msg = authMsg ? escapeHtml(authMsg) : ''
  const msgClass = authMsgIsError ? 'msg error' : 'msg'

  if (authToken) {
    authEl.innerHTML = `
      <h3>Account</h3>
      <div class="msg">Signed in as <b>${escapeHtml(authUsername || 'user')}</b></div>
      <div class="row">
        <button id="auth-save" ${busyAttr}>Save now</button>
        <button id="auth-logout" ${busyAttr}>Logout</button>
      </div>
      ${authMsg ? `<div class="${msgClass}">${msg}</div>` : ''}
    `

    authEl.querySelector('#auth-save')?.addEventListener('click', async () => {
      setAuthMessage('Saving…')
      await pushServerSave()
      setAuthMessage('Saved.', { error: false })
      window.setTimeout(() => setAuthMessage(''), 1200)
    })
    authEl.querySelector('#auth-logout')?.addEventListener('click', () => {
      clearAuthStored()
      // Full refresh ensures all client state (auth headers, MP identity, save timers) resets cleanly.
      window.setTimeout(() => window.location.reload(), 50)
    })
    return
  }

  authEl.innerHTML = `
    <h3>Account</h3>
    <div class="msg">Log in to save to the server (MySQL).</div>
    <div class="row">
      <input id="auth-username" placeholder="Username" autocomplete="username" value="${escapeHtml(authUsername)}" ${busyAttr} />
    </div>
    <div class="row">
      <input id="auth-password" placeholder="Password" autocomplete="current-password" type="password" ${busyAttr} />
    </div>
    <div class="row">
      <button id="auth-login" ${busyAttr}>Login</button>
      <button id="auth-register" ${busyAttr}>Register</button>
    </div>
    <div class="row">
      <button id="auth-offline" ${busyAttr}>Play offline</button>
    </div>
    ${authMsg ? `<div class="${msgClass}">${msg}</div>` : ''}
  `

  const usernameEl = authEl.querySelector('#auth-username')
  const passwordEl = authEl.querySelector('#auth-password')
  const loginBtn = authEl.querySelector('#auth-login')
  const registerBtn = authEl.querySelector('#auth-register')
  const offlineBtn = authEl.querySelector('#auth-offline')

  const getCreds = () => {
    const username = String(usernameEl?.value ?? '').trim()
    const password = String(passwordEl?.value ?? '')
    return { username, password }
  }

  const onAuthSuccess = async ({ token, username }) => {
    setAuthStored({ token, username })
    setAuthMessage('Logged in. Syncing…')
    hideAuth()
    const loaded = await loadServerSave()
    if (!loaded) {
      await pushServerSave()
      setAuthMessage('Uploaded local world to server.')
    } else {
      setAuthMessage('Loaded server save.')
    }
    window.setTimeout(() => setAuthMessage(''), 1400)
  }

  const doLogin = async () => {
    const { username, password } = getCreds()
    if (!username) return setAuthMessage('Enter a username.', { error: true })
    if (!password) return setAuthMessage('Enter a password.', { error: true })
    try {
      const data = await authRequest('/api/auth/login', { username, password })
      await onAuthSuccess(data)
    } catch (e) {
      setAuthMessage(e?.message || 'Login failed.', { error: true })
      showAuth()
    }
  }

  const doRegister = async () => {
    const { username, password } = getCreds()
    if (!username) return setAuthMessage('Enter a username.', { error: true })
    if (!password) return setAuthMessage('Enter a password.', { error: true })
    try {
      const data = await authRequest('/api/auth/register', { username, password })
      await onAuthSuccess(data)
    } catch (e) {
      setAuthMessage(e?.message || 'Register failed.', { error: true })
      showAuth()
    }
  }

  loginBtn?.addEventListener('click', doLogin)
  registerBtn?.addEventListener('click', doRegister)
  offlineBtn?.addEventListener('click', () => {
    setAuthMessage('Playing offline. Your progress stays in this browser.', { error: false })
    hideAuth()
  })
  passwordEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') doLogin()
  })
}

// Render immediately (then refine after token validation in start())
renderAuthPanel()
if (!authToken) showAuth()

const SETTINGS = {
  brightness: (() => {
    const v = Number(localStorage.getItem('brightness') ?? '1')
    return Number.isFinite(v) ? Math.max(0.6, Math.min(1.6, v)) : 1
  })(),
}

const updateBrightnessUI = () => {
  brightnessEl.textContent = `Brightness: ${SETTINGS.brightness.toFixed(2)}  (-/=/[/])`
}
updateBrightnessUI()

// ---- Three.js setup ----
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x87ceeb)
scene.fog = new THREE.Fog(0x87ceeb, 24, 110)

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 250)
camera.position.set(0, 1.7, 0)

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
renderer.physicallyCorrectLights = true
app.appendChild(renderer.domElement)

// Post-processing (more depth + realism)
const composer = new EffectComposer(renderer)
composer.setPixelRatio(renderer.getPixelRatio())
const renderPass = new RenderPass(scene, camera)
composer.addPass(renderPass)

const ssaoPass = new SSAOPass(scene, camera, window.innerWidth, window.innerHeight)
ssaoPass.kernelRadius = 12
ssaoPass.minDistance = 0.004
ssaoPass.maxDistance = 0.22
composer.addPass(ssaoPass)

const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.14, 0.7, 0.95)
composer.addPass(bloomPass)

// Anti-aliasing (better than FXAA)
const smaaPass = new SMAAPass(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio())
composer.addPass(smaaPass)

// Subtle color grading
const gradePass = new ShaderPass(BrightnessContrastShader)
gradePass.material.uniforms.brightness.value = 0.02
gradePass.material.uniforms.contrast.value = 0.10
composer.addPass(gradePass)

// Subtle vignette to add depth
const vignettePass = new ShaderPass(VignetteShader)
vignettePass.material.uniforms.offset.value = 1.0
vignettePass.material.uniforms.darkness.value = 1.12
composer.addPass(vignettePass)

// Physical sky
const sky = new Sky()
sky.scale.setScalar(450000)
scene.add(sky)

// Sky defaults (tuned later in updateDayNight)
sky.material.uniforms.turbidity.value = 8
sky.material.uniforms.rayleigh.value = 2.4
sky.material.uniforms.mieCoefficient.value = 0.005
sky.material.uniforms.mieDirectionalG.value = 0.8

// Subtle environment lighting for PBR materials
const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture

const ambient = new THREE.AmbientLight(0xffffff, 0.45)
scene.add(ambient)

const sun = new THREE.DirectionalLight(0xffffff, 0.9)
sun.position.set(40, 70, 15)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.bias = -0.0002
sun.shadow.normalBias = 0.02
sun.shadow.radius = 2.5
// Shadow camera bounds (keep it reasonably tight for quality)
sun.shadow.camera.left = -60
sun.shadow.camera.right = 60
sun.shadow.camera.top = 60
sun.shadow.camera.bottom = -60
sun.shadow.camera.near = 1
sun.shadow.camera.far = 180
scene.add(sun)

const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x3b2f24, 0.35)
scene.add(hemi)

// Visible sun disc
const sunDisc = (() => {
  const geo = new THREE.SphereGeometry(2.6, 18, 18)
  const mat = new THREE.MeshBasicMaterial({ color: 0xfff1cc })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  scene.add(mesh)
  return mesh
})()

// Stars (visible at night)
const stars = (() => {
  const count = 900
  const positions = new Float32Array(count * 3)
  const radius = 140
  for (let i = 0; i < count; i++) {
    // Upper hemisphere
    const u = Math.random()
    const v = Math.random()
    const theta = u * Math.PI * 2
    const phi = v * (Math.PI / 2)
    const r = radius + Math.random() * 30
    const x = r * Math.cos(theta) * Math.cos(phi)
    const y = r * Math.sin(phi) + 10
    const z = r * Math.sin(theta) * Math.cos(phi)
    positions[i * 3 + 0] = x
    positions[i * 3 + 1] = y
    positions[i * 3 + 2] = z
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const m = new THREE.PointsMaterial({ color: 0xffffff, size: 0.7, sizeAttenuation: true, transparent: true, opacity: 0 })
  const pts = new THREE.Points(g, m)
  pts.frustumCulled = false
  scene.add(pts)
  return pts
})()

// Day/night cycle settings
const DAY = {
  secondsPerDay: 240, // 4 minutes per full cycle
  time: 0.18, // start morning-ish
}

const updateDayNight = (dt) => {
  DAY.time = (DAY.time + dt / DAY.secondsPerDay) % 1

  // sunAngle: -pi/2 sunrise, 0 noon, pi/2 sunset, pi midnight
  const sunAngle = DAY.time * Math.PI * 2 - Math.PI / 2
  const sunHeight = Math.sin(sunAngle) // -1..1
  const dayFactor = clamp01(sunHeight * 0.85 + 0.15) // 0 night..1 day
  const nightFactor = 1 - dayFactor

  // Move sun in a simple arc
  const sunRadius = 90
  sun.position.set(Math.cos(sunAngle) * sunRadius, 35 + sunHeight * 55, Math.sin(sunAngle) * sunRadius)

  // Update physical sky scattering + sun position
  const sunDir = sun.position.clone().normalize()
  sky.material.uniforms.sunPosition.value.copy(sunDir.multiplyScalar(10000))

  // Scattering: clearer at midday, heavier at dawn/dusk
  const dusk = clamp01((0.28 - Math.abs(sunHeight)) / 0.28)
  sky.material.uniforms.turbidity.value = lerp(6.5, 11.5, dusk)
  sky.material.uniforms.rayleigh.value = lerp(3.0, 1.7, dusk)
  sky.material.uniforms.mieCoefficient.value = lerp(0.0035, 0.008, dusk)
  sky.material.uniforms.mieDirectionalG.value = 0.8

  // Place sun disc a bit farther in the same direction
  sunDisc.position.copy(sun.position).normalize().multiplyScalar(135)
  sunDisc.position.y = Math.max(sunDisc.position.y, 6)
  sunDisc.visible = sunHeight > -0.05

  // Lighting intensities
  sun.intensity = lerp(0.0, 1.25, Math.pow(dayFactor, 1.15))
  ambient.intensity = lerp(0.04, 0.32, dayFactor)
  hemi.intensity = lerp(0.06, 0.40, dayFactor)

  // Warmer at sunrise/sunset
  const warmT = clamp01((0.35 - sunHeight) / 0.55) * clamp01((sunHeight + 0.25) / 0.55)
  sun.color.copy(lerpColor(0xffffff, 0xffc08a, dusk * 0.9 + warmT * 0.6))
  hemi.color.copy(lerpColor(0xcfe8ff, 0xffd7b0, dusk * 0.55))
  hemi.groundColor.copy(lerpColor(0x3b2f24, 0x241a12, nightFactor))

  // Exposure: slightly higher at night, slightly lower at noon
  renderer.toneMappingExposure = lerp(1.12, 0.98, dayFactor)

  // Sky + fog colors
  const daySky = 0x87ceeb
  const duskSky = 0x2b2a66
  const nightSky = 0x060712

  // Blend: day -> dusk -> night
  const duskT = clamp01((nightFactor - 0.25) / 0.55)
  const skyCol = lerpColor(daySky, duskSky, duskT)
  skyCol.lerp(new THREE.Color(nightSky), clamp01((nightFactor - 0.65) / 0.35))
  scene.background = skyCol
  scene.fog.color.copy(skyCol)

  // Fog distance at night slightly closer
  scene.fog.near = lerp(18, 26, dayFactor)
  scene.fog.far = lerp(85, 125, dayFactor)

  // Stars
  stars.material.opacity = Math.pow(nightFactor, 1.6) * 0.95

  return { dayFactor, nightFactor, sunHeight }
}

// ---- Controls (pointer lock FPS) ----
const controls = new PointerLockControls(camera, renderer.domElement)
scene.add(controls.object)

const hudHelp = document.querySelector('#help')
renderer.domElement.addEventListener('click', () => controls.lock())
controls.addEventListener('lock', () => {
  hudHelp.textContent =
    'Arrows move • Space jump • Mouse1 hit/break • Mouse2 place/hold-build • 1-8 select • E eat • T tree • L village • P apple • C chess • V auto chess • B reset chess • F5 view • -/= brightness • Zombies burn in daylight • Esc unlock'
})
controls.addEventListener('unlock', () => {
  hudHelp.textContent = 'Click to play • Arrows move • Space jump • Mouse1 break • Mouse2 place • 1-8 select • E eat • C chess • Esc unlock'
})

// ---- World + chunk meshes ----
const world = new VoxelWorld()
world.generate()

/** @type {{x:number,y:number,z:number,t:number}[]} */
let edits = world.loadEdits()

const { texture: atlasTexture, uvFor } = createAtlasTexture({ tileSize: 128 })
atlasTexture.anisotropy = renderer.capabilities.getMaxAnisotropy()

const SELECTABLE_TYPES = [
  BLOCK.Grass,
  BLOCK.Dirt,
  BLOCK.Stone,
  BLOCK.Wood,
  BLOCK.Leaves,
  BLOCK.Sand,
  BLOCK.Brick,
  BLOCK.Rose,
]

const blockIconCache = new Map()
const makeIconFromAtlas = (blockType) => {
  const atlasCanvas = atlasTexture?.image
  if (!atlasCanvas) return null

  let uv
  try {
    uv = uvFor(blockType, 'top')
  } catch {
    return null
  }
  if (!uv || uv.length !== 4) return null

  const u0 = uv[0]
  const v0 = uv[1]
  const u1 = uv[2]
  const v1 = uv[3]
  const uMin = Math.min(u0, u1)
  const vMin = Math.min(v0, v1)
  const uMax = Math.max(u0, u1)
  const vMax = Math.max(v0, v1)

  const sx = Math.floor(uMin * atlasCanvas.width)
  const sy = Math.floor(vMin * atlasCanvas.height)
  const sw = Math.max(1, Math.floor((uMax - uMin) * atlasCanvas.width))
  const sh = Math.max(1, Math.floor((vMax - vMin) * atlasCanvas.height))

  const icon = document.createElement('canvas')
  icon.width = 32
  icon.height = 32
  const ctx = icon.getContext('2d')
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(atlasCanvas, sx, sy, sw, sh, 0, 0, 32, 32)
  return icon.toDataURL('image/png')
}

const getBlockIconDataUrl = (blockType) => {
  if (blockIconCache.has(blockType)) return blockIconCache.get(blockType)

  let url = null
  if (blockType === BLOCK.Rose) {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <rect x="1" y="1" width="30" height="30" rx="8" fill="#1b5e20"/>
        <circle cx="16" cy="14" r="8" fill="#c62828"/>
        <circle cx="13" cy="12" r="3" fill="#ff6f60" opacity="0.75"/>
        <rect x="15" y="18" width="2" height="10" rx="1" fill="#2e7d32"/>
      </svg>
    `.trim()
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  } else {
    url = makeIconFromAtlas(blockType)
  }

  blockIconCache.set(blockType, url)
  return url
}

const chunkMaterial = new THREE.MeshStandardMaterial({
  map: atlasTexture,
  vertexColors: true,
  roughness: 0.92,
  metalness: 0.0,
})
chunkMaterial.envMapIntensity = 0.25

// ---- Mobs ----
const mobs = new MobSystem({ world, scene })

// ---- Items ----
const items = new ItemSystem({ world, scene })

// ---- Animal Chess (minigame) ----
const chess = new AnimalChess({ scene })

// ---- Plants (roses) ----
const plants = new PlantSystem({ world, scene })

/** @type {Map<string, THREE.Mesh>} */
const chunkMeshes = new Map()

const chunkCounts = {
  x: Math.ceil(WORLD.sizeX / CHUNK.size),
  y: Math.ceil(WORLD.sizeY / CHUNK.size),
  z: Math.ceil(WORLD.sizeZ / CHUNK.size),
}

const rebuildChunk = (cx, cy, cz) => {
  if (cx < 0 || cy < 0 || cz < 0 || cx >= chunkCounts.x || cy >= chunkCounts.y || cz >= chunkCounts.z) return
  const key = chunkKey(cx, cy, cz)
  const geom = buildChunkGeometry(world, cx, cy, cz, uvFor)
  const hasVerts = geom.getAttribute('position').count > 0

  const existing = chunkMeshes.get(key)
  if (!hasVerts) {
    geom.dispose()
    if (existing) {
      scene.remove(existing)
      existing.geometry.dispose()
      chunkMeshes.delete(key)
    }
    return
  }

  if (existing) {
    existing.geometry.dispose()
    existing.geometry = geom
    return
  }

  const mesh = new THREE.Mesh(geom, chunkMaterial)
  mesh.castShadow = true
  mesh.receiveShadow = true
  chunkMeshes.set(key, mesh)
  scene.add(mesh)
}

const rebuildAllChunks = () => {
  for (const mesh of chunkMeshes.values()) {
    scene.remove(mesh)
    mesh.geometry.dispose()
  }
  chunkMeshes.clear()

  for (let cx = 0; cx < chunkCounts.x; cx++) {
    for (let cy = 0; cy < chunkCounts.y; cy++) {
      for (let cz = 0; cz < chunkCounts.z; cz++) {
        rebuildChunk(cx, cy, cz)
      }
    }
  }
}

const touchedChunksForBlock = (x, y, z) => {
  const cx = chunkCoord(x)
  const cy = chunkCoord(y)
  const cz = chunkCoord(z)
  const keys = new Set([chunkKey(cx, cy, cz)])

  const lx = x - cx * CHUNK.size
  const ly = y - cy * CHUNK.size
  const lz = z - cz * CHUNK.size

  if (lx === 0) keys.add(chunkKey(cx - 1, cy, cz))
  if (lx === CHUNK.size - 1) keys.add(chunkKey(cx + 1, cy, cz))
  if (ly === 0) keys.add(chunkKey(cx, cy - 1, cz))
  if (ly === CHUNK.size - 1) keys.add(chunkKey(cx, cy + 1, cz))
  if (lz === 0) keys.add(chunkKey(cx, cy, cz - 1))
  if (lz === CHUNK.size - 1) keys.add(chunkKey(cx, cy, cz + 1))

  return Array.from(keys)
}

// Selection outline
const selection = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02)),
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 })
)
selection.visible = false
scene.add(selection)

// ---- Gameplay state ----
let selectedType = BLOCK.Grass
const raycaster = new THREE.Raycaster()
const center = new THREE.Vector2(0, 0)
/** @type {{ x: number, y: number, z: number, normal: THREE.Vector3 } | null} */
let hovered = null

const isBlock = (x, y, z) => world.get(x, y, z) !== 0
const isSolid = (x, y, z) => isCollidableType(world.get(x, y, z))

const wrapFloat = (v, size) => {
  let n = v
  while (n < 0) n += size
  while (n >= size) n -= size
  return n
}

const wrapInt = (v, size) => {
  const n = Math.trunc(v)
  return ((n % size) + size) % size
}

const shiftEditsWrap = (dx, dz) => {
  if (!Number.isInteger(dx) || !Number.isInteger(dz)) return
  if (dx === 0 && dz === 0) return
  const sX = WORLD.sizeX
  const sZ = WORLD.sizeZ

  // Dedup by final position so we don't accumulate duplicates.
  const m = new Map()
  for (const e of edits) {
    if (!e || typeof e !== 'object') continue
    const x = wrapInt(e.x + dx, sX)
    const z = wrapInt(e.z + dz, sZ)
    const y = e.y
    const t = e.t
    m.set(`${x},${y},${z}`, { x, y, z, t })
  }
  edits = Array.from(m.values())
}

const maybeShiftWorldWithPlayer = () => {
  // Keep the player away from the world edge by shifting the whole world
  // (player, blocks, mobs/items/chess) together.
  const margin = 10
  const step = CHUNK.size
  let dx = 0
  let dz = 0

  if (playerPos.x < margin) dx = step
  else if (playerPos.x > WORLD.sizeX - margin) dx = -step

  if (playerPos.z < margin) dz = step
  else if (playerPos.z > WORLD.sizeZ - margin) dz = -step

  if (dx === 0 && dz === 0) return false

  // Shift player
  playerPos.x = wrapFloat(playerPos.x + dx, WORLD.sizeX)
  playerPos.z = wrapFloat(playerPos.z + dz, WORLD.sizeZ)

  // Shift voxel world + edit list
  world.shiftWrap(dx, dz)
  shiftEditsWrap(dx, dz)

  // Shift dynamic objects
  mobs.shiftWrap(dx, dz)
  items.shiftWrap(dx, dz)
  chess.shiftWrap(dx, dz)

  // Rebuild visuals that are baked into geometry / cached objects
  plants.scanWorld()
  rebuildAllChunks()

  hovered = null
  selection.visible = false

  return true
}

const player = {
  radius: 0.35,
  height: 1.7,
  velocity: new THREE.Vector3(0, 0, 0),
  onGround: false,
}

const eyeHeight = 1.62
const playerPos = new THREE.Vector3(0, 0, 0) // feet position
let thirdPerson = true

const playerStats = {
  hp: 20,
  maxHp: 20,
  hitCooldown: 0,
  apples: 0,
  eatCooldown: 0,
}

const APPLE_HEAL = 4

const canEatApple = () => playerStats.apples > 0 && playerStats.hp < playerStats.maxHp && playerStats.eatCooldown <= 0

const tryEatApple = () => {
  if (!canEatApple()) return false

  playerStats.apples -= 1
  playerStats.hp = Math.min(playerStats.maxHp, playerStats.hp + APPLE_HEAL)
  playerStats.eatCooldown = 0.55
  saveGameState(true)
  return true
}

// Visible character (Steve-like blocky model)
const playerVisual = (() => {
  const group = new THREE.Group()

  const mats = {
    skin: new THREE.MeshStandardMaterial({ color: 0xd9b38c, roughness: 0.9, metalness: 0.0 }),
    hair: new THREE.MeshStandardMaterial({ color: 0x2b1b12, roughness: 0.95, metalness: 0.0 }),
    shirt: new THREE.MeshStandardMaterial({ color: 0x2f7ad8, roughness: 0.92, metalness: 0.0 }),
    pants: new THREE.MeshStandardMaterial({ color: 0x2b3c9d, roughness: 0.92, metalness: 0.0 }),
    shoes: new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.98, metalness: 0.0 }),
    eyeWhite: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.0,
      emissive: 0x080808,
      emissiveIntensity: 0.35,
    }),
    pupil: new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.9, metalness: 0.0 }),
  }
  for (const m of Object.values(mats)) m.envMapIntensity = 0.25

  const box = (w, h, d, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    mesh.castShadow = true
    mesh.receiveShadow = false
    return mesh
  }

  // Fit to our player.height (1.7)
  const headS = 0.45
  const bodyW = 0.45
  const bodyH = 0.65
  const bodyD = 0.22
  const armW = 0.16
  const armH = 0.57
  const armD = 0.16
  const legW = 0.18
  const legH = 0.57
  const legD = 0.18

  const halfH = player.height / 2
  const neckGap = 0.03

  const headCenterY = halfH - headS / 2
  const headBottomY = headCenterY - headS / 2
  const bodyCenterY = headBottomY - neckGap - bodyH / 2
  const bodyBottomY = bodyCenterY - bodyH / 2

  const shoulderY = bodyCenterY + bodyH / 2 - 0.04
  const hipY = bodyBottomY + 0.02

  // Head
  const head = box(headS, headS, headS, mats.skin)
  head.position.set(0, headCenterY, 0)
  group.add(head)

  // Eyes (Minecraft-style, on the -Z face)
  {
    const eyeW = headS * 0.14
    const eyeH = headS * 0.11
    const eyeD = 0.02
    const pupilW = eyeW * 0.45
    const pupilH = eyeH * 0.75
    const pupilD = eyeD + 0.003

    const eyeX = headS * 0.16
    const eyeY = headS * 0.06
    const eyeZ = -headS / 2 - eyeD / 2 - 0.001

    const leftEye = box(eyeW, eyeH, eyeD, mats.eyeWhite)
    leftEye.position.set(-eyeX, eyeY, eyeZ)
    const leftPupil = box(pupilW, pupilH, pupilD, mats.pupil)
    leftPupil.position.set(eyeW * 0.12, 0, 0.002)
    leftEye.add(leftPupil)

    const rightEye = box(eyeW, eyeH, eyeD, mats.eyeWhite)
    rightEye.position.set(eyeX, eyeY, eyeZ)
    const rightPupil = box(pupilW, pupilH, pupilD, mats.pupil)
    rightPupil.position.set(eyeW * 0.12, 0, 0.002)
    rightEye.add(rightPupil)

    head.add(leftEye)
    head.add(rightEye)
  }

  // Hair cap (simple top/upper wrap)
  const hair = box(headS * 1.01, headS * 0.58, headS * 1.01, mats.hair)
  hair.position.set(0, headCenterY + headS * 0.21, 0)
  group.add(hair)

  // Body
  const body = box(bodyW, bodyH, bodyD, mats.shirt)
  body.position.set(0, bodyCenterY, 0)
  group.add(body)

  // Arm pivots (rotate at shoulder)
  const armOffsetX = bodyW / 2 + armW / 2 + 0.02
  const leftArmPivot = new THREE.Group()
  leftArmPivot.position.set(-armOffsetX, shoulderY, 0)
  const leftArm = box(armW, armH, armD, mats.shirt)
  leftArm.position.set(0, -armH / 2, 0)
  leftArmPivot.add(leftArm)
  group.add(leftArmPivot)

  const rightArmPivot = new THREE.Group()
  rightArmPivot.position.set(armOffsetX, shoulderY, 0)
  const rightArm = box(armW, armH, armD, mats.shirt)
  rightArm.position.set(0, -armH / 2, 0)
  rightArmPivot.add(rightArm)
  group.add(rightArmPivot)

  // Leg pivots (rotate at hip)
  const legOffsetX = 0.11
  const leftLegPivot = new THREE.Group()
  leftLegPivot.position.set(-legOffsetX, hipY, 0)
  const leftLeg = box(legW, legH, legD, mats.pants)
  leftLeg.position.set(0, -legH / 2, 0)
  leftLegPivot.add(leftLeg)
  group.add(leftLegPivot)

  const rightLegPivot = new THREE.Group()
  rightLegPivot.position.set(legOffsetX, hipY, 0)
  const rightLeg = box(legW, legH, legD, mats.pants)
  rightLeg.position.set(0, -legH / 2, 0)
  rightLegPivot.add(rightLeg)
  group.add(rightLegPivot)

  // Shoes (slightly darker feet)
  const shoeH = 0.08
  const leftShoe = box(legW * 1.02, shoeH, legD * 1.02, mats.shoes)
  leftShoe.position.set(0, -legH + shoeH / 2, 0)
  leftLegPivot.add(leftShoe)
  const rightShoe = box(legW * 1.02, shoeH, legD * 1.02, mats.shoes)
  rightShoe.position.set(0, -legH + shoeH / 2, 0)
  rightLegPivot.add(rightShoe)

  group.userData.parts = {
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
  }

  scene.add(group)
  return group
})()

// Put player somewhere safe
const spawn = () => {
  const sx = Math.floor(WORLD.sizeX * 0.5)
  const sz = Math.floor(WORLD.sizeZ * 0.5)
  const sy = heightAt(sx, sz) + 2
  playerPos.set(sx, sy, sz)

  playerStats.hp = playerStats.maxHp
  playerStats.hitCooldown = 0
}

const aabbCollides = (px, py, pz) => {
  const minX = px - player.radius
  const maxX = px + player.radius
  const minY = py
  const maxY = py + player.height
  const minZ = pz - player.radius
  const maxZ = pz + player.radius

  const x0 = worldToCell(minX)
  const x1 = worldToCell(maxX)
  const y0 = worldToCell(minY)
  const y1 = worldToCell(maxY)
  const z0 = worldToCell(minZ)
  const z1 = worldToCell(maxZ)

  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        if (isSolid(x, y, z)) return true
      }
    }
  }
  return false
}

let lastStateSaveMs = 0
let serverSaveTimer = null

const getGameStateSnapshot = () => {
  return {
    v: 1,
    t: Date.now(),
    player: {
      x: Number(playerPos.x.toFixed(3)),
      y: Number(playerPos.y.toFixed(3)),
      z: Number(playerPos.z.toFixed(3)),
    },
    thirdPerson,
    selectedType,
    dayTime: DAY.time,
    stats: {
      hp: playerStats.hp,
      apples: playerStats.apples,
    },
    chess: chess.getSaveState(),
  }
}

const pushServerSave = async () => {
  if (!authToken) return
  try {
    const res = await apiFetch('/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ edits, state: getGameStateSnapshot() }),
    })
    if (res.status === 401) {
      clearAuthStored()
      setAuthMessage('Session expired. Log in again to sync.', { error: true })
      showAuth()
    }
  } catch {
    // offline / server down: localStorage still keeps progress
  }
}

const scheduleServerSave = () => {
  if (serverSaveTimer) window.clearTimeout(serverSaveTimer)
  serverSaveTimer = window.setTimeout(() => {
    serverSaveTimer = null
    pushServerSave()
  }, 900)
}

const saveGameState = (force = false) => {
  const now = performance.now()
  if (!force && now - lastStateSaveMs < 1500) return
  lastStateSaveMs = now

  const state = getGameStateSnapshot()

  try {
    localStorage.setItem(GAME_STATE_KEY, JSON.stringify(state))
  } catch {
    // ignore quota errors
  }

  scheduleServerSave()
}

const loadGameState = () => {
  const raw = localStorage.getItem(GAME_STATE_KEY)
  if (!raw) return false

  let data
  try {
    data = JSON.parse(raw)
  } catch {
    return false
  }
  if (!data || typeof data !== 'object') return false

  const p = data.player
  if (!p || typeof p !== 'object') return false
  const x = Number(p.x)
  const y = Number(p.y)
  const z = Number(p.z)
  if (![x, y, z].every((n) => Number.isFinite(n))) return false

  // Only restore position if it's not obviously invalid and not inside blocks.
  playerPos.set(x, y, z)
  if (playerPos.y < -30 || aabbCollides(playerPos.x, playerPos.y, playerPos.z)) {
    spawn()
  }

  if (typeof data.thirdPerson === 'boolean') thirdPerson = data.thirdPerson
  if (Number.isFinite(Number(data.selectedType)) && SELECTABLE_TYPES.includes(Number(data.selectedType))) {
    selectedType = Number(data.selectedType)
  }

  if (Number.isFinite(Number(data.dayTime))) {
    DAY.time = ((Number(data.dayTime) % 1) + 1) % 1
  }

  const s = data.stats
  if (s && typeof s === 'object') {
    if (Number.isFinite(Number(s.hp))) playerStats.hp = Math.max(0, Math.min(playerStats.maxHp, Math.floor(Number(s.hp))))
    if (Number.isFinite(Number(s.apples))) playerStats.apples = Math.max(0, Math.floor(Number(s.apples)))
  }

  if (data.chess && typeof data.chess === 'object') {
    chess.applySaveState(data.chess)
  }

  return true
}

window.addEventListener('beforeunload', () => saveGameState(true))
window.addEventListener('pagehide', () => saveGameState(true))

const applyServerSave = (payload) => {
  if (!payload || typeof payload !== 'object') return false
  if (!Array.isArray(payload.edits) || !payload.state || typeof payload.state !== 'object') return false

  // Reset to base terrain, then apply edits
  edits = []
  world.generate()

  for (const e of payload.edits) {
    if (!e || typeof e !== 'object') continue
    const x = e.x
    const y = e.y
    const z = e.z
    const t = e.t
    if (![x, y, z].every((n) => Number.isInteger(n))) continue
    if (!Number.isInteger(t)) continue
    world.set(x, y, z, t)
    world.applyEdit(edits, x, y, z, t)
  }

  // Update local fallback
  try {
    world.saveEdits(edits)
    localStorage.setItem(GAME_STATE_KEY, JSON.stringify(payload.state))
  } catch {
    // ignore
  }

  plants.scanWorld()
  rebuildAllChunks()
  loadGameState()
  renderCollection()
  return true
}

const loadServerSave = async () => {
  if (!authToken) return false
  try {
    const res = await apiFetch('/api/save')
    if (res.status === 401) {
      clearAuthStored()
      setAuthMessage('Log in to load your server save.', { error: true })
      showAuth()
      return false
    }
    if (res.status === 404) return false
    if (!res.ok) return false
    const payload = await res.json()
    return applyServerSave(payload)
  } catch {
    return false
  }
}

const input = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  jump: false,
  placeHeld: false,
}

let placeCooldown = 0

const renderCollection = () => {
  collectionEl.innerHTML = ''
  for (let i = 0; i < SELECTABLE_TYPES.length; i++) {
    const t = SELECTABLE_TYPES[i]
    const row = document.createElement('div')
    row.className = `collection-item ${t === selectedType ? 'selected' : ''}`

    const icon = document.createElement('div')
    icon.className = 'collection-icon'
    const url = getBlockIconDataUrl(t)
    if (url) icon.style.backgroundImage = `url(${url})`

    const label = document.createElement('div')
    label.className = 'collection-label'
    label.textContent = BLOCK_NAMES[t] ?? `Block ${t}`

    const key = document.createElement('div')
    key.className = 'collection-key'
    key.textContent = String(i + 1)

    row.appendChild(icon)
    row.appendChild(label)
    row.appendChild(key)
    collectionEl.appendChild(row)
  }
}

const setStatus = () => {
  const base = `Block: ${BLOCK_NAMES[selectedType]}  |  Pos: ${playerPos.x.toFixed(1)}, ${playerPos.y.toFixed(1)}, ${playerPos.z.toFixed(1)}  |  View: ${thirdPerson ? '3rd' : '1st'}`
  const mp = MP.connected ? `  |  MP: ON (${MP.peers.size + 1})  |  Room: ${MP.room}` : ''
  const chessLine = chess.getStatusLine()
  statusEl.textContent = chessLine ? `${base}${mp}  |  ${chessLine}` : `${base}${mp}`
}

const renderHealth = () => {
  const full = Math.floor(playerStats.hp / 2)
  const half = playerStats.hp % 2
  const total = Math.floor(playerStats.maxHp / 2)
  const hearts = []
  for (let i = 0; i < total; i++) {
    if (i < full) hearts.push('♥')
    else if (i === full && half) hearts.push('♡')
    else hearts.push('·')
  }
  healthEl.textContent = `HP ${playerStats.hp}/${playerStats.maxHp}  ${hearts.join(' ')}   |   Apples: ${playerStats.apples}`

  // Eat button
  if (eatBtn) {
    const ok = canEatApple()
    eatBtn.disabled = !ok
    eatBtn.textContent = playerStats.apples > 0 ? `Eat Apple (E)  +${APPLE_HEAL}HP` : 'No apples'
    eatBtn.title = ok
      ? `Eat an apple to heal +${APPLE_HEAL} HP`
      : playerStats.apples <= 0
        ? 'Pick up apples first (press P to spawn one)'
        : playerStats.hp >= playerStats.maxHp
          ? 'HP is already full'
          : 'Eating…'
  }
}

let saveTimer = null
const scheduleSave = () => {
  if (saveTimer) window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    world.saveEdits(edits)
    saveGameState(true)
    saveTimer = null
  }, 250)
}

window.addEventListener('keydown', (e) => {
  switch (e.code) {
    case 'ArrowUp':
      input.forward = true
      break
    case 'ArrowDown':
      input.backward = true
      break
    case 'ArrowLeft':
      input.left = true
      break
    case 'ArrowRight':
      input.right = true
      break
    case 'Space':
      input.jump = true
      break
    case 'Digit1':
      selectedType = BLOCK.Grass
      renderCollection()
      break
    case 'Digit2':
      selectedType = BLOCK.Dirt
      renderCollection()
      break
    case 'Digit3':
      selectedType = BLOCK.Stone
      renderCollection()
      break
    case 'Digit4':
      selectedType = BLOCK.Wood
      renderCollection()
      break
    case 'Digit5':
      selectedType = BLOCK.Leaves
      renderCollection()
      break
    case 'Digit6':
      selectedType = BLOCK.Sand
      renderCollection()
      break
    case 'Digit7':
      selectedType = BLOCK.Brick
      renderCollection()
      break
    case 'Digit8':
      selectedType = BLOCK.Rose
      renderCollection()
      break
    case 'KeyR':
      // Reset world and clear saves
      localStorage.removeItem(VoxelWorld.storageKey())
      localStorage.removeItem(GAME_STATE_KEY)
      edits = []
      world.generate()
      rebuildAllChunks()
      plants.scanWorld()
      mobs.clear()
      mobs.seed(playerPos, { animals: true, zombies: false })
      spawn()
      renderCollection()
      scheduleServerSave()
      break
    case 'KeyM':
      // spawn a few more animals near the player
      mobs.seed(playerPos, { animals: true, zombies: false })
      break
    case 'KeyP':
      // spawn an apple near the player
      items.spawnApple(playerPos)
      break
    case 'KeyE':
      // Eat an apple to heal
      tryEatApple()
      break
    case 'KeyT':
      // spawn a tree (where you're looking, or near you)
      spawnTree()
      break
    case 'KeyL':
      // spawn a small village near the player (or where you're looking)
      spawnVillage()
      break
    case 'KeyC':
      // Toggle Animal Chess board near player
      chess.toggleNear(playerPos)
      if (chess.consumeDirty()) saveGameState(true)
      break
    case 'KeyV':
      // Toggle chess auto-play (animals play both sides)
      chess.autoPlay = !chess.autoPlay
      chess.markDirty()
      if (chess.consumeDirty()) saveGameState(true)
      break
    case 'KeyB':
      // Reset chess game (if active)
      if (chess.active) {
        chess.reset()
        if (chess.consumeDirty()) saveGameState(true)
      }
      break
    case 'Minus':
    case 'NumpadSubtract':
    case 'BracketLeft':
      SETTINGS.brightness = Math.max(0.6, SETTINGS.brightness - 0.05)
      localStorage.setItem('brightness', String(SETTINGS.brightness))
      updateBrightnessUI()
      break
    case 'Equal':
    case 'NumpadAdd':
    case 'BracketRight':
      SETTINGS.brightness = Math.min(1.6, SETTINGS.brightness + 0.05)
      localStorage.setItem('brightness', String(SETTINGS.brightness))
      updateBrightnessUI()
      break
    case 'F5':
      thirdPerson = !thirdPerson
      break
    default:
      break
  }
})

const spawnTree = () => {
  const base = (() => {
    if (hovered) return { x: hovered.x, y: hovered.y + 1, z: hovered.z }
    return { x: worldToCell(playerPos.x), y: worldToCell(playerPos.y), z: worldToCell(playerPos.z) }
  })()

  const trunkH = 4 + Math.floor(Math.random() * 3) // 4..6
  const leafR = 2

  /** @type {Set<string>} */
  const touched = new Set()

  const place = (x, y, z, t) => {
    if (!inBounds(x, y, z)) return
    // Don't overwrite solid blocks except leaves (allows nicer blending)
    const existing = world.get(x, y, z)
    if (t !== BLOCK.Leaves && existing && existing !== BLOCK.Rose) return

    world.set(x, y, z, t)
    world.applyEdit(edits, x, y, z, t)
    plants.onBlockSet(x, y, z, t)
    for (const ck of touchedChunksForBlock(x, y, z)) touched.add(ck)
    if (MP.connected) mpBulk.push({ x, y, z, t })
  }

  // Trunk
  for (let i = 0; i < trunkH; i++) place(base.x, base.y + i, base.z, BLOCK.Wood)

  // Leaves canopy (rough sphere)
  const topY = base.y + trunkH - 1
  for (let dx = -leafR; dx <= leafR; dx++) {
    for (let dy = -leafR; dy <= leafR; dy++) {
      for (let dz = -leafR; dz <= leafR; dz++) {
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 > leafR * leafR + 0.6) continue
        // Small randomness so it isn't perfectly round
        if (Math.random() < 0.12) continue

        const x = base.x + dx
        const y = topY + dy + 1
        const z = base.z + dz
        if (!inBounds(x, y, z)) continue
        if (world.get(x, y, z) && world.get(x, y, z) !== BLOCK.Leaves && world.get(x, y, z) !== BLOCK.Rose) continue
        place(x, y, z, BLOCK.Leaves)
      }
    }
  }

  // Rebuild affected chunks once
  for (const ck of touched) {
    const [cx, cy, cz] = ck.split(',').map((n) => Number(n))
    rebuildChunk(cx, cy, cz)
  }
  if (MP.connected && mpBulk.length) mpQueueEdits(mpBulk)
  scheduleSave()
}

const spawnVillage = () => {
  const center = (() => {
    if (hovered) return { x: hovered.x, z: hovered.z }
    return { x: worldToCell(playerPos.x), z: worldToCell(playerPos.z) }
  })()

  const clampInt = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(n)))
  const margin = 20
  const cx = clampInt(center.x, margin, WORLD.sizeX - margin - 1)
  const cz = clampInt(center.z, margin, WORLD.sizeZ - margin - 1)

  const topSolidYAt = (x, z) => {
    for (let y = WORLD.sizeY - 2; y >= 0; y--) {
      if (isCollidableType(world.get(x, y, z))) return y
    }
    return 0
  }

  const baseY = Math.min(WORLD.sizeY - 10, topSolidYAt(cx, cz) + 1)

  /** @type {Set<string>} */
  const touched = new Set()
  /** @type {{x:number,y:number,z:number,t:number}[]} */
  const mpBulk = []
  const setBlock = (x, y, z, t) => {
    if (!inBounds(x, y, z)) return
    world.set(x, y, z, t)
    world.applyEdit(edits, x, y, z, t)
    plants.onBlockSet(x, y, z, t)
    for (const ck of touchedChunksForBlock(x, y, z)) touched.add(ck)
    if (MP.connected) mpBulk.push({ x, y, z, t })
  }

  // Level a patch of land (small and cheap)
  const radius = 16
  for (let x = cx - radius; x <= cx + radius; x++) {
    for (let z = cz - radius; z <= cz + radius; z++) {
      if (!inBounds(x, 0, z)) continue
      const ground = topSolidYAt(x, z)

      // Fill up to baseY-1
      for (let y = ground + 1; y <= baseY - 1; y++) setBlock(x, y, z, BLOCK.Dirt)

      // Clear above baseY-1
      const clearTop = Math.min(WORLD.sizeY - 2, Math.max(ground + 6, baseY + 6))
      for (let y = baseY; y <= clearTop; y++) setBlock(x, y, z, 0)

      // Surface grass
      setBlock(x, baseY - 1, z, BLOCK.Grass)
    }
  }

  // Paths (a simple cross)
  const pathHalf = 14
  const pathW = 2
  for (let dx = -pathHalf; dx <= pathHalf; dx++) {
    for (let w = -pathW; w <= pathW; w++) {
      setBlock(cx + dx, baseY - 1, cz + w, BLOCK.Stone)
      setBlock(cx + dx, baseY, cz + w, 0)
    }
  }
  for (let dz = -pathHalf; dz <= pathHalf; dz++) {
    for (let w = -pathW; w <= pathW; w++) {
      setBlock(cx + w, baseY - 1, cz + dz, BLOCK.Stone)
      setBlock(cx + w, baseY, cz + dz, 0)
    }
  }

  // Center well (stone ring)
  for (let x = cx - 2; x <= cx + 2; x++) {
    for (let z = cz - 2; z <= cz + 2; z++) {
      const edge = x === cx - 2 || x === cx + 2 || z === cz - 2 || z === cz + 2
      if (edge) {
        setBlock(x, baseY, z, BLOCK.Stone)
        setBlock(x, baseY + 1, z, BLOCK.Stone)
      } else {
        setBlock(x, baseY, z, 0)
        setBlock(x, baseY + 1, z, 0)
      }
    }
  }

  const buildHouse = (ox, oz, w, d) => {
    const x0 = ox - Math.floor(w / 2)
    const x1 = x0 + w - 1
    const z0 = oz - Math.floor(d / 2)
    const z1 = z0 + d - 1

    // Floor
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) setBlock(x, baseY - 1, z, BLOCK.Wood)

    // Clear interior
    for (let x = x0 + 1; x <= x1 - 1; x++) {
      for (let z = z0 + 1; z <= z1 - 1; z++) {
        for (let y = baseY; y <= baseY + 2; y++) setBlock(x, y, z, 0)
      }
    }

    // Walls
    for (let y = baseY; y <= baseY + 2; y++) {
      for (let x = x0; x <= x1; x++) {
        setBlock(x, y, z0, BLOCK.Brick)
        setBlock(x, y, z1, BLOCK.Brick)
      }
      for (let z = z0; z <= z1; z++) {
        setBlock(x0, y, z, BLOCK.Brick)
        setBlock(x1, y, z, BLOCK.Brick)
      }
    }

    // Door faces toward the center
    const towardX = cx - ox
    const towardZ = cz - oz
    const doorX = Math.floor((x0 + x1) / 2)
    const doorZ = Math.floor((z0 + z1) / 2)
    if (Math.abs(towardX) > Math.abs(towardZ)) {
      const z = towardX > 0 ? z0 : z1
      setBlock(doorX, baseY, z, 0)
      setBlock(doorX, baseY + 1, z, 0)
      setBlock(doorX, baseY - 1, z + (z === z0 ? 1 : -1), BLOCK.Stone)
    } else {
      const x = towardZ > 0 ? x0 : x1
      setBlock(x, baseY, doorZ, 0)
      setBlock(x, baseY + 1, doorZ, 0)
      setBlock(x + (x === x0 ? 1 : -1), baseY - 1, doorZ, BLOCK.Stone)
    }

    // Windows
    const wy = baseY + 1
    setBlock(x0, wy, doorZ - 1, 0)
    setBlock(x0, wy, doorZ + 1, 0)
    setBlock(x1, wy, doorZ - 1, 0)
    setBlock(x1, wy, doorZ + 1, 0)

    // Roof (simple stepped pyramid)
    const roofBaseY = baseY + 3
    const layers = 3
    for (let i = 0; i < layers; i++) {
      const rx0 = x0 - i
      const rx1 = x1 + i
      const rz0 = z0 - i
      const rz1 = z1 + i
      const y = roofBaseY + i
      for (let x = rx0; x <= rx1; x++) {
        setBlock(x, y, rz0, BLOCK.Wood)
        setBlock(x, y, rz1, BLOCK.Wood)
      }
      for (let z = rz0; z <= rz1; z++) {
        setBlock(rx0, y, z, BLOCK.Wood)
        setBlock(rx1, y, z, BLOCK.Wood)
      }
    }
  }

  const buildFarm = (ox, oz, w, d) => {
    const x0 = ox - Math.floor(w / 2)
    const x1 = x0 + w - 1
    const z0 = oz - Math.floor(d / 2)
    const z1 = z0 + d - 1

    // Ground + clear space
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        setBlock(x, baseY - 1, z, BLOCK.Dirt)
        setBlock(x, baseY, z, 0)
        setBlock(x, baseY + 1, z, 0)
      }
    }

    // Fence perimeter (1-block high wood)
    for (let x = x0; x <= x1; x++) {
      setBlock(x, baseY, z0, BLOCK.Wood)
      setBlock(x, baseY, z1, BLOCK.Wood)
    }
    for (let z = z0; z <= z1; z++) {
      setBlock(x0, baseY, z, BLOCK.Wood)
      setBlock(x1, baseY, z, BLOCK.Wood)
    }

    // Gate opening facing the village center (north side, toward decreasing z)
    const gateX = Math.floor((x0 + x1) / 2)
    setBlock(gateX, baseY, z0, 0)
    setBlock(gateX + 1, baseY, z0, 0)

    // Irrigation trench (sand) down the middle
    const trenchX = Math.floor((x0 + x1) / 2)
    for (let z = z0 + 1; z <= z1 - 1; z++) {
      setBlock(trenchX, baseY - 1, z, BLOCK.Sand)
      setBlock(trenchX, baseY, z, 0)
    }

    // Crop rows (roses as crops)
    for (let x = x0 + 1; x <= x1 - 1; x++) {
      for (let z = z0 + 1; z <= z1 - 1; z++) {
        if (x === trenchX) continue
        if ((x + z) % 2 !== 0) continue
        if (Math.random() < 0.72) setBlock(x, baseY, z, BLOCK.Rose)
      }
    }

    // Short path from the gate to the main road
    for (let z = z0 - 1; z >= z0 - 4; z--) {
      setBlock(gateX, baseY - 1, z, BLOCK.Stone)
      setBlock(gateX + 1, baseY - 1, z, BLOCK.Stone)
      setBlock(gateX, baseY, z, 0)
      setBlock(gateX + 1, baseY, z, 0)
    }
  }

  // Houses around the center
  buildHouse(cx - 10, cz - 9, 7, 7)
  buildHouse(cx + 10, cz - 9, 7, 7)
  buildHouse(cx - 10, cz + 9, 7, 7)
  buildHouse(cx + 10, cz + 9, 7, 7)

  // Farm plot on the south side of the village
  buildFarm(cx, cz + 16, 13, 9)

  // Some decorative roses near the paths
  for (let i = 0; i < 18; i++) {
    const x = cx + Math.floor((Math.random() - 0.5) * 28)
    const z = cz + Math.floor((Math.random() - 0.5) * 28)
    if (!inBounds(x, baseY, z)) continue
    if (world.get(x, baseY, z)) continue
    if (!isCollidableType(world.get(x, baseY - 1, z))) continue
    if (Math.random() < 0.45) setBlock(x, baseY, z, BLOCK.Rose)
  }

  // Spawn villagers
  for (let i = 0; i < 6; i++) {
    mobs.spawn('villager', new THREE.Vector3(cx, baseY, cz), { radius: 12 })
  }

  // Rebuild affected chunks once
  for (const ck of touched) {
    const [ccx, ccy, ccz] = ck.split(',').map((n) => Number(n))
    rebuildChunk(ccx, ccy, ccz)
  }

  if (MP.connected && mpBulk.length) mpQueueEdits(mpBulk)
  scheduleSave()
}

window.addEventListener('keyup', (e) => {
  switch (e.code) {
    case 'ArrowUp':
      input.forward = false
      break
    case 'ArrowDown':
      input.backward = false
      break
    case 'ArrowLeft':
      input.left = false
      break
    case 'ArrowRight':
      input.right = false
      break
    case 'Space':
      input.jump = false
      break
    default:
      break
  }
})

window.addEventListener('contextmenu', (e) => e.preventDefault())

const tryPlaceHovered = () => {
  if (!hovered) return false
  const nx = hovered.x + hovered.normal.x
  const ny = hovered.y + hovered.normal.y
  const nz = hovered.z + hovered.normal.z
  if (!inBounds(nx, ny, nz) || isBlock(nx, ny, nz)) return false

  // Roses must be planted on solid ground.
  if (selectedType === BLOCK.Rose && !isCollidableType(world.get(nx, ny - 1, nz))) return false

  const p = playerPos
  // Disallow placing a block where the player currently overlaps it.
  const overlaps =
    p.x - player.radius <= nx + 0.5 &&
    p.x + player.radius >= nx - 0.5 &&
    p.y <= ny + 0.5 &&
    p.y + player.height >= ny - 0.5 &&
    p.z - player.radius <= nz + 0.5 &&
    p.z + player.radius >= nz - 0.5
  if (overlaps) return false

  applyEdits([{ x: nx, y: ny, z: nz, t: selectedType }], { fromNetwork: false, rebuild: true })
  return true
}

window.addEventListener('mousedown', (e) => {
  if (!controls.isLocked) return
  // Note: left click can hit mobs; left click also breaks blocks if no mob is hit.

  // If chess is active, let clicks interact with the chessboard first.
  raycaster.setFromCamera(center, camera)
  if (chess.handleClick(raycaster)) return

  if (e.button === 0) {
    // Try to hit a mob first
    const hitMob = mobs.raycastHit(raycaster, 4.5)
    if (hitMob) {
      mobs.damage(hitMob, 3)
      return
    }

    // Otherwise break block
    if (!hovered) return
    applyEdits([{ x: hovered.x, y: hovered.y, z: hovered.z, t: 0 }], { fromNetwork: false, rebuild: true })
  } else if (e.button === 2) {
    // place (tap or hold)
    input.placeHeld = true
    if (placeCooldown <= 0) {
      if (tryPlaceHovered()) placeCooldown = 0.12
    }
  }
})

window.addEventListener('mouseup', (e) => {
  if (e.button === 2) input.placeHeld = false
})

// ---- Animate ----
const clock = new THREE.Clock()

const updateSelection = () => {
  hovered = null
  selection.visible = false

  const meshes = Array.from(chunkMeshes.values())
  const pickables = meshes.concat(plants.getPickables())
  if (pickables.length === 0) return
  raycaster.setFromCamera(center, camera)
  const hits = raycaster.intersectObjects(pickables, true)
  if (hits.length === 0) return
  const hit = hits[0]

  const faceNormalLocal = hit.face?.normal
  if (!faceNormalLocal) return
  const normal = faceNormalLocal
    .clone()
    .transformDirection(hit.object.matrixWorld)
    .round()

  // If a plant was hit, it already knows its block cell.
  let o = hit.object
  while (o && !o.userData?.plantBlock) o = o.parent
  if (o?.userData?.plantBlock) {
    const { x, y, z } = o.userData.plantBlock
    if (!isBlock(x, y, z)) return
    selection.position.set(x, y, z)
    selection.visible = true
    hovered = { x, y, z, normal }
    return
  }

  // Determine which voxel cell was hit
  const inside = hit.point.clone().addScaledVector(normal, -0.01)
  const x = worldToCell(inside.x)
  const y = worldToCell(inside.y)
  const z = worldToCell(inside.z)
  if (!isBlock(x, y, z)) return

  selection.position.set(x, y, z)
  selection.visible = true
  hovered = { x, y, z, normal }
}

const tick = () => {
  const dt = Math.min(0.05, clock.getDelta())

  const { nightFactor, dayFactor, sunHeight } = updateDayNight(dt)

  playerStats.hitCooldown = Math.max(0, playerStats.hitCooldown - dt)
  playerStats.eatCooldown = Math.max(0, playerStats.eatCooldown - dt)

  if (controls.isLocked) {
    // movement
    const damping = 9.0
    const accel = 35.0
    const gravity = 28.0

    player.velocity.x -= player.velocity.x * damping * dt
    player.velocity.z -= player.velocity.z * damping * dt
    player.velocity.y -= gravity * dt

    const dir = new THREE.Vector3(
      Number(input.right) - Number(input.left),
      0,
      Number(input.backward) - Number(input.forward)
    )
    if (dir.lengthSq() > 0) dir.normalize()

    // Apply camera yaw to input direction
    const yaw = new THREE.Euler(0, camera.rotation.y, 0, 'YXZ')
    dir.applyEuler(yaw)

    player.velocity.x += dir.x * accel * dt
    player.velocity.z += dir.z * accel * dt

    const px = playerPos.x
    const py = playerPos.y
    const pz = playerPos.z

    // Axis-separated collision resolution
    let nx = px + player.velocity.x * dt
    let ny = py + player.velocity.y * dt
    let nz = pz + player.velocity.z * dt

    // X
    if (!aabbCollides(nx, py, pz)) {
      playerPos.x = nx
    } else {
      player.velocity.x = 0
    }

    // Z
    if (!aabbCollides(playerPos.x, py, nz)) {
      playerPos.z = nz
    } else {
      player.velocity.z = 0
    }

    // Y
    player.onGround = false
    if (!aabbCollides(playerPos.x, ny, playerPos.z)) {
      playerPos.y = ny
    } else {
      if (player.velocity.y < 0) player.onGround = true
      player.velocity.y = 0
    }

    if (player.onGround && input.jump) {
      player.velocity.y = 10.5
      player.onGround = false
    }

    // No world-edge barrier: allow walking past the generated world bounds.
    // If you fall into the void, respawn.
    if (playerPos.y < -30) spawn()

    // Auto-shift the world when you approach the void edge.
    // This makes the effective world boundary move with the player.
    if (MP.connected) maybeRequestWorldShift()
    else maybeShiftWorldWithPlayer()

    // Autosave while playing
    if (!tick._stateTimer) tick._stateTimer = 0
    tick._stateTimer += dt
    if (tick._stateTimer >= 2.5) {
      tick._stateTimer = 0
      saveGameState()
    }
  }

  // Mobs update
  mobs.update(dt, playerPos, {
    dealDamageToPlayer: (dmg) => {
      if (playerStats.hitCooldown > 0) return
      playerStats.hp = Math.max(0, playerStats.hp - dmg)
      playerStats.hitCooldown = 0.35
      if (playerStats.hp <= 0) {
        spawn()
      }
    },
  })

  // Daylight burning for monsters
  mobs.applyDaylight(dt, sunHeight)

  // Items update + pickup
  items.update(dt)
  const picked = items.pickupNear(playerPos, 1.0)
  if (picked > 0) playerStats.apples += picked

  // Animal chess update (autoplay)
  chess.update(dt)
  if (chess.consumeDirty()) saveGameState(true)

  // Multiplayer: send our position at a modest rate.
  if (MP.connected) {
    const now = performance.now()
    if (now - MP.lastPosSentAt > 80) {
      MP.lastPosSentAt = now
      mpSend({
        type: 'pos',
        pos: {
          x: Number(playerPos.x.toFixed(3)),
          y: Number(playerPos.y.toFixed(3)),
          z: Number(playerPos.z.toFixed(3)),
          yaw: Number(camera.rotation.y.toFixed(4)),
        },
      })
    }
  }

  // Night spawning: keep some extra monsters around (no monsters in morning/day)
  if (controls.isLocked) {
    if (!tick._spawnTimer) tick._spawnTimer = 0
    tick._spawnTimer += dt
    const desiredMonsters = Math.floor(lerp(2, 12, clamp01((nightFactor - 0.25) / 0.75)))

    // Only spawn when it's clearly night (prevents spawns during dawn/morning)
    const isNight = sunHeight < -0.15
    if (!isNight) tick._spawnTimer = 0

    if (isNight && tick._spawnTimer > 2.0) {
      tick._spawnTimer = 0
      const current = mobs.count('zombie') + mobs.count('skeleton') + mobs.count('spider')
      if (current < desiredMonsters) {
        const r = Math.random()
        const kind = r < 0.45 ? 'zombie' : r < 0.75 ? 'skeleton' : 'spider'
        mobs.spawn(kind, playerPos)
      }
    }

    // Day cleanup: despawn far monsters so mornings feel safer
    if (!isNight) {
      mobs.despawnKindFarFrom('zombie', playerPos, 28, 2)
      mobs.despawnKindFarFrom('skeleton', playerPos, 28, 2)
      mobs.despawnKindFarFrom('spider', playerPos, 28, 2)
    }
  }

  // Camera + character placement
  const head = new THREE.Vector3(playerPos.x, playerPos.y + eyeHeight, playerPos.z)
  camera.position.copy(head)

  if (thirdPerson) {
    const back = new THREE.Vector3()
    camera.getWorldDirection(back)
    // Move camera back and slightly up
    camera.position.addScaledVector(back, -4.5)
    camera.position.y += 1.4
  }

  playerVisual.position.set(playerPos.x, playerPos.y + player.height / 2, playerPos.z)
  playerVisual.visible = thirdPerson

  // Steve animation (3rd person)
  if (thirdPerson && playerVisual.userData?.parts) {
    // face the camera yaw
    playerVisual.rotation.y = camera.rotation.y

    const parts = playerVisual.userData.parts
    const speed = Math.min(1.25, Math.hypot(player.velocity.x, player.velocity.z) / 6)
    if (!tick._walkTime) tick._walkTime = 0
    tick._walkTime += dt * (0.8 + speed * 7.0)
    const swing = Math.sin(tick._walkTime) * 0.95 * speed

    parts.leftArmPivot.rotation.x = swing
    parts.rightArmPivot.rotation.x = -swing
    parts.leftLegPivot.rotation.x = -swing
    parts.rightLegPivot.rotation.x = swing

    // subtle bob
    playerVisual.position.y += Math.abs(Math.sin(tick._walkTime)) * 0.02 * speed
  }

  updateSelection()

  // Hold right-click to build blocks continuously
  placeCooldown = Math.max(0, placeCooldown - dt)
  if (controls.isLocked && input.placeHeld && placeCooldown <= 0) {
    if (tryPlaceHovered()) placeCooldown = 0.12
  }

  setStatus()
  renderHealth()
  updateChessTracker()
  composer.render()
  requestAnimationFrame(tick)
}

const normalizeAngle = (a) => {
  let n = a
  while (n <= -Math.PI) n += Math.PI * 2
  while (n > Math.PI) n -= Math.PI * 2
  return n
}

// In-world beacon beam that marks the chess board location.
const chessBeacon = (() => {
  const height = 90
  const geo = new THREE.CylinderGeometry(0.18, 0.18, height, 12, 1, true)
  const mat = new THREE.MeshBasicMaterial({
    color: 0x7df9ff,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.renderOrder = 999
  mesh.position.set(0, height / 2, 0)
  scene.add(mesh)

  // soft glow at the base
  const glow = new THREE.PointLight(0x7df9ff, 0.0, 18, 2)
  glow.position.set(0, 2.5, 0)
  mesh.add(glow)

  return { mesh, mat, glow, height }
})()

const getChessBoardCenter = () => {
  if (!chess?.active) return null

  const size = chess.squareSize ?? 1
  const ox = chess.boardOrigin?.x ?? 0
  const oy = chess.boardY ?? 0
  const oz = chess.boardOrigin?.z ?? 0
  const gx = chess.group?.position?.x ?? 0
  const gz = chess.group?.position?.z ?? 0

  // boardOrigin is a1 center; add 3.5 squares to reach center.
  return new THREE.Vector3(ox + 3.5 * size + gx, oy, oz + 3.5 * size + gz)
}

const updateChessTracker = () => {
  const target = getChessBoardCenter()
  if (!target) {
    trackerEl.innerHTML = ''
    trackerEl.classList.remove('visible')

    chessBeacon.mesh.visible = false
    return
  }

  trackerEl.classList.add('visible')

  const dx = target.x - playerPos.x
  const dz = target.z - playerPos.z
  const dist = Math.hypot(dx, dz)

  // Forward direction of camera, flattened to XZ.
  const fwd = new THREE.Vector3()
  camera.getWorldDirection(fwd)
  const fwdLen = Math.hypot(fwd.x, fwd.z) || 1
  const fwdAngle = Math.atan2(fwd.x / fwdLen, fwd.z / fwdLen)
  const toAngle = Math.atan2(dx, dz)
  const delta = normalizeAngle(toAngle - fwdAngle)
  const deg = (delta * 180) / Math.PI

  const hint = dist < 2.5 ? 'You are at the chess board' : `Chess board • ${dist.toFixed(1)}m`

  trackerEl.innerHTML = `
    <div class="tracker-arrow" style="transform: rotate(${deg.toFixed(1)}deg)"></div>
    <div class="tracker-text">${hint}</div>
  `

  // Update beacon beam
  chessBeacon.mesh.visible = true
  chessBeacon.mesh.position.set(target.x, chessBeacon.height / 2, target.z)
  const pulse = 0.75 + 0.25 * Math.sin(performance.now() / 260)
  chessBeacon.mat.opacity = 0.16 + 0.12 * pulse
  chessBeacon.glow.intensity = 0.35 + 0.55 * pulse
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)

  composer.setPixelRatio(renderer.getPixelRatio())
  composer.setSize(window.innerWidth, window.innerHeight)
  ssaoPass.setSize(window.innerWidth, window.innerHeight)
  bloomPass.setSize(window.innerWidth, window.innerHeight)
  smaaPass.setSize(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio())
})

const start = async () => {
  // Prefer server-side save if logged in.
  if (authToken) {
    const ok = await validateToken()
    if (!ok) {
      setAuthMessage('Log in to enable server saves.', { error: false })
      showAuth()
    } else {
      hideAuth()
    }
  } else {
    setAuthMessage('Log in to enable server saves.', { error: false })
    showAuth()
  }

  const serverLoaded = await loadServerSave()
  if (!serverLoaded) {
    rebuildAllChunks()
    const resumed = loadGameState()
    if (!resumed) spawn()
  }

  // Multiplayer is optional; it will retry if the WS server isn't running.
  connectMultiplayer()

  mobs.seed(playerPos, { animals: true, zombies: false })
  renderCollection()

  // Push a save soon after start (helps first-time users create a server save)
  scheduleServerSave()
  tick()
}

start()
