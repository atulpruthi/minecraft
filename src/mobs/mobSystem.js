import * as THREE from 'three'
import { WORLD, isCollidableType, worldToCell } from '../voxel/constants.js'

const randRange = (a, b) => a + Math.random() * (b - a)

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

const segmentPointDistanceSq = (a, b, p) => {
  const ab = new THREE.Vector3().subVectors(b, a)
  const ap = new THREE.Vector3().subVectors(p, a)
  const abLenSq = ab.lengthSq()
  if (abLenSq < 1e-9) return ap.lengthSq()
  let t = ap.dot(ab) / abLenSq
  t = Math.max(0, Math.min(1, t))
  const closest = a.clone().addScaledVector(ab, t)
  return closest.distanceToSquared(p)
}

// Global tuning: hostile monsters should feel slower/heavier.
const MONSTER_SPEED_MULT = 0.55

let _fireFx = null
const getFireFxShared = () => {
  if (_fireFx) return _fireFx

  const w = 64
  const h = 128
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.needsUpdate = true

  _fireFx = {
    w,
    h,
    canvas,
    ctx,
    tex,
    imageData: ctx.getImageData(0, 0, w, h),
    lastUpdateAt: 0,
  }
  return _fireFx
}

let _arrowShared = null
const getArrowShared = () => {
  if (_arrowShared) return _arrowShared
  const shaftGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.7, 6, 1)
  const tipGeo = new THREE.ConeGeometry(0.03, 0.08, 7, 1)
  const fletchGeo = new THREE.BoxGeometry(0.08, 0.04, 0.02)

  const shaftMat = new THREE.MeshStandardMaterial({ color: 0xc7b08a, roughness: 0.9 })
  const tipMat = new THREE.MeshStandardMaterial({ color: 0x7a7a7a, roughness: 0.6 })
  const fletchMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.85 })

  _arrowShared = { shaftGeo, tipGeo, fletchGeo, shaftMat, tipMat, fletchMat }
  return _arrowShared
}

const makeArrowMesh = () => {
  const g = new THREE.Group()
  const sh = getArrowShared()

  const shaft = new THREE.Mesh(sh.shaftGeo, sh.shaftMat)
  shaft.rotation.x = Math.PI / 2
  g.add(shaft)

  const tip = new THREE.Mesh(sh.tipGeo, sh.tipMat)
  tip.rotation.x = Math.PI / 2
  tip.position.z = -0.39
  g.add(tip)

  const f1 = new THREE.Mesh(sh.fletchGeo, sh.fletchMat)
  f1.position.z = 0.36
  f1.position.y = 0.02
  g.add(f1)

  const f2 = new THREE.Mesh(sh.fletchGeo, sh.fletchMat)
  f2.position.z = 0.36
  f2.rotation.z = Math.PI / 2
  f2.position.y = 0.02
  g.add(f2)

  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = false
    }
  })

  return g
}

const updateSharedFireTexture = (nowMs) => {
  const fx = getFireFxShared()
  if (nowMs - fx.lastUpdateAt < 75) return // ~13 FPS update; cheap but lively
  fx.lastUpdateAt = nowMs

  const { w, h } = fx
  const t = nowMs * 0.001
  const data = fx.imageData.data

  // Procedural fire: alpha is a tapered noisy cone; color ramps orange->yellow->white.
  // Small resolution keeps this fast.
  for (let y = 0; y < h; y++) {
    const yn = y / (h - 1)
    const inv = 1 - yn
    // Base flame power increases toward bottom; taper near top.
    const base = Math.max(0, inv * inv * 1.25 - 0.08)
    for (let x = 0; x < w; x++) {
      const xn = x / (w - 1)
      const cx = (xn - 0.5) * 2

      // 1D-ish turbulence across width with time
      const n1 = 0.5 + 0.5 * Math.sin(xn * 7.5 + t * 3.2 + Math.sin(xn * 13.0 - t * 2.6))
      const n2 = 0.5 + 0.5 * Math.sin(xn * 16.0 - t * 2.1 + Math.sin(xn * 5.2 + t * 3.9))

      const width = 0.55 + 0.35 * n1
      const edge = Math.abs(cx) / width
      const shape = Math.max(0, 1 - edge)

      // Break-up near the top (more flicker in upper half)
      const breakup = 0.75 + 0.25 * Math.sin((yn * 10.0 + t * 6.2) + (xn * 9.0 - t * 3.1))
      const alpha = clamp01(base * shape * (0.65 + 0.35 * n2) * (0.75 + 0.25 * breakup))

      // Color: hotter (whiter) near the top-center, orange near base/edges.
      const heat = clamp01((1 - yn) * 0.35 + (1 - Math.abs(cx)) * 0.65)
      const hot = clamp01((heat - 0.25) / 0.75)

      const r = 255
      const g = Math.round(90 + 165 * hot)
      const b = Math.round(10 + 170 * hot * hot)
      const a = Math.round(255 * alpha)

      const i = (y * w + x) * 4
      data[i + 0] = r
      data[i + 1] = g
      data[i + 2] = b
      data[i + 3] = a
    }
  }

  fx.ctx.putImageData(fx.imageData, 0, 0)
  fx.tex.needsUpdate = true
}

