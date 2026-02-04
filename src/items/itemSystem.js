import * as THREE from 'three'
import { WORLD, isCollidableType, worldToCell } from '../voxel/constants.js'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

const topSolidYAt = (world, x, z) => {
  const cx = worldToCell(x)
  const cz = worldToCell(z)
  if (cx < 0 || cz < 0 || cx >= WORLD.sizeX || cz >= WORLD.sizeZ) return null

  for (let y = WORLD.sizeY - 1; y >= 0; y--) {
    if (isCollidableType(world.get(cx, y, cz))) return y
  }
  return null
}

const makeAppleMesh = () => {
  const group = new THREE.Group()

  const appleMat = new THREE.MeshStandardMaterial({
    color: 0xd32f2f,
    roughness: 0.55,
    metalness: 0.0,
  })
  const highlightMat = new THREE.MeshStandardMaterial({
    color: 0xffebee,
    roughness: 0.2,
    metalness: 0.0,
    transparent: true,
    opacity: 0.65,
  })

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16), appleMat)
  body.castShadow = true
  group.add(body)

  const shine = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), highlightMat)
  shine.position.set(0.09, 0.06, 0.12)
  shine.castShadow = false
  group.add(shine)

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8),
    new THREE.MeshStandardMaterial({ color: 0x4e342e, roughness: 0.9 })
  )
  stem.position.set(0, 0.2, 0)
  stem.rotation.z = 0.22
  stem.castShadow = true
  group.add(stem)

  const leaf = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 10, 10, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.8 })
  )
  leaf.scale.set(1.2, 0.55, 0.2)
  leaf.position.set(0.08, 0.18, 0.02)
  leaf.rotation.z = -0.5
  leaf.castShadow = true
  group.add(leaf)

  return group
}

export class ItemSystem {
  constructor({ world, scene }) {
    this.world = world
    this.scene = scene

    /** @type {{id:number, kind:'apple', pos:THREE.Vector3, vel:THREE.Vector3, mesh:THREE.Object3D, spin:number}[]} */
    this.items = []
    this.nextId = 1
  }

  shiftWrap(dx, dz) {
    if (!Number.isFinite(dx) || !Number.isFinite(dz)) return
    const sX = WORLD.sizeX
    const sZ = WORLD.sizeZ
    const wrapF = (v, size) => {
      let n = v
      while (n < 0) n += size
      while (n >= size) n -= size
      return n
    }

    for (const it of this.items) {
      it.pos.x = wrapF(it.pos.x + dx, sX)
      it.pos.z = wrapF(it.pos.z + dz, sZ)
      it.mesh.position.copy(it.pos)
    }
  }

  clear() {
    for (const it of this.items) this.scene.remove(it.mesh)
    this.items.length = 0
  }

  spawnApple(aroundPos) {
    const pos = new THREE.Vector3(
      clamp(aroundPos.x + (Math.random() - 0.5) * 2.0, 2, WORLD.sizeX - 3),
      WORLD.sizeY - 2,
      clamp(aroundPos.z + (Math.random() - 0.5) * 2.0, 2, WORLD.sizeZ - 3)
    )

    const topY = topSolidYAt(this.world, pos.x, pos.z)
    pos.y = (topY === null ? 0 : topY + 1) + 0.35

    const mesh = makeAppleMesh()
    mesh.position.copy(pos)

    const item = {
      id: this.nextId++,
      kind: 'apple',
      pos,
      vel: new THREE.Vector3(0, 0, 0),
      mesh,
      spin: (Math.random() - 0.5) * 2,
    }

    this.scene.add(mesh)
    this.items.push(item)
    return item
  }

  update(dt) {
    const gravity = 18

    for (const it of this.items) {
      it.vel.y -= gravity * dt
      it.pos.addScaledVector(it.vel, dt)

      const topY = topSolidYAt(this.world, it.pos.x, it.pos.z)
      const groundY = (topY === null ? 0 : topY + 1) + 0.35
      if (it.pos.y <= groundY) {
        it.pos.y = groundY
        it.vel.y = 0
      }

      it.mesh.position.copy(it.pos)
      it.mesh.rotation.y += it.spin * dt
      it.mesh.position.y += Math.sin((performance.now() / 1000) * 2.2 + it.id) * 0.01
    }
  }

  pickupNear(playerPos, radius = 1.0) {
    let picked = 0
    const keep = []
    for (const it of this.items) {
      if (it.pos.distanceTo(playerPos) <= radius) {
        this.scene.remove(it.mesh)
        picked++
      } else {
        keep.push(it)
      }
    }
    this.items = keep
    return picked
  }
}
