import * as THREE from 'three'
import { BLOCK } from './constants.js'

// Generates a procedural texture atlas (no external assets).
// Layout is a 4x3 grid, each tile is `tileSize`.
//
// Row 0 (top):
//  [0,0] GrassTop  [1,0] GrassSide  [2,0] Dirt  [3,0] Stone
// Row 1 (bottom):
//  [0,1] Wood  [1,1] Leaves
//  [2,1] Sand  [3,1] Brick
// Row 2:
//  [0,2] Water  [1,2] Bed

const mulberry32 = (seed) => () => {
  let t = (seed += 0x6d2b79f5)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const clamp01 = (n) => Math.max(0, Math.min(1, n))

const tint = (hex, amt) => {
  const c = new THREE.Color(hex)
  c.offsetHSL(0, 0, amt)
  return `#${c.getHexString()}`
}

const fillNoise = (ctx, x0, y0, size, baseHex, seed) => {
  const rand = mulberry32(seed)
  ctx.fillStyle = baseHex
  ctx.fillRect(x0, y0, size, size)

  const img = ctx.getImageData(x0, y0, size, size)
  for (let i = 0; i < img.data.length; i += 4) {
    const n = rand()
    const d = Math.floor((n - 0.5) * 46)
    img.data[i + 0] = clamp01((img.data[i + 0] + d) / 255) * 255
    img.data[i + 1] = clamp01((img.data[i + 1] + d) / 255) * 255
    img.data[i + 2] = clamp01((img.data[i + 2] + d) / 255) * 255
  }
  ctx.putImageData(img, x0, y0)
}

const drawVignette = (ctx, x0, y0, size, strength = 0.2) => {
  const g = ctx.createRadialGradient(x0 + size / 2, y0 + size / 2, size * 0.2, x0 + size / 2, y0 + size / 2, size * 0.75)
  g.addColorStop(0, `rgba(0,0,0,0)`)
  g.addColorStop(1, `rgba(0,0,0,${strength})`)
  ctx.fillStyle = g
  ctx.fillRect(x0, y0, size, size)
}

const drawGrassSide = (ctx, x0, y0, size) => {
  // Base dirt
  fillNoise(ctx, x0, y0, size, '#8d6e63', 120)

  // Grass strip
  const strip = Math.floor(size * 0.28)
  const g = ctx.createLinearGradient(0, y0, 0, y0 + strip)
  g.addColorStop(0, '#5bd35d')
  g.addColorStop(1, '#2f8a34')
  ctx.fillStyle = g
  ctx.fillRect(x0, y0, size, strip)

  // Small blades
  ctx.fillStyle = 'rgba(255,255,255,0.05)'
  for (let i = 0; i < size * 2; i++) {
    const x = x0 + Math.floor(Math.random() * size)
    const y = y0 + Math.floor(Math.random() * strip)
    ctx.fillRect(x, y, 1, 2)
  }
}

const drawStone = (ctx, x0, y0, size) => {
  fillNoise(ctx, x0, y0, size, '#9e9e9e', 42)
  // Cracks
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'
  ctx.lineWidth = 1
  for (let i = 0; i < 10; i++) {
    const x = x0 + Math.random() * size
    const y = y0 + Math.random() * size
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (Math.random() - 0.5) * size * 0.6, y + (Math.random() - 0.5) * size * 0.6)
    ctx.stroke()
  }
}

const drawWood = (ctx, x0, y0, size) => {
  fillNoise(ctx, x0, y0, size, '#8b5a2b', 77)
  // Grain lines
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'
  ctx.lineWidth = Math.max(1, Math.floor(size / 96))
  for (let i = 0; i < 9; i++) {
    const y = y0 + Math.floor((i / 9) * size) + (Math.random() - 0.5) * 3
    ctx.beginPath()
    ctx.moveTo(x0, y)
    ctx.bezierCurveTo(x0 + size * 0.25, y + 2, x0 + size * 0.75, y - 2, x0 + size, y)
    ctx.stroke()
  }
}

const drawLeaves = (ctx, x0, y0, size) => {
  // Leafy green with clustered blobs
  fillNoise(ctx, x0, y0, size, '#2e7d32', 99)

  const blobs = Math.floor(size * 0.65)
  ctx.fillStyle = 'rgba(255,255,255,0.05)'
  for (let i = 0; i < blobs; i++) {
    const r = 1 + Math.floor(Math.random() * 3)
    const x = x0 + Math.floor(Math.random() * (size - r))
    const y = y0 + Math.floor(Math.random() * (size - r))
    ctx.fillRect(x, y, r, r)
  }

  ctx.fillStyle = 'rgba(0,0,0,0.06)'
  for (let i = 0; i < blobs * 0.7; i++) {
    const r = 1 + Math.floor(Math.random() * 2)
    const x = x0 + Math.floor(Math.random() * (size - r))
    const y = y0 + Math.floor(Math.random() * (size - r))
    ctx.fillRect(x, y, r, r)
  }
}

