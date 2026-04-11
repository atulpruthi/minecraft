import {
  BLOCK,
  WORLD,
  blockKey,
  chunkCoord,
  chunkKey,
  inBounds,
  isSolidType,
} from './constants.js'

// Place the surface high in the world so players can dig deep before the void.
// With WORLD.sizeY=256 and SURFACE_BASE_Y around ~242, digging to y=0 is ~240-250 blocks.
export const SURFACE_BASE_Y = Math.min(WORLD.sizeY - 18, 242)

// Global waterline (sea level). Terrain below this gets filled up to this height.
export const WATER_LEVEL = SURFACE_BASE_Y - 3

// Ocean region: the world has a real sea on the low-Z side.
// z < OCEAN_Z_END becomes ocean basin; values near the edge blend into land.
export const OCEAN_Z_END = Math.floor(WORLD.sizeZ * 0.38)
const OCEAN_BLEND = Math.max(6, Math.floor(WORLD.sizeZ * 0.18))

// Generation offset so the same local (x,z) can produce different deterministic terrain.
// This enables "region switching" in the main game while keeping the world bounded.
let WORLD_GEN_OFFSET_X = 0
let WORLD_GEN_OFFSET_Z = 0

export const setWorldGenOffset = (ox = 0, oz = 0) => {
  WORLD_GEN_OFFSET_X = Number.isFinite(Number(ox)) ? Math.trunc(Number(ox)) : 0
  WORLD_GEN_OFFSET_Z = Number.isFinite(Number(oz)) ? Math.trunc(Number(oz)) : 0
}

export const getWorldGenOffset = () => ({ x: WORLD_GEN_OFFSET_X, z: WORLD_GEN_OFFSET_Z })

export const heightAt = (x, z) => {
  // Simple deterministic terrain (fast and dependency-free)
  // Use offset coords for noise so adjacent "regions" differ.
  const gx = x + WORLD_GEN_OFFSET_X
  const gz = z + WORLD_GEN_OFFSET_Z

  const nx = (gx - WORLD.sizeX / 2) * 0.18
  const nz = (gz - WORLD.sizeZ / 2) * 0.18

  // Hills
  const hills = 2.0 * Math.sin(nx) + 2.2 * Math.cos(nz) + 1.4 * Math.sin(nx * 0.7 + nz * 0.6)

  // Mountains: ridged waves + nonlinear shaping.
  const ridge = Math.abs(Math.sin(nx * 0.55) + Math.cos(nz * 0.5) + 0.6 * Math.sin((nx + nz) * 0.35))
  const mountainMask = Math.pow(Math.max(0, Math.min(1, ridge / 2.0)), 2.2)
  const mountains = mountainMask * 10.5

  let hLand = SURFACE_BASE_Y + hills + mountains

  // Ocean basin (low-Z): blend land heights down toward below sea level.
  // This ensures there's always a visible sea with a shoreline.
  // Keep ocean placement consistent per-region (local z), but vary its shape via the offset noise above.
  const oceanT = clamp01((OCEAN_Z_END - z) / OCEAN_BLEND)
  const oceanS = oceanT * oceanT * (3 - 2 * oceanT) // smoothstep
  const shallowDepth = 8 + 2.2 * Math.sin(nx * 0.55 + nz * 0.45) + 1.6 * Math.cos(nz * 0.7)

  // Deep ocean: push the seafloor very low so water stays deep almost to the void.
  // When oceanS=1 (deep ocean), seafloor is near y=2..8; near the shoreline it blends back to shallowDepth.
  const deepFloorNoise = 3.0 + 2.2 * Math.sin(nx * 0.22 + nz * 0.18) + 1.8 * Math.cos(nz * 0.16)
  const deepFloorY = Math.max(2, Math.min(WATER_LEVEL - 2, 5 + deepFloorNoise))
  const deepDepth = Math.max(0, WATER_LEVEL - deepFloorY)

  const oceanDepth = shallowDepth + (deepDepth - shallowDepth) * oceanS
  const hOcean = WATER_LEVEL - oceanDepth
  hLand = hLand * (1 - oceanS) + hOcean * oceanS

  return Math.max(2, Math.min(WORLD.sizeY - 2, Math.floor(hLand)))
}

const clamp01 = (n) => Math.max(0, Math.min(1, n))