const makeFireFx = () => {
  const group = new THREE.Group()
  group.visible = false
  group.position.set(0, 0.1, 0)

  const tex = getFireFxShared().tex
  const mats = []
  const makeMat = (tint) => {
    const mat = new THREE.MeshBasicMaterial({
      color: tint,
      map: tex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
    mats.push(mat)
    return mat
  }

  // More volume than a simple cross.
  const planeGeo = new THREE.PlaneGeometry(0.9, 1.35)
  const planes = [
    { rot: 0, tint: 0xffc66a },
    { rot: Math.PI / 3, tint: 0xff9b2f },
    { rot: (2 * Math.PI) / 3, tint: 0xffc04d },
  ]
  for (const p of planes) {
    const m = new THREE.Mesh(planeGeo, makeMat(p.tint))
    m.position.y = 0.82
    m.rotation.y = p.rot
    group.add(m)
  }

  // Smaller core flame near the torso
  const coreGeo = new THREE.PlaneGeometry(0.62, 0.95)
  for (const rot of [Math.PI / 2, 0]) {
    const core = new THREE.Mesh(coreGeo, makeMat(0xffffff))
    core.position.y = 1.02
    core.rotation.y = rot
    core.material.opacity = 0.55
    group.add(core)
  }

  return { group, mats }
}

const topSolidYAt = (world, x, z) => {
  const cx = worldToCell(x)
  const cz = worldToCell(z)
  if (cx < 0 || cz < 0 || cx >= WORLD.sizeX || cz >= WORLD.sizeZ) return null

  for (let y = WORLD.sizeY - 1; y >= 0; y--) {
    if (isCollidableType(world.get(cx, y, cz))) return y
  }
  return null
}

const placeOnGround = (world, pos, height) => {
  const topY = topSolidYAt(world, pos.x, pos.z)
  if (topY === null) return false
  pos.y = topY + 1
  // Prevent spawning inside ceilings
  const headY = worldToCell(pos.y + height)
  if (headY >= 0 && headY < WORLD.sizeY && isCollidableType(world.get(worldToCell(pos.x), headY, worldToCell(pos.z)))) {
    pos.y = topY + 2
  }
  return true
}

const makeMobMesh = (kind) => {
  const group = new THREE.Group()

  const bodyMat = {
    sheep: new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 0.95 }),
    cow: new THREE.MeshStandardMaterial({ color: 0x7b4a2f, roughness: 0.95 }),
    zombie: new THREE.MeshStandardMaterial({ color: 0x4caf50, roughness: 0.9 }),
    skeleton: new THREE.MeshStandardMaterial({ color: 0xe6e6e6, roughness: 0.8 }),
    spider: new THREE.MeshStandardMaterial({ color: 0x202020, roughness: 0.95 }),
    villager: new THREE.MeshStandardMaterial({ color: 0x7a4a2a, roughness: 0.95 }),
  }[kind]

  const headMat = {
    sheep: new THREE.MeshStandardMaterial({ color: 0xe1e1e1, roughness: 0.95 }),
    cow: new THREE.MeshStandardMaterial({ color: 0x5b341f, roughness: 0.95 }),
    zombie: new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.9 }),
    skeleton: new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.75 }),
    spider: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 }),
    villager: new THREE.MeshStandardMaterial({ color: 0xd9b38c, roughness: 0.9 }),
  }[kind]

  const accentMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.9 })

  if (kind === 'villager') {
    // Humanoid/biped villager
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.86, 0.34), bodyMat)
    torso.position.set(0, 1.0, 0)
    group.add(torso)

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.48), headMat)
    head.position.set(0, 1.55, 0)
    group.add(head)

    // Nose
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.18), headMat)
    nose.position.set(0, -0.02, -0.34)
    head.add(nose)

    // Unibrow
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.02), accentMat)
    brow.position.set(0, 0.12, -0.24)
    head.add(brow)

    // Robe arms (held forward slightly)
    const armGeo = new THREE.BoxGeometry(0.18, 0.72, 0.18)
    for (const sx of [-0.42, 0.42]) {
      const arm = new THREE.Mesh(armGeo, bodyMat)
      arm.position.set(sx, 1.05, -0.06)
      group.add(arm)
    }

    // Legs
    const legGeo = new THREE.BoxGeometry(0.22, 0.78, 0.24)
    for (const sx of [-0.16, 0.16]) {
      const leg = new THREE.Mesh(legGeo, accentMat)
      leg.position.set(sx, 0.4, 0)
      group.add(leg)
    }

    group.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true
        o.receiveShadow = false
      }
    })

    return group
  }

  if (kind === 'zombie') {
    // Humanoid/biped zombie
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.8, 0.32), bodyMat)
    torso.position.set(0, 1.0, 0)
    group.add(torso)

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.48), headMat)
    head.position.set(0, 1.55, 0)
    group.add(head)

    // Eyes
    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 })
    const eyePupilMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 })
    const eyeWhiteGeo = new THREE.BoxGeometry(0.08, 0.08, 0.02)
    const eyePupilGeo = new THREE.BoxGeometry(0.03, 0.03, 0.02)
    for (const sx of [-0.11, 0.11]) {
      const eyeWhite = new THREE.Mesh(eyeWhiteGeo, eyeWhiteMat)
      eyeWhite.position.set(sx, 0.06, -0.25)
      head.add(eyeWhite)

      const pupil = new THREE.Mesh(eyePupilGeo, eyePupilMat)
      pupil.position.set(0, 0, -0.011)
      eyeWhite.add(pupil)
    }

    // Arms: raised forward (Minecraft-style) ~90°
    const armGeo = new THREE.BoxGeometry(0.18, 0.72, 0.18)
    for (const sx of [-0.42, 0.42]) {
      const shoulder = new THREE.Group()
      shoulder.position.set(sx, 1.32, -0.1)
      shoulder.rotation.x = -Math.PI / 2
      group.add(shoulder)

      const arm = new THREE.Mesh(armGeo, headMat)
      arm.position.set(0, -0.36, 0)
      shoulder.add(arm)
    }

    const legGeo = new THREE.BoxGeometry(0.2, 0.78, 0.22)
    for (const sx of [-0.16, 0.16]) {
      const leg = new THREE.Mesh(legGeo, accentMat)
      leg.position.set(sx, 0.4, 0)
      group.add(leg)
    }

    group.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true
        o.receiveShadow = false
      }
    })

    return group
  }

  if (kind === 'skeleton') {
    // Humanoid/biped skeleton (simple)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.78, 0.28), bodyMat)
    torso.position.set(0, 1.02, 0)
    group.add(torso)

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), headMat)
    head.position.set(0, 1.55, 0)
    group.add(head)

    // Eyes (dark sockets)
    const eyeGeo = new THREE.BoxGeometry(0.08, 0.08, 0.02)
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 })
    for (const sx of [-0.11, 0.11]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat)
      eye.position.set(sx, 0.05, -0.24)
      head.add(eye)
    }

    const armGeo = new THREE.BoxGeometry(0.14, 0.72, 0.14)
    for (const sx of [-0.38, 0.38]) {
      const arm = new THREE.Mesh(armGeo, bodyMat)
      arm.position.set(sx, 1.05, 0)
      group.add(arm)
    }

    // Bow (simple blocky bow) in the right hand area
    const bowMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.9 })
    const bow = new THREE.Group()
    bow.position.set(0.44, 1.08, -0.08)
    bow.rotation.set(0, -0.35, -0.15)
    const bowSide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.06), bowMat)
    bow.add(bowSide)
    const bowTop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.06), bowMat)
    bowTop.position.y = 0.28
    bow.add(bowTop)
    const bowBot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.06), bowMat)
    bowBot.position.y = -0.28
    bow.add(bowBot)
    const stringMat = new THREE.MeshStandardMaterial({ color: 0xe6e6e6, roughness: 0.9, emissive: 0x000000 })
    const string = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.62, 0.02), stringMat)
    string.position.x = -0.045
    bow.add(string)
    group.add(bow)

    const legGeo = new THREE.BoxGeometry(0.16, 0.78, 0.16)
    for (const sx of [-0.14, 0.14]) {
      const leg = new THREE.Mesh(legGeo, bodyMat)
      leg.position.set(sx, 0.4, 0)
      group.add(leg)
    }

    group.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true
        o.receiveShadow = false
      }
    })
    return group
  }

  if (kind === 'spider') {
    // Spider: low body + 8 legs
    const abdomen = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.32, 0.9), bodyMat)
    abdomen.position.set(0, 0.55, 0.1)
    group.add(abdomen)

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.26, 0.55), headMat)
    head.position.set(0, 0.55, 0.62)
    group.add(head)

    // Red eyes
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xff2b2b, roughness: 0.6, emissive: 0x7a0000, emissiveIntensity: 0.65 })
    const eyeGeo = new THREE.BoxGeometry(0.06, 0.06, 0.02)
    for (const sx of [-0.16, -0.06, 0.06, 0.16]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat)
      eye.position.set(sx, 0.02, -0.29)
      head.add(eye)
    }

    const legGeo = new THREE.BoxGeometry(0.55, 0.1, 0.1)
    const legPairs = [
      { z: 0.58, yaw: 0.55 },
      { z: 0.28, yaw: 0.25 },
      { z: -0.02, yaw: -0.25 },
      { z: -0.32, yaw: -0.55 },
    ]
    for (const side of [-1, 1]) {
      for (const p of legPairs) {
        const leg = new THREE.Mesh(legGeo, bodyMat)
        leg.position.set(0.48 * side, 0.48, p.z)
        leg.rotation.y = (side > 0 ? -1 : 1) * (Math.PI / 2 + p.yaw)
        group.add(leg)
      }
    }

    group.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true
        o.receiveShadow = false
      }
    })
    return group
  }

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 1.3), bodyMat)
  body.position.set(0, 0.6, 0)
  body.castShadow = true
  body.receiveShadow = false
  group.add(body)

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), headMat)
  head.position.set(0, 0.8, 0.85)
  head.castShadow = true
  group.add(head)

  // Legs
  const legGeo = new THREE.BoxGeometry(0.18, 0.5, 0.18)
  const legOffsets = [
    [-0.3, 0.25, -0.45],
    [0.3, 0.25, -0.45],
    [-0.3, 0.25, 0.45],
    [0.3, 0.25, 0.45],
  ]
  for (const o of legOffsets) {
    const leg = new THREE.Mesh(legGeo, accentMat)
    leg.position.set(o[0], o[1], o[2])
    leg.castShadow = true
    group.add(leg)
  }

  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = false
    }
  })

  return group
}

