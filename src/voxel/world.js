import {
  BLOCK,
  WORLD,
  blockKey,
  chunkCoord,
  chunkKey,
  inBounds,
  isSolidType,
} from './constants.js'

export const heightAt = (x, z) => {
  // Simple deterministic terrain (fast and dependency-free)
  const nx = (x - WORLD.sizeX / 2) * 0.18
  const nz = (z - WORLD.sizeZ / 2) * 0.18
  const h = 6 + 2.2 * Math.sin(nx) + 2.4 * Math.cos(nz) + 1.6 * Math.sin(nx * 0.7 + nz * 0.6)
  return Math.max(2, Math.min(WORLD.sizeY - 2, Math.floor(h)))
}

export class VoxelWorld {
  constructor() {
    /** @type {Map<string, number>} */
    this.blocks = new Map()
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
          const type = y === h ? BLOCK.Grass : y >= h - 2 ? BLOCK.Dirt : BLOCK.Stone
          this.blocks.set(blockKey(x, y, z), type)
        }

        // Occasionally place a rose on top of grass.
        // Deterministic hash so the same world always has the same flowers.
        const hash = ((x * 73856093) ^ (z * 19349663)) >>> 0
        const r = (hash % 10000) / 10000
        if (r < 0.018) {
          const ry = h + 1
          if (ry >= 0 && ry < WORLD.sizeY) {
            // Only if empty
            this.blocks.set(blockKey(x, ry, z), BLOCK.Rose)
          }
        }
      }
    }

    // A small tree
    const tx = Math.floor(WORLD.sizeX * 0.62)
    const tz = Math.floor(WORLD.sizeZ * 0.42)
    const ty = heightAt(tx, tz) + 1
    for (let i = 0; i < 4; i++) this.blocks.set(blockKey(tx, ty + i, tz), BLOCK.Wood)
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

  static storageKey() {
    return 'voxel_sandbox_v1'
  }

  loadEdits() {
    const raw = localStorage.getItem(VoxelWorld.storageKey())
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
    localStorage.setItem(VoxelWorld.storageKey(), JSON.stringify({ edits }))
  }

  // Helper to keep an edit list in sync
  applyEdit(edits, x, y, z, t) {
    const idx = edits.findIndex((e) => e.x === x && e.y === y && e.z === z)
    if (idx >= 0) edits[idx] = { x, y, z, t }
    else edits.push({ x, y, z, t })
  }
}