// Continuous-ish cave field using cheap trigonometric noise.
// Returns ~0..1 where higher values mean "more likely to carve".
const caveField = (x, y, z) => {
  const gx = x + WORLD_GEN_OFFSET_X
  const gz = z + WORLD_GEN_OFFSET_Z

  const fx = gx * 0.32
  const fy = y * 0.44
  const fz = gz * 0.32

  let n = 0
  n += Math.sin(fx)
  n += Math.sin(fz)
  n += Math.sin((fx + fz) * 0.9)
  n += Math.sin(fy)
  n += Math.sin((fx + fy) * 0.6)
  n += Math.sin((fz + fy) * 0.62)

  // Normalize roughly from [-6,6] to [0,1]
  return clamp01((n + 6) / 12)
}

const caveField2 = (x, y, z) => {
  const gx = x + WORLD_GEN_OFFSET_X
  const gz = z + WORLD_GEN_OFFSET_Z

  const fx = gx * 0.18
  const fy = y * 0.21
  const fz = gz * 0.18
  let n = 0
  n += Math.cos(fx * 1.7 + fz * 1.4)
  n += Math.cos(fy * 1.9 + fx * 0.7)
  n += Math.cos(fy * 1.3 + fz * 0.8)
  return clamp01((n + 3) / 6)
}

const offsetSeed = () => {
  // Mix offsets into a 32-bit seed.
  const ox = WORLD_GEN_OFFSET_X | 0
  const oz = WORLD_GEN_OFFSET_Z | 0
  return ((Math.imul(ox, 73856093) ^ Math.imul(oz, 19349663)) >>> 0) | 0
}