const isUnderOpenSky = (world, x, y, z) => {
  const cx = worldToCell(x)
  const cy = worldToCell(y)
  const cz = worldToCell(z)
  if (cx < 0 || cz < 0 || cx >= WORLD.sizeX || cz >= WORLD.sizeZ) return false

  for (let ty = Math.min(WORLD.sizeY - 1, cy); ty < WORLD.sizeY; ty++) {
    if (isCollidableType(world.get(cx, ty, cz))) return false
  }
  return true
}

export class MobSystem {
  constructor({ world, scene }) {
    this.world = world
    this.scene = scene

    /** @type {{id:number, kind:'sheep'|'cow'|'zombie'|'skeleton'|'spider'|'villager', pos:THREE.Vector3, vel:THREE.Vector3, yaw:number, hp:number, maxHp:number, speed:number, aggroRange:number, attackRange:number, attackCooldown:number, attackTimer:number, wanderTimer:number, wanderDir:THREE.Vector2, mesh:THREE.Object3D, burning:boolean, burnTick:number, burnTime:number, fireLight:THREE.PointLight|null, fireFx:THREE.Object3D|null, fireFxMats:THREE.Material[], burnMats:THREE.MeshStandardMaterial[]}[]} */
    this.mobs = []
    this.nextId = 1

    /** @type {{pos:THREE.Vector3, vel:THREE.Vector3, ttl:number, mesh:THREE.Object3D, shooterKind:string}[]} */
    this.projectiles = []

    this._raycaster = new THREE.Raycaster()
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

    for (const m of this.mobs) {
      m.pos.x = wrapF(m.pos.x + dx, sX)
      m.pos.z = wrapF(m.pos.z + dz, sZ)
      m.mesh.position.copy(m.pos)
    }
  }