const drawSand = (ctx, x0, y0, size) => {
  fillNoise(ctx, x0, y0, size, '#e2cf7a', 141)
  // Speckles
  ctx.fillStyle = 'rgba(120,92,42,0.14)'
  for (let i = 0; i < size * 1.6; i++) {
    const x = x0 + Math.floor(Math.random() * size)
    const y = y0 + Math.floor(Math.random() * size)
    ctx.fillRect(x, y, 1, 1)
  }
}

const drawBrick = (ctx, x0, y0, size) => {
  fillNoise(ctx, x0, y0, size, '#b24a3a', 222)

  const mortar = 'rgba(235,227,215,0.55)'
  const brick = 'rgba(0,0,0,0.18)'
  const rows = 4
  const cols = 2
  const rowH = size / rows
  const colW = size / cols

  // Mortar grid
  ctx.fillStyle = mortar
  for (let r = 1; r < rows; r++) {
    const y = y0 + Math.floor(r * rowH)
    ctx.fillRect(x0, y, size, 2)
  }

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW / 2)
    for (let c = 0; c < cols; c++) {
      const x = x0 + Math.floor(c * colW + offset)
      ctx.fillRect(x, y0 + Math.floor(r * rowH), 2, Math.ceil(rowH))
    }
  }

  // Subtle brick edge shading
  ctx.strokeStyle = brick
  ctx.lineWidth = 1
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * rowH
    const offset = (r % 2) * (colW / 2)
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * colW + offset
      ctx.strokeRect(x + 1, y + 1, colW - 2, rowH - 2)
    }
  }
}

const drawWater = (ctx, x0, y0, size) => {
  // Deep blue base
  fillNoise(ctx, x0, y0, size, '#2b76c9', 333)

  // Soft vertical gradient (lighter near top)
  const g = ctx.createLinearGradient(0, y0, 0, y0 + size)
  g.addColorStop(0, 'rgba(160,220,255,0.40)')
  g.addColorStop(1, 'rgba(0,0,0,0.15)')
  ctx.fillStyle = g
  ctx.fillRect(x0, y0, size, size)

  // Wavy highlights
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  for (let i = 0; i < 8; i++) {
    const yy = y0 + Math.floor((i / 8) * size) + Math.floor(Math.random() * 3)
    const len = Math.floor(size * (0.45 + Math.random() * 0.45))
    const xx = x0 + Math.floor(Math.random() * (size - len))
    ctx.fillRect(xx, yy, len, 1)
  }

  drawVignette(ctx, x0, y0, size, 0.16)
}

const drawBed = (ctx, x0, y0, size) => {
  // Red blanket base
  fillNoise(ctx, x0, y0, size, '#b71c1c', 444)

  // Pillow strip
  const pillowH = Math.max(2, Math.floor(size * 0.28))
  ctx.fillStyle = '#f5f5f5'
  ctx.fillRect(x0, y0, size, pillowH)

  // Simple shading line between pillow and blanket
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  ctx.fillRect(x0, y0 + pillowH, size, 1)

  // A couple of "stitches"
  ctx.fillStyle = 'rgba(255,255,255,0.10)'
  for (let i = 0; i < 4; i++) {
    const yy = y0 + pillowH + Math.floor(((i + 1) / 5) * (size - pillowH))
    ctx.fillRect(x0 + 2, yy, size - 4, 1)
  }

  drawVignette(ctx, x0, y0, size, 0.18)
}

