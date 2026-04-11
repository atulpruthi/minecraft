import * as THREE from 'three'
import { BLOCK, CHUNK, WORLD } from './constants.js'

const faces = [
  // +X
  {
    n: [1, 0, 0],
    shade: 0.86,
    verts: [
      [0.5, -0.5, -0.5],
      [0.5, 0.5, -0.5],
      [0.5, 0.5, 0.5],
      [0.5, -0.5, 0.5],
    ],
  },
  // -X
  {
    n: [-1, 0, 0],
    shade: 0.86,
    verts: [
      [-0.5, -0.5, 0.5],
      [-0.5, 0.5, 0.5],
      [-0.5, 0.5, -0.5],
      [-0.5, -0.5, -0.5],
    ],
  },
  // +Y (top)
  {
    n: [0, 1, 0],
    shade: 1.0,
    verts: [
      [-0.5, 0.5, 0.5],
      [0.5, 0.5, 0.5],
      [0.5, 0.5, -0.5],
      [-0.5, 0.5, -0.5],
    ],
  },
  // -Y (bottom)
  {
    n: [0, -1, 0],
    shade: 0.62,
    verts: [
      [-0.5, -0.5, -0.5],
      [0.5, -0.5, -0.5],
      [0.5, -0.5, 0.5],
      [-0.5, -0.5, 0.5],
    ],
  },
  // +Z
  {
    n: [0, 0, 1],
    shade: 0.9,
    verts: [
      [0.5, -0.5, 0.5],
      [0.5, 0.5, 0.5],
      [-0.5, 0.5, 0.5],
      [-0.5, -0.5, 0.5],
    ],
  },
  // -Z
  {
    n: [0, 0, -1],
    shade: 0.9,
    verts: [
      [-0.5, -0.5, -0.5],
      [-0.5, 0.5, -0.5],
      [0.5, 0.5, -0.5],
      [0.5, -0.5, -0.5],
    ],
  },
]

export const buildChunkGeometry = (world, cx, cy, cz, uvFor) => {
  // Backwards-compatible wrapper: only returns solid geometry.
  return buildChunkGeometries(world, cx, cy, cz, uvFor).solid
}

export const buildChunkGeometries = (world, cx, cy, cz, uvFor) => {
  const positions = []
  const normals = []
  const uvs = []
  const colors = []
  const indices = []

  const waterPositions = []
  const waterNormals = []
  const waterUvs = []
  const waterColors = []
  const waterIndices = []

  const x0 = cx * CHUNK.size
  const y0 = cy * CHUNK.size
  const z0 = cz * CHUNK.size

  let vertCount = 0
  let waterVertCount = 0

  const faceKind = (face) => {
    if (face.n[1] === 1) return 'top'
    if (face.n[1] === -1) return 'bottom'
    return 'side'
  }

  const addFace = (bx, by, bz, face, type, { water = false } = {}) => {
    const { u0, v0, u1, v1 } = uvFor(type, faceKind(face))

    const nx = face.n[0]
    const ny = face.n[1]
    const nz = face.n[2]

    // Standard quad UVs (match vert order)
    const quadUV = [
      [u0, v0],
      [u0, v1],
      [u1, v1],
      [u1, v0],
    ]

    const outPositions = water ? waterPositions : positions
    const outNormals = water ? waterNormals : normals
    const outUvs = water ? waterUvs : uvs
    const outColors = water ? waterColors : colors

    // Water is slightly tinted by vertex color (still uses atlas texture).
    const baseShade = face.shade
    const tint = water ? [0.65, 0.85, 1.0] : [1.0, 1.0, 1.0]

    for (let i = 0; i < 4; i++) {
      const v = face.verts[i]
      outPositions.push(bx + v[0], by + v[1], bz + v[2])
      outNormals.push(nx, ny, nz)
      outUvs.push(quadUV[i][0], quadUV[i][1])

      const s = baseShade
      outColors.push(s * tint[0], s * tint[1], s * tint[2])
    }

    const outIndices = water ? waterIndices : indices
    const base = water ? waterVertCount : vertCount
    outIndices.push(base + 0, base + 1, base + 2)
    outIndices.push(base + 0, base + 2, base + 3)

    if (water) waterVertCount += 4
    else vertCount += 4
  }

  for (let x = 0; x < CHUNK.size; x++) {
    for (let y = 0; y < CHUNK.size; y++) {
      for (let z = 0; z < CHUNK.size; z++) {
        const wx = x0 + x
        const wy = y0 + y
        const wz = z0 + z

        if (wx < 0 || wy < 0 || wz < 0 || wx >= WORLD.sizeX || wy >= WORLD.sizeY || wz >= WORLD.sizeZ) {
          continue
        }

        const type = world.get(wx, wy, wz)
        if (!type) continue

        // Plants are rendered separately (as crossed planes)
        if (type === BLOCK.Rose) continue

        const isWater = type === BLOCK.Water

        for (const face of faces) {
          const nx = face.n[0]
          const ny = face.n[1]
          const nz = face.n[2]

          const neighbor = world.get(wx + nx, wy + ny, wz + nz)

          if (isWater) {
            // Water only renders faces against air (and plants). Avoid internal faces.
            if (neighbor && neighbor !== BLOCK.Rose) continue
            addFace(wx, wy, wz, face, type, { water: true })
          } else {
            // Solids render against air/plants/water.
            if (neighbor && neighbor !== BLOCK.Rose && neighbor !== BLOCK.Water) continue
            addFace(wx, wy, wz, face, type)
          }
        }
      }
    }
  }

  const solid = new THREE.BufferGeometry()
  solid.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  solid.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  solid.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  solid.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  solid.setIndex(indices)
  solid.computeBoundingSphere()

  const water = new THREE.BufferGeometry()
  water.setAttribute('position', new THREE.Float32BufferAttribute(waterPositions, 3))
  water.setAttribute('normal', new THREE.Float32BufferAttribute(waterNormals, 3))
  water.setAttribute('uv', new THREE.Float32BufferAttribute(waterUvs, 2))
  water.setAttribute('color', new THREE.Float32BufferAttribute(waterColors, 3))
  water.setIndex(waterIndices)
  water.computeBoundingSphere()

  return { solid, water }
}