  count(kind) {
    return this.mobs.reduce((acc, m) => acc + (m.kind === kind ? 1 : 0), 0)
  }

  despawnKindFarFrom(kind, playerPos, maxDistance, maxToRemove = Infinity) {
    let removed = 0
    // Remove farthest-first
    const candidates = this.mobs
      .filter((m) => m.kind === kind)
      .map((m) => ({ m, d: m.pos.distanceTo(playerPos) }))
      .filter((x) => x.d > maxDistance)
      .sort((a, b) => b.d - a.d)

    for (const c of candidates) {
      if (removed >= maxToRemove) break
      this.scene.remove(c.m.mesh)
      this.mobs = this.mobs.filter((mm) => mm !== c.m)
      removed++
    }
    return removed
  }

  spawn(kind, aroundPos, { radius = 10 } = {}) {
    const pos = new THREE.Vector3(
      clamp(aroundPos.x + randRange(-radius, radius), 2, WORLD.sizeX - 3),
      WORLD.sizeY - 2,
      clamp(aroundPos.z + randRange(-radius, radius), 2, WORLD.sizeZ - 3)
    )

    const cfg =
      kind === 'zombie'
        ? { hp: 14, speed: 0.85 * MONSTER_SPEED_MULT, aggroRange: 12, attackRange: 1.2, attackCooldown: 0.75 }
        : kind === 'skeleton'
          ? { hp: 12, speed: 1.0 * MONSTER_SPEED_MULT, aggroRange: 14, attackRange: 1.1, attackCooldown: 0.9 }
          : kind === 'spider'
            ? { hp: 16, speed: 1.55 * MONSTER_SPEED_MULT, aggroRange: 10, attackRange: 1.05, attackCooldown: 0.7 }
            : kind === 'villager'
              ? { hp: 12, speed: 1.35, aggroRange: 0, attackRange: 0, attackCooldown: 0 }
              : { hp: 10, speed: 2.0, aggroRange: 0, attackRange: 0, attackCooldown: 0 }

    const mesh = makeMobMesh(kind)
    mesh.position.copy(pos)

    const mob = {
      id: this.nextId++,
      kind,
      pos,
      vel: new THREE.Vector3(),
      yaw: randRange(-Math.PI, Math.PI),
      hp: cfg.hp,
      maxHp: cfg.hp,
      speed: cfg.speed,
      aggroRange: cfg.aggroRange,
      attackRange: cfg.attackRange,
      attackCooldown: cfg.attackCooldown,
      attackTimer: randRange(0, cfg.attackCooldown),
      wanderTimer: randRange(0.2, 2.2),
      wanderDir: new THREE.Vector2(randRange(-1, 1), randRange(-1, 1)).normalize(),
      mesh,
      burning: false,
      burnTick: 0,
      burnTime: 0,
      fireLight: null,
      fireFx: null,
      fireFxMats: [],
      burnMats: [],
    }

    if (kind === 'zombie' || kind === 'skeleton') {
      // Fire FX toggled by daylight burning (zombies + skeletons)
      const fire = new THREE.PointLight(0xff6d00, 0, 6.5)
      fire.position.set(0, 1.05, 0)
      fire.castShadow = false
      mob.mesh.add(fire)
      mob.fireLight = fire

      const fx = makeFireFx()
      mob.mesh.add(fx.group)
      mob.fireFx = fx.group
      mob.fireFxMats = fx.mats

      mob.mesh.traverse((o) => {
        if (!o.isMesh) return
        const mat = o.material
        if (mat && mat.isMeshStandardMaterial) mob.burnMats.push(mat)
      })
    }

    // Ground it
    placeOnGround(this.world, mob.pos, 1.5)
    mob.mesh.position.copy(mob.pos)
    this.scene.add(mob.mesh)
    this.mobs.push(mob)
    return mob
  }