export const createAtlasTexture = ({ tileSize = 32 } = {}) => {
  const canvas = document.createElement('canvas')
  const cols = 4
  const rows = 3
  canvas.width = tileSize * cols
  canvas.height = tileSize * rows
  const ctx = canvas.getContext('2d', { willReadFrequently: true })

  // Helpers
  const tile = (tx, ty) => ({ x0: tx * tileSize, y0: ty * tileSize })

  // Grass top
  {
    const { x0, y0 } = tile(0, 0)
    fillNoise(ctx, x0, y0, tileSize, '#4caf50', 1)
    ctx.fillStyle = tint('#4caf50', 0.08)
    for (let i = 0; i < tileSize * 3; i++) {
      const x = x0 + Math.floor(Math.random() * tileSize)
      const y = y0 + Math.floor(Math.random() * tileSize)
      ctx.fillRect(x, y, 1, 1)
    }
    drawVignette(ctx, x0, y0, tileSize, 0.22)
  }

  // Grass side
  {
    const { x0, y0 } = tile(1, 0)
    drawGrassSide(ctx, x0, y0, tileSize)
    drawVignette(ctx, x0, y0, tileSize, 0.22)
  }

  // Dirt
  {
    const { x0, y0 } = tile(2, 0)
    fillNoise(ctx, x0, y0, tileSize, '#8d6e63', 2)
    drawVignette(ctx, x0, y0, tileSize, 0.18)
  }

  // Stone
  {
    const { x0, y0 } = tile(3, 0)
    drawStone(ctx, x0, y0, tileSize)
    drawVignette(ctx, x0, y0, tileSize, 0.2)
  }

  // Wood
  {
    const { x0, y0 } = tile(0, 1)
    drawWood(ctx, x0, y0, tileSize)
    drawVignette(ctx, x0, y0, tileSize, 0.22)
  }

  // Leaves
  {
    const { x0, y0 } = tile(1, 1)
    drawLeaves(ctx, x0, y0, tileSize)
    drawVignette(ctx, x0, y0, tileSize, 0.22)
  }

  // Sand
  {
    const { x0, y0 } = tile(2, 1)
    drawSand(ctx, x0, y0, tileSize)
    drawVignette(ctx, x0, y0, tileSize, 0.16)
  }

  // Brick
  {
    const { x0, y0 } = tile(3, 1)
    drawBrick(ctx, x0, y0, tileSize)
    drawVignette(ctx, x0, y0, tileSize, 0.2)
  }

  // Water
  {
    const { x0, y0 } = tile(0, 2)
    drawWater(ctx, x0, y0, tileSize)
  }

  // Bed
  {
    const { x0, y0 } = tile(1, 2)
    drawBed(ctx, x0, y0, tileSize)
  }

  // White (for city walls/ceilings)
  {
    const { x0, y0 } = tile(2, 2)
    fillNoise(ctx, x0, y0, tileSize, '#f5f5f5', 515)
    // subtle panel lines
    ctx.strokeStyle = 'rgba(0,0,0,0.06)'
    ctx.lineWidth = 1
    for (let i = 0; i < 5; i++) {
      const yy = y0 + Math.floor(((i + 1) / 6) * tileSize)
      ctx.beginPath()
      ctx.moveTo(x0 + 2, yy)
      ctx.lineTo(x0 + tileSize - 2, yy)
      ctx.stroke()
    }
    drawVignette(ctx, x0, y0, tileSize, 0.14)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.colorSpace = THREE.SRGBColorSpace

  const tileUV = (tileX, tileY) => {
    // UV origin is bottom-left in Three.js. Our canvas origin is top-left.
    // tileY: 0 is top row, 1 is bottom row.
    const u0 = tileX / cols
    const u1 = (tileX + 1) / cols
    const v1 = 1 - tileY / rows
    const v0 = 1 - (tileY + 1) / rows
    // Return an array for convenience (icons), but also attach named props (mesher).
    const uv = [u0, v0, u1, v1]
    uv.u0 = u0
    uv.v0 = v0
    uv.u1 = u1
    uv.v1 = v1
    return uv
  }

  const TILE = {
    GrassTop: tileUV(0, 0),
    GrassSide: tileUV(1, 0),
    Dirt: tileUV(2, 0),
    Stone: tileUV(3, 0),
    Wood: tileUV(0, 1),
    Leaves: tileUV(1, 1),
    Sand: tileUV(2, 1),
    Brick: tileUV(3, 1),
    Water: tileUV(0, 2),
    Bed: tileUV(1, 2),
    White: tileUV(2, 2),
  }

  const uvFor = (type, faceKind) => {
    // faceKind: 'top' | 'bottom' | 'side'
    switch (type) {
      case BLOCK.Grass:
        if (faceKind === 'top') return TILE.GrassTop
        if (faceKind === 'bottom') return TILE.Dirt
        return TILE.GrassSide
      case BLOCK.Dirt:
        return TILE.Dirt
      case BLOCK.Stone:
        return TILE.Stone
      case BLOCK.Wood:
        return TILE.Wood
      case BLOCK.Leaves:
        return TILE.Leaves
      case BLOCK.Sand:
        return TILE.Sand
      case BLOCK.Brick:
        return TILE.Brick
      case BLOCK.Water:
        return TILE.Water
      case BLOCK.Bed:
        return TILE.Bed
      case BLOCK.White:
        return TILE.White
      default:
        return TILE.Stone
    }
  }

  return { texture, uvFor, tileSize }
}