const mulberry32 = (seed) => () => {
  let t = (seed += 0x6d2b79f5)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const carveEllipsoid = (blocks, cx, cy, cz, rx, ry, rz) => {
  const rx2 = rx * rx
  const ry2 = ry * ry
  const rz2 = rz * rz

  const xMin = Math.max(0, Math.floor(cx - rx - 1))
  const xMax = Math.min(WORLD.sizeX - 1, Math.ceil(cx + rx + 1))
  const yMin = Math.max(0, Math.floor(cy - ry - 1))
  const yMax = Math.min(WORLD.sizeY - 1, Math.ceil(cy + ry + 1))
  const zMin = Math.max(0, Math.floor(cz - rz - 1))
  const zMax = Math.min(WORLD.sizeZ - 1, Math.ceil(cz + rz + 1))

  for (let x = xMin; x <= xMax; x++) {
    for (let y = yMin; y <= yMax; y++) {
      for (let z = zMin; z <= zMax; z++) {
        const dx = x - cx
        const dy = y - cy
        const dz = z - cz
        const e = (dx * dx) / rx2 + (dy * dy) / ry2 + (dz * dz) / rz2
        if (e > 1) continue

        const key = blockKey(x, y, z)
        const t = blocks.get(key) ?? 0
        // Don't carve water itself; this keeps lakes/ocean from draining.
        if (t === BLOCK.Water) continue
        blocks.delete(key)
      }
    }
  }
}

export class VoxelWorld {
  constructor({ storageKey } = {}) {
    /** @type {Map<string, number>} */
    this.blocks = new Map()

    /** @type {string} */
    this._storageKey = String(storageKey ?? VoxelWorld.storageKey('default'))
  }

  setStorageKey(key) {
    this._storageKey = String(key ?? VoxelWorld.storageKey('default'))
  }

  shiftWrap(dx, dz) {
    const sX = WORLD.sizeX
    const sZ = WORLD.sizeZ
    if (!Number.isInteger(dx) || !Number.isInteger(dz)) return false
    if (dx === 0 && dz === 0) return true

    const wrap = (n, size) => ((n % size) + size) % size

    const next = new Map()
    for (const [k, t] of this.blocks.entries()) {
      const [x, y, z] = k.split(',').map((n) => Number(n))
      const nx = wrap(x + dx, sX)
      const nz = wrap(z + dz, sZ)
      next.set(blockKey(nx, y, nz), t)
    }
    this.blocks = next
    return true
  }

  generate() {
    this.blocks.clear()

    for (let x = 0; x < WORLD.sizeX; x++) {
      for (let z = 0; z < WORLD.sizeZ; z++) {
        const h = heightAt(x, z)
        for (let y = 0; y <= h; y++) {
          const topType = h <= WATER_LEVEL + 1 ? BLOCK.Sand : BLOCK.Grass
          const type = y === h ? topType : y >= h - 2 ? (topType === BLOCK.Sand ? BLOCK.Sand : BLOCK.Dirt) : BLOCK.Stone
          this.blocks.set(blockKey(x, y, z), type)
        }

        // Fill low areas up to sea level.
        for (let y = h + 1; y <= WATER_LEVEL; y++) {
          if (y < 0 || y >= WORLD.sizeY) continue
          const key = blockKey(x, y, z)
          if (!this.blocks.has(key)) this.blocks.set(key, BLOCK.Water)
        }

        // Occasionally place a rose on top of grass (avoid underwater flowers).
        // Deterministic hash so the same world always has the same flowers.
        const gx = x + WORLD_GEN_OFFSET_X
        const gz = z + WORLD_GEN_OFFSET_Z
        const hash = ((gx * 73856093) ^ (gz * 19349663)) >>> 0
        const r = (hash % 10000) / 10000
        if (r < 0.018) {
          const ry = h + 1
          if (ry >= 0 && ry < WORLD.sizeY) {
            const here = this.blocks.get(blockKey(x, ry, z)) ?? 0
            if (here === 0) this.blocks.set(blockKey(x, ry, z), BLOCK.Rose)
          }
        }
      }
    }

    // Carve caves into dirt/stone.
    // - Keep the top layer mostly intact.
    // - Allow more entrances on tall mountains.
    for (let x = 0; x < WORLD.sizeX; x++) {
      for (let z = 0; z < WORLD.sizeZ; z++) {
        const h = heightAt(x, z)
        const isMountain = h >= SURFACE_BASE_Y + 8

        // How close to the surface caves can cut. Mountains get more openings.
        const surfaceBuffer = isMountain ? 1 : 3
        const yMax = Math.max(0, Math.min(WORLD.sizeY - 1, h - surfaceBuffer))

        for (let y = 1; y <= yMax; y++) {
          const key = blockKey(x, y, z)
          const t = this.blocks.get(key) ?? 0
          if (t !== BLOCK.Stone && t !== BLOCK.Dirt) continue

          // Prefer carving in stone and deeper layers.
          const depth = Math.max(0, h - y)
          const depthFactor = clamp01((depth - 2) / 10)

          const n1 = caveField(x, y, z)
          const n2 = caveField2(x, y, z)

          // Thresholds tuned for visible tunnels but not swiss-cheese.
          const thresh = 0.86 - 0.08 * depthFactor - (isMountain ? 0.02 : 0.0)
          const carve = n1 > thresh && n2 > 0.55

          if (carve) this.blocks.delete(key)
        }
      }
    }

    // Big cave mouths in mountains (large holes on the sides).
    {
      const rand = mulberry32((443211 ^ offsetSeed()) >>> 0)
      const mouths = 12
      const cxWorld = WORLD.sizeX / 2
      const czWorld = WORLD.sizeZ / 2

      for (let i = 0; i < mouths; i++) {
        const x = Math.floor(rand() * WORLD.sizeX)
        const z = Math.floor(rand() * WORLD.sizeZ)
        const h = heightAt(x, z)
        if (h < SURFACE_BASE_Y + 10) continue

        // Place the opening near the surface but not the very top.
        const y = Math.max(3, Math.min(WORLD.sizeY - 4, h - 2 - Math.floor(rand() * 4)))

        // Make the mouth big and slightly taller than wide.
        const rx = 3.6 + rand() * 1.8
        const ry = 3.0 + rand() * 2.4
        const rz = 3.6 + rand() * 1.8
        carveEllipsoid(this.blocks, x, y, z, rx, ry, rz)

        // Carve a short tunnel inward so it often connects to the cave field.
        let dx = cxWorld - x
        let dz = czWorld - z
        const len = Math.hypot(dx, dz) || 1
        dx /= len
        dz /= len

        const steps = 10
        for (let s = 1; s <= steps; s++) {
          const t = s / steps
          const tx = x + dx * s * 1.2
          const tz = z + dz * s * 1.2
          const ty = y - t * (1.2 + rand() * 1.6)
          const r = 2.1 - t * 0.8
          carveEllipsoid(this.blocks, tx, ty, tz, r, r * 0.85, r)
        }
      }
    }

    // A small tree
    const treeRand = mulberry32((112233 ^ offsetSeed()) >>> 0)
    const tx = Math.floor(treeRand() * WORLD.sizeX)
    const tz = Math.floor(treeRand() * WORLD.sizeZ)
    const ty = Math.max(heightAt(tx, tz) + 1, WATER_LEVEL + 1)
    for (let i = 0; i < 4; i++) this.blocks.set(blockKey(tx, ty + i, tz), BLOCK.Wood)

    // Deep-underground water pockets.
    // These are intentionally far below the surface so the world doesn't flood.
    {
      const rand = mulberry32((981723 ^ offsetSeed()) >>> 0)
      const pocketCount = 10
      const maxY = Math.min(4, WORLD.sizeY - 2)
      for (let i = 0; i < pocketCount; i++) {
        const cx = Math.floor(rand() * WORLD.sizeX)
        const cz = Math.floor(rand() * WORLD.sizeZ)
        const cy = 1 + Math.floor(rand() * maxY)
        const r = 1.7 + rand() * 2.6
        const r2 = r * r

        const xMin = Math.max(0, Math.floor(cx - r - 1))
        const xMax = Math.min(WORLD.sizeX - 1, Math.ceil(cx + r + 1))
        const yMin = Math.max(0, Math.floor(cy - r - 1))
        const yMax = Math.min(WORLD.sizeY - 1, Math.ceil(cy + r + 1))
        const zMin = Math.max(0, Math.floor(cz - r - 1))
        const zMax = Math.min(WORLD.sizeZ - 1, Math.ceil(cz + r + 1))

        for (let x = xMin; x <= xMax; x++) {
          for (let y = yMin; y <= yMax; y++) {
            for (let z = zMin; z <= zMax; z++) {
              const dx = x - cx
              const dy = y - cy
              const dz = z - cz
              if (dx * dx + dy * dy + dz * dz > r2) continue
              const key = blockKey(x, y, z)
              const t = this.blocks.get(key) ?? 0
              if (t === BLOCK.Stone) this.blocks.set(key, BLOCK.Water)
            }
          }
        }
      }
    }
  }

  get(x, y, z) {
    if (!inBounds(x, y, z)) return 0
    return this.blocks.get(blockKey(x, y, z)) ?? 0
  }

  set(x, y, z, type) {
    if (!inBounds(x, y, z)) return false
    const key = blockKey(x, y, z)
    if (!isSolidType(type)) {
      this.blocks.delete(key)
      return true
    }
    this.blocks.set(key, type)
    return true
  }

  has(x, y, z) {
    if (!inBounds(x, y, z)) return false
    return this.blocks.has(blockKey(x, y, z))
  }

  chunkKeyForBlock(x, y, z) {
    return chunkKey(chunkCoord(x), chunkCoord(y), chunkCoord(z))
  }

  allChunkKeys() {
    const keys = new Set()
    for (const k of this.blocks.keys()) {
      const [x, y, z] = k.split(',').map((n) => Number(n))
      keys.add(this.chunkKeyForBlock(x, y, z))
    }
    return Array.from(keys)
  }

  // ---- Save / load (store only edits) ----

  static legacyStorageKey() {
    return 'voxel_sandbox_v1'
  }

  static storageKey(slot = 'default') {
    const s = String(slot ?? 'default').trim() || 'default'
    // Use a namespaced key for save slots.
    return `${VoxelWorld.legacyStorageKey()}:${s}`
  }

  loadEdits() {
    const raw = localStorage.getItem(this._storageKey)
    if (!raw) return []
    let data
    try {
      data = JSON.parse(raw)
    } catch {
      return []
    }
    if (!data || typeof data !== 'object') return []
    if (!Array.isArray(data.edits)) return []

    /** @type {{x:number,y:number,z:number,t:number}[]} */
    const edits = []

    for (const e of data.edits) {
      if (!e || typeof e !== 'object') continue
      const { x, y, z, t } = e
      if (![x, y, z].every((n) => Number.isInteger(n))) continue
      if (t === 0) {
        this.set(x, y, z, 0)
        edits.push({ x, y, z, t: 0 })
      } else if (isSolidType(t)) {
        this.set(x, y, z, t)
        edits.push({ x, y, z, t })
      }
    }

    return edits
  }

  saveEdits(edits) {
    // edits: array of {x,y,z,t}
    localStorage.setItem(this._storageKey, JSON.stringify({ edits }))
  }

  // Helper to keep an edit list in sync
  applyEdit(edits, x, y, z, t) {
    const idx = edits.findIndex((e) => e.x === x && e.y === y && e.z === z)
    if (idx >= 0) edits[idx] = { x, y, z, t }
    else edits.push({ x, y, z, t })
  }
}
