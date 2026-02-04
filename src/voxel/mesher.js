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
  const positions = []
  const normals = []
  const uvs = []
  const colors = []
  const indices = []

  const x0 = cx * CHUNK.size
  const y0 = cy * CHUNK.size
  const z0 = cz * CHUNK.size

  let vertCount = 0

  const faceKind = (face) => {
    if (face.n[1] === 1) return 'top'
    if (face.n[1] === -1) return 'bottom'
    return 'side'
  }

  const addFace = (bx, by, bz, face, type) => {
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

    for (let i = 0; i < 4; i++) {
      const v = face.verts[i]
      positions.push(bx + v[0], by + v[1], bz + v[2])
      normals.push(nx, ny, nz)
      uvs.push(quadUV[i][0], quadUV[i][1])
      const s = face.shade
      colors.push(s, s, s)
    }

    indices.push(vertCount + 0, vertCount + 1, vertCount + 2)
    indices.push(vertCount + 0, vertCount + 2, vertCount + 3)
    vertCount += 4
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

        for (const face of faces) {
          const nx = face.n[0]
          const ny = face.n[1]
          const nz = face.n[2]

          const neighbor = world.get(wx + nx, wy + ny, wz + nz)
          // Roses shouldn't block faces.
          if (neighbor && neighbor !== BLOCK.Rose) continue
          addFace(wx, wy, wz, face, type)
        }
      }
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geom.setIndex(indices)
  geom.computeBoundingSphere()
  return geom
}
