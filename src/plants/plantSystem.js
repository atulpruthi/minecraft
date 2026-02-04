import * as THREE from 'three'
import { BLOCK, WORLD, chunkCoord, chunkKey, parseBlockKey, worldToCell, isCollidableType } from '../voxel/constants.js'

const clamp01 = (n) => Math.max(0, Math.min(1, n))

const roseTexture = (() => {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  // Transparent background
  ctx.clearRect(0, 0, size, size)

  // Stem
  ctx.fillStyle = 'rgba(46, 125, 50, 0.95)'
  ctx.fillRect(30, 26, 4, 30)
  ctx.fillRect(28, 38, 8, 4)

  // Leaves
  ctx.fillStyle = 'rgba(56, 142, 60, 0.95)'
  ctx.beginPath()
  ctx.ellipse(24, 44, 8, 4, -0.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.ellipse(40, 40, 8, 4, 0.5, 0, Math.PI * 2)
  ctx.fill()

  // Petals (layered circles)
  const petals = [
    { x: 32, y: 22, r: 10, c: 'rgba(229, 57, 53, 0.95)' },
    { x: 26, y: 22, r: 8, c: 'rgba(198, 40, 40, 0.95)' },
    { x: 38, y: 22, r: 8, c: 'rgba(198, 40, 40, 0.95)' },
    { x: 32, y: 16, r: 7, c: 'rgba(239, 83, 80, 0.95)' },
    { x: 32, y: 24, r: 7, c: 'rgba(183, 28, 28, 0.95)' },
  ]

  for (const p of petals) {
    ctx.fillStyle = p.c
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
    ctx.fill()
  }

  // Center highlight
  ctx.fillStyle = 'rgba(255, 235, 59, 0.85)'
  ctx.beginPath()
  ctx.arc(32, 22, 3.2, 0, Math.PI * 2)
  ctx.fill()

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  return tex
})()

const makeRoseMaterial = () => {
  const m = new THREE.MeshStandardMaterial({
    map: roseTexture,
    transparent: true,
    alphaTest: 0.35,
    roughness: 1.0,
    metalness: 0.0,
    side: THREE.DoubleSide,
  })
  return m
}

const makeRoseMesh = () => {
  const group = new THREE.Group()
  const geo = new THREE.PlaneGeometry(0.9, 0.9)
  const mat = makeRoseMaterial()

  const a = new THREE.Mesh(geo, mat)
  const b = new THREE.Mesh(geo, mat)
  a.rotation.y = Math.PI / 4
  b.rotation.y = -Math.PI / 4
  a.position.y = 0.45
  b.position.y = 0.45

  group.add(a)
  group.add(b)

  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false
      o.receiveShadow = false
    }
  })

  return group
}

export class PlantSystem {
  constructor({ world, scene }) {
    this.world = world
    this.scene = scene

    /** @type {Map<string, THREE.Object3D>} */
    this._plants = new Map()

    /** @type {THREE.Object3D[]} */
    this._pickables = []

    this.scanWorld()
  }

  getPickables() {
    return this._pickables
  }

  clear() {
    for (const o of this._plants.values()) this.scene.remove(o)
    this._plants.clear()
    this._pickables.length = 0
  }

  scanWorld() {
    this.clear()

    for (const k of this.world.blocks.keys()) {
      const { x, y, z } = parseBlockKey(k)
      const t = this.world.get(x, y, z)
      if (t !== BLOCK.Rose) continue
      this._addRose(x, y, z)
    }
  }

  onBlockSet(x, y, z, t) {
    const key = `${x},${y},${z}`
    const existing = this._plants.get(key)

    if (t === BLOCK.Rose) {
      if (!existing) this._addRose(x, y, z)
      return
    }

    if (existing) {
      this.scene.remove(existing)
      this._plants.delete(key)
      this._pickables = this._pickables.filter((o) => o !== existing)
    }
  }

  _addRose(x, y, z) {
    // Only place roses on solid ground; ignore if floating in air (shouldn't happen).
    const groundT = this.world.get(x, y - 1, z)
    if (!isCollidableType(groundT)) return

    const rose = makeRoseMesh()
    rose.position.set(x, y, z)
    rose.userData = { plantBlock: { x, y, z } }

    this.scene.add(rose)
    this._plants.set(`${x},${y},${z}`, rose)
    this._pickables.push(rose)
  }
}
