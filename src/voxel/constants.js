export const WORLD = { sizeX: 48, sizeY: 256, sizeZ: 48 }
export const CHUNK = { size: 16 }

// Block types: 1 grass, 2 dirt, 3 stone, 4 wood
export const BLOCK = {
  Grass: 1,
  Dirt: 2,
  Stone: 3,
  Wood: 4,
  Leaves: 5,
  Sand: 6,
  Brick: 7,
  Rose: 8,
  Water: 9,
  Bed: 10,
  White: 11,
}

export const BLOCK_NAMES = {
  [BLOCK.Grass]: 'Grass',
  [BLOCK.Dirt]: 'Dirt',
  [BLOCK.Stone]: 'Stone',
  [BLOCK.Wood]: 'Wood',
  [BLOCK.Leaves]: 'Leaves',
  [BLOCK.Sand]: 'Sand',
  [BLOCK.Brick]: 'Brick',
  [BLOCK.Rose]: 'Rose',
  [BLOCK.Water]: 'Water',
  [BLOCK.Bed]: 'Bed',
  [BLOCK.White]: 'White',
}

export const isSolidType = (t) => typeof t === 'number' && t > 0

// Collidable blocks for player/mobs.
// (Plants like roses should not block movement.)
export const isCollidableType = (t) => typeof t === 'number' && t > 0 && t !== BLOCK.Rose && t !== BLOCK.Water

export const blockKey = (x, y, z) => `${x},${y},${z}`
export const parseBlockKey = (key) => {
  const [x, y, z] = key.split(',').map((n) => Number(n))
  return { x, y, z }
}

export const inBounds = (x, y, z) =>
  x >= 0 && x < WORLD.sizeX && y >= 0 && y < WORLD.sizeY && z >= 0 && z < WORLD.sizeZ

export const worldToCell = (v) => Math.floor(v + 0.5)

export const chunkCoord = (x) => Math.floor(x / CHUNK.size)
export const chunkKey = (cx, cy, cz) => `${cx},${cy},${cz}`
export const parseChunkKey = (key) => {
  const [cx, cy, cz] = key.split(',').map((n) => Number(n))
  return { cx, cy, cz }
}