  seed(aroundPos, { animals = true, zombies = true } = {}) {
    if (animals) {
      for (let i = 0; i < 6; i++) this.spawn('sheep', aroundPos)
      for (let i = 0; i < 4; i++) this.spawn('cow', aroundPos)
    }
    if (zombies) {
      for (let i = 0; i < 5; i++) this.spawn('zombie', aroundPos)
    }
  }

  clear() {
    for (const m of this.mobs) this.scene.remove(m.mesh)
    this.mobs.length = 0

    for (const p of this.projectiles) this.scene.remove(p.mesh)
    this.projectiles.length = 0
  }

  _spawnArrow(fromPos, dir, shooterKind = 'skeleton') {
    const d = dir.clone()
    d.y *= 0.6
    if (d.lengthSq() < 0.0001) return
    d.normalize()

    const arrow = makeArrowMesh()
    arrow.position.copy(fromPos)

    const speed = 13.5
    const vel = d.multiplyScalar(speed)

    // Point arrow along velocity (arrow model points along -Z)
    const fwd = vel.clone().normalize()
    const yaw = Math.atan2(fwd.x, fwd.z)
    const pitch = -Math.atan2(fwd.y, Math.hypot(fwd.x, fwd.z))
    arrow.rotation.set(pitch, yaw, 0)

    this.scene.add(arrow)
    this.projectiles.push({ pos: fromPos.clone(), vel, ttl: 4.0, mesh: arrow, shooterKind })
  }

  update(dt, playerPos, { dealDamageToPlayer } = {}) {
    const gravity = 18.0

    // Projectiles update (skeleton arrows)
    if (this.projectiles.length) {
      const playerHead = new THREE.Vector3(playerPos.x, playerPos.y + 1.35, playerPos.z)
      const playerHitR = 0.75
      const toRemove = []
      for (const p of this.projectiles) {
        p.ttl -= dt
        if (p.ttl <= 0) {
          toRemove.push(p)
          continue
        }

        // Arrow flight
        const prev = p.pos.clone()
        p.vel.y -= 7.5 * dt
        p.pos.addScaledVector(p.vel, dt)
        p.mesh.position.copy(p.pos)

        // Orient along velocity
        const vv = p.vel
        if (vv.lengthSq() > 0.0001) {
          const fwd = vv.clone().normalize()
          const yaw = Math.atan2(fwd.x, fwd.z)
          const pitch = -Math.atan2(fwd.y, Math.hypot(fwd.x, fwd.z))
          p.mesh.rotation.set(pitch, yaw, 0)
        }

        // Hit player (segment test to avoid tunneling)
        if (segmentPointDistanceSq(prev, p.pos, playerHead) < playerHitR * playerHitR) {
          if (dealDamageToPlayer) dealDamageToPlayer(2)
          toRemove.push(p)
          continue
        }

        // Hit blocks
        const cx = worldToCell(p.pos.x)
        const cy = worldToCell(p.pos.y)
        const cz = worldToCell(p.pos.z)
        if (cx >= 0 && cy >= 0 && cz >= 0 && cx < WORLD.sizeX && cy < WORLD.sizeY && cz < WORLD.sizeZ) {
          if (isCollidableType(this.world.get(cx, cy, cz))) {
            toRemove.push(p)
            continue
          }
        }

        // Fell too far
        if (p.pos.y < -10) toRemove.push(p)
      }

      if (toRemove.length) {
        for (const p of toRemove) {
          this.scene.remove(p.mesh)
          const idx = this.projectiles.indexOf(p)
          if (idx >= 0) this.projectiles.splice(idx, 1)
        }
      }
    }

    for (const m of this.mobs) {
      m.attackTimer = Math.max(0, m.attackTimer - dt)

      // Basic AI
      const toPlayer = new THREE.Vector3().subVectors(playerPos, m.pos)
      const dist = toPlayer.length()

      let desired = new THREE.Vector3(0, 0, 0)

      if ((m.kind === 'zombie' || m.kind === 'skeleton' || m.kind === 'spider') && dist < m.aggroRange) {
        toPlayer.y = 0
        const dir = toPlayer.lengthSq() > 0.0001 ? toPlayer.clone().normalize() : new THREE.Vector3(0, 0, 1)

        if (m.kind === 'skeleton') {
          // Ranged: keep some distance and shoot arrows.
          if (dist < 6.0) desired.copy(dir).multiplyScalar(-1)
          else if (dist > 10.0) desired.copy(dir)
          else {
            // light strafe
            desired.set(-dir.z, 0, dir.x).multiplyScalar(m.id % 2 ? 0.45 : -0.45)
          }

          // Shoot when within range (unlimited arrows)
          if (m.attackTimer <= 0 && dist < 16.0 && dist > 2.5) {
            const from = new THREE.Vector3(m.pos.x, m.pos.y + 1.35, m.pos.z)
            const aim = new THREE.Vector3(playerPos.x, playerPos.y + 1.35, playerPos.z).sub(from)
            this._spawnArrow(from.addScaledVector(dir, 0.45), aim, 'skeleton')
            m.attackTimer = Math.max(0.9, m.attackCooldown)
          }
        } else {
          // Melee monsters
          desired.copy(dir)
          if (dist < m.attackRange && m.attackTimer <= 0) {
            if (dealDamageToPlayer) dealDamageToPlayer(1)
            m.attackTimer = m.attackCooldown
          }
        }
      } else {
        // Wander
        m.wanderTimer -= dt
        if (m.wanderTimer <= 0) {
          m.wanderTimer = randRange(1.0, 3.5)
          m.wanderDir.set(randRange(-1, 1), randRange(-1, 1))
          if (m.wanderDir.lengthSq() < 0.01) m.wanderDir.set(1, 0)
          m.wanderDir.normalize()
        }
        desired.set(m.wanderDir.x, 0, m.wanderDir.y)
      }

      // Movement + gravity
      const accel = m.kind === 'zombie' || m.kind === 'skeleton' || m.kind === 'spider' ? 4.5 : 9.0
      m.vel.x += (desired.x * m.speed - m.vel.x) * accel * dt
      m.vel.z += (desired.z * m.speed - m.vel.z) * accel * dt
      m.vel.y -= gravity * dt

      // Integrate
      const next = m.pos.clone().addScaledVector(m.vel, dt)

      // Keep in world
      next.x = clamp(next.x, 1, WORLD.sizeX - 2)
      next.z = clamp(next.z, 1, WORLD.sizeZ - 2)

      // Ground / collision (simple): stand on highest block at cell
      const topY = topSolidYAt(this.world, next.x, next.z)
      const groundY = topY === null ? 0 : topY + 1
      if (next.y <= groundY) {
        next.y = groundY
        m.vel.y = 0
      }

      // Prevent walking into solid blocks at feet height
      const cellX = worldToCell(next.x)
      const cellZ = worldToCell(next.z)
      const feetY = worldToCell(next.y)
      if (
        isCollidableType(this.world.get(cellX, feetY, cellZ)) ||
        isCollidableType(this.world.get(cellX, feetY + 1, cellZ))
      ) {
        // bounce back a bit
        next.x = m.pos.x
        next.z = m.pos.z
        m.vel.x *= -0.25
        m.vel.z *= -0.25
      }

      m.pos.copy(next)

      // Face direction
      const fwd = new THREE.Vector3(m.vel.x, 0, m.vel.z)
      if (fwd.lengthSq() > 0.01) {
        m.yaw = Math.atan2(fwd.x, fwd.z)
      }
      m.mesh.position.copy(m.pos)
      m.mesh.rotation.y = m.yaw
    }
  }

  applyDaylight(dt, sunHeight) {
    // Zombies + skeletons burn when the sun is up (morning/day) if under open sky.
    // sunHeight: -1..1. Consider > 0 as "sun is above horizon".
    const isMorningOrDay = sunHeight > 0.0

    for (const m of [...this.mobs]) {
      if (m.kind !== 'zombie' && m.kind !== 'skeleton') continue

      const headY = m.pos.y + 1.2
      const exposed = isMorningOrDay && isUnderOpenSky(this.world, m.pos.x, headY, m.pos.z)

      if (exposed !== m.burning) {
        m.burning = exposed
        m.burnTick = 0
        m.burnTime = 0

        if (m.fireLight) m.fireLight.intensity = exposed ? 1.8 : 0
        if (m.fireFx) m.fireFx.visible = exposed
        for (const mat of m.burnMats) {
          if (!mat.emissive) continue
          mat.emissive.set(exposed ? 0xff3d00 : 0x000000)
          mat.emissiveIntensity = exposed ? 0.35 : 0
        }
      }

      if (!m.burning) continue

      updateSharedFireTexture(performance.now())

      m.burnTick += dt

      // Ensure death after 2 seconds of burning.
      m.burnTime += dt
      if (m.burnTime >= 2.0) {
        this.damage(m, m.hp)
        continue
      }

      // Light damage + visual flicker while burning
      while (m.burnTick >= 0.25) {
        m.burnTick -= 0.25
        this.damage(m, 1)
        if (!this.mobs.includes(m)) break
      }

      if (m.fireLight) {
        m.fireLight.intensity = 1.6 + Math.sin(performance.now() / 60) * 0.35
      }

      if (m.fireFx && m.fireFxMats?.length) {
        const t = performance.now()
        const flicker = 0.78 + 0.22 * Math.sin(t / 45 + m.id * 1.7) + 0.06 * Math.sin(t / 13 + m.id * 3.1)
        const swell = 0.95 + 0.16 * Math.sin(t / 80 + m.id * 0.9)
        m.fireFx.scale.set(1.0, swell, 1.0)
        m.fireFx.rotation.y = 0.25 * Math.sin(t / 240 + m.id)
        for (const mat of m.fireFxMats) {
          if (!mat) continue
          mat.opacity = 0.58 * flicker
        }
      }
    }
  }

  raycastHit(raycaster, maxDistance = 4.5) {
    const meshes = this.mobs.map((m) => m.mesh)
    raycaster.far = maxDistance
    const hits = raycaster.intersectObjects(meshes, true)
    if (hits.length === 0) return null

    // Find owning mob by walking up parents
    let obj = hits[0].object
    while (obj && obj.parent) {
      const mob = this.mobs.find((m) => m.mesh === obj)
      if (mob) return mob
      obj = obj.parent
    }

    // Fallback: check by top-level ancestor
    const root = hits[0].object
    const top = root.parent ? root.parent : root
    return this.mobs.find((m) => m.mesh === top) ?? null
  }

  damage(mob, amount) {
    mob.hp -= amount
    if (mob.hp <= 0) {
      this.scene.remove(mob.mesh)
      this.mobs = this.mobs.filter((m) => m !== mob)
      return true
    }
    return false
  }
}
