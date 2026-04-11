import * as THREE from 'three'
import { WORLD, BLOCK, isCollidableType, worldToCell } from '../voxel/constants.js'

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

const clamp01 = (n) => Math.max(0, Math.min(1, n))

const nearestBed = (world, fromPos, { radiusXZ = 14, radiusY = 8 } = {}) => {
  const cx = worldToCell(fromPos.x)
  const cy = worldToCell(fromPos.y)
  const cz = worldToCell(fromPos.z)

  let best = null
  let bestD2 = Infinity

  for (let x = cx - radiusXZ; x <= cx + radiusXZ; x++) {
    for (let z = cz - radiusXZ; z <= cz + radiusXZ; z++) {
      for (let y = cy - radiusY; y <= cy + radiusY; y++) {
        if (x < 0 || y < 0 || z < 0 || x >= WORLD.sizeX || y >= WORLD.sizeY || z >= WORLD.sizeZ) continue
        if (world.get(x, y, z) !== BLOCK.Bed) continue

        const dx = (x + 0.5) - fromPos.x
        const dy = (y + 0.5) - fromPos.y
        const dz = (z + 0.5) - fromPos.z
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 < bestD2) {
          bestD2 = d2
          best = { x, y, z }
        }
      }
    }
  }

  return best
}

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

let _chargeFx = null
const getChargeFxShared = () => {
  if (_chargeFx) return _chargeFx

  const w = 64
  const h = 64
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

  _chargeFx = {
    w,
    h,
    canvas,
    ctx,
    tex,
    lastUpdateAt: 0,
  }
  return _chargeFx
}

const updateSharedChargeTexture = (nowMs) => {
  const fx = getChargeFxShared()
  if (nowMs - fx.lastUpdateAt < 90) return // ~11 FPS; cheap flicker
  fx.lastUpdateAt = nowMs

  const { w, h, ctx } = fx
  const t = nowMs * 0.001

  ctx.clearRect(0, 0, w, h)

  // Background haze
  const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 4, w * 0.5, h * 0.5, w * 0.52)
  g.addColorStop(0, 'rgba(160,230,255,0.10)')
  g.addColorStop(1, 'rgba(160,230,255,0.0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)

  // Electric arcs: a few jagged polylines
  ctx.lineWidth = 2
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  const arcCount = 5
  for (let a = 0; a < arcCount; a++) {
    const phase = t * (2.0 + a * 0.35) + a * 9.1
    const cx = w * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(phase * 0.9)))
    const cy = h * (0.2 + 0.6 * (0.5 + 0.5 * Math.cos(phase * 1.1)))
    const len = 18 + (a % 3) * 10
    const steps = 7 + (a % 3)

    const ang = phase * 1.7
    const dx = Math.cos(ang)
    const dy = Math.sin(ang)
    const x0 = cx - dx * len * 0.5
    const y0 = cy - dy * len * 0.5

    ctx.beginPath()
    ctx.moveTo(x0, y0)
    for (let i = 1; i <= steps; i++) {
      const u = i / steps
      const x = x0 + dx * len * u + (Math.sin(phase * 3.0 + i * 4.2) * 2.4)
      const y = y0 + dy * len * u + (Math.cos(phase * 3.3 + i * 3.9) * 2.4)
      ctx.lineTo(x, y)
    }

    const alpha = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(phase * 2.4))
    ctx.strokeStyle = `rgba(180,245,255,${alpha.toFixed(3)})`
    ctx.stroke()

    // Core brighter line
    ctx.lineWidth = 1
    ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.5, alpha + 0.15).toFixed(3)})`
    ctx.stroke()
    ctx.lineWidth = 2
  }

  fx.tex.needsUpdate = true
}

const makeChargeFx = () => {
  const group = new THREE.Group()
  group.visible = true
  group.position.set(0, 0, 0)

  const tex = getChargeFxShared().tex
  const mats = []
  const makeMat = (tint) => {
    const mat = new THREE.MeshBasicMaterial({
      color: tint,
      map: tex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
    mats.push(mat)
    return mat
  }

  // Bigger planes around the body
  const planeGeo = new THREE.PlaneGeometry(1.2, 2.0)
  for (const rot of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    const p = new THREE.Mesh(planeGeo, makeMat(0x9fe6ff))
    p.position.y = 1.0
    p.rotation.y = rot
    group.add(p)
  }

  // Smaller planes around the head
  const headGeo = new THREE.PlaneGeometry(0.85, 0.85)
  for (const rot of [Math.PI / 2, 0]) {
    const p = new THREE.Mesh(headGeo, makeMat(0xd7f6ff))
    p.position.y = 1.62
    p.rotation.y = rot
    p.material.opacity = 0.55
    group.add(p)
  }

  // Soft glow shells for body/head
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0x8fe0ff,
    roughness: 0.25,
    metalness: 0.0,
    emissive: 0x55d6ff,
    emissiveIntensity: 0.85,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  mats.push(shellMat)

  const bodyShell = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.98, 0.40), shellMat)
  bodyShell.position.set(0, 0.98, 0)
  group.add(bodyShell)

  const headShell = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), shellMat)
  headShell.position.set(0, 1.56, 0)
  group.add(headShell)

  return { group, mats }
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
    pig: new THREE.MeshStandardMaterial({ color: 0xf2a3b3, roughness: 0.92 }),
    zombie: new THREE.MeshStandardMaterial({ color: 0x4caf50, roughness: 0.9 }),
    skeleton: new THREE.MeshStandardMaterial({ color: 0xe6e6e6, roughness: 0.8 }),
    spider: new THREE.MeshStandardMaterial({ color: 0x202020, roughness: 0.95 }),
    creeper: new THREE.MeshStandardMaterial({ color: 0x2ea043, roughness: 0.9 }),
    villager: new THREE.MeshStandardMaterial({ color: 0x7a4a2a, roughness: 0.95 }),
  }[kind]

  const headMat = {
    sheep: new THREE.MeshStandardMaterial({ color: 0xe1e1e1, roughness: 0.95 }),
    cow: new THREE.MeshStandardMaterial({ color: 0x5b341f, roughness: 0.95 }),
    pig: new THREE.MeshStandardMaterial({ color: 0xe894a6, roughness: 0.92 }),
    zombie: new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.9 }),
    skeleton: new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.75 }),
    spider: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 }),
    creeper: new THREE.MeshStandardMaterial({ color: 0x1f7a2e, roughness: 0.9 }),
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

    // Eyes (red/glowy like the screenshot)
    const eyeGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd0d0,
      roughness: 0.35,
      emissive: 0xff2b2b,
      emissiveIntensity: 1.25,
    })
    const eyeDarkMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.95 })
    const eyeGlowGeo = new THREE.BoxGeometry(0.10, 0.09, 0.02)
    const eyeDarkGeo = new THREE.BoxGeometry(0.05, 0.06, 0.02)
    for (const sx of [-0.11, 0.11]) {
      const eye = new THREE.Mesh(eyeGlowGeo, eyeGlowMat)
      eye.position.set(sx, 0.06, -0.25)
      head.add(eye)

      const core = new THREE.Mesh(eyeDarkGeo, eyeDarkMat)
      core.position.set(0.01 * Math.sign(sx), -0.01, -0.011)
      eye.add(core)
    }

    // Grimy/bloody head details
    const bloodMat = new THREE.MeshStandardMaterial({ color: 0x7a0f0f, roughness: 0.85, emissive: 0x1a0000, emissiveIntensity: 0.25 })
    const grimeMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.95 })
    const headBand = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.12, 0.50), grimeMat)
    headBand.position.set(0, 0.20, 0)
    head.add(headBand)
    const headWound = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.24), bloodMat)
    headWound.position.set(-0.12, 0.22, -0.10)
    head.add(headWound)

    // Cyan armor plates (shoulders + chest) like the screenshot
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x79d7e6, roughness: 0.45, metalness: 0.05, emissive: 0x0b1e22, emissiveIntensity: 0.35 })
    const armorEdgeMat = new THREE.MeshStandardMaterial({ color: 0x5aa9b6, roughness: 0.6, metalness: 0.02 })

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.44, 0.36), armorMat)
    chest.position.set(0, 1.05, -0.02)
    group.add(chest)
    const chestEdge = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.46, 0.10), armorEdgeMat)
    chestEdge.position.set(0, 1.04, -0.18)
    group.add(chestEdge)

    const shoulderGeo = new THREE.BoxGeometry(0.22, 0.22, 0.26)
    for (const sx of [-0.46, 0.46]) {
      const pad = new THREE.Mesh(shoulderGeo, armorMat)
      pad.position.set(sx, 1.34, -0.02)
      group.add(pad)

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.22), armorEdgeMat)
      cap.position.set(0, 0.12, 0)
      pad.add(cap)
    }

    // Simple "straps" across the chest
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x2a1b12, roughness: 0.95 })
    const strap1 = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.06, 0.06), strapMat)
    strap1.position.set(0, 1.12, -0.08)
    strap1.rotation.z = 0.35
    group.add(strap1)
    const strap2 = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.06, 0.06), strapMat)
    strap2.position.set(0, 0.98, -0.08)
    strap2.rotation.z = -0.25
    group.add(strap2)

    // Bandage stripes on the left torso side
    const bandageMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.9 })
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.95 })
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.02), i % 2 === 0 ? bandageMat : stripeMat)
      b.position.set(-0.30, 1.02 + i * 0.06, -0.16)
      group.add(b)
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

      // Small forearm guard for extra "armored" look
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.20, 0.22), armorEdgeMat)
      guard.position.set(0, -0.52, -0.02)
      shoulder.add(guard)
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
    // Spider: chunkier, more Minecraft-like silhouette with red glowing eyes
    const spiderBodyMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.95 })
    const spiderHeadMat = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.95 })

    const abdomen = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.34, 0.98), spiderBodyMat)
    abdomen.position.set(0, 0.54, 0.02)
    group.add(abdomen)

    const thorax = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.30, 0.82), spiderBodyMat)
    thorax.position.set(0, 0.54, 0.40)
    group.add(thorax)

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.28, 0.66), spiderHeadMat)
    head.position.set(0, 0.54, 0.78)
    group.add(head)

    // Red eyes (bigger/brighter like reference)
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xff3b3b, roughness: 0.35, emissive: 0xff2b2b, emissiveIntensity: 1.15 })
    const eyeGeo = new THREE.BoxGeometry(0.08, 0.07, 0.02)
    for (const sx of [-0.20, -0.08, 0.08, 0.20]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat)
      eye.position.set(sx, 0.03, -0.34)
      head.add(eye)
    }

    // Segmented legs (hip + lower) for chunkier look
    const hipGeo = new THREE.BoxGeometry(0.26, 0.10, 0.10)
    const lowerGeo = new THREE.BoxGeometry(0.40, 0.09, 0.09)
    const legPairs = [
      { z: 0.74, yaw: 0.65 },
      { z: 0.46, yaw: 0.30 },
      { z: 0.18, yaw: -0.30 },
      { z: -0.08, yaw: -0.65 },
    ]

    for (const side of [-1, 1]) {
      for (const p of legPairs) {
        const hip = new THREE.Group()
        hip.position.set(0.50 * side, 0.46, p.z)
        hip.rotation.y = (side > 0 ? -1 : 1) * (Math.PI / 2 + p.yaw)
        group.add(hip)

        const hipSeg = new THREE.Mesh(hipGeo, spiderBodyMat)
        hipSeg.position.set(0.12, 0, 0)
        hip.add(hipSeg)

        const knee = new THREE.Group()
        knee.position.set(0.26, 0, 0)
        knee.rotation.y = (side > 0 ? -1 : 1) * 0.22
        hip.add(knee)

        const lower = new THREE.Mesh(lowerGeo, spiderBodyMat)
        lower.position.set(0.20, 0, 0)
        knee.add(lower)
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

  if (kind === 'creeper') {
    // Creeper: tall body + head + 4 legs
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.88, 0.32), bodyMat)
    body.position.set(0, 0.98, 0)
    group.add(body)

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.48), headMat)
    head.position.set(0, 1.56, 0)
    group.add(head)

    // Creepy glowing eyes
    const eyeGlowMat = new THREE.MeshStandardMaterial({
      color: 0xeaffea,
      roughness: 0.35,
      emissive: 0x39ff83,
      emissiveIntensity: 1.35,
    })
    const eyePupilMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.95 })
    const mouthMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.95 })

    const eyeWhiteGeo = new THREE.BoxGeometry(0.11, 0.12, 0.02)
    const eyePupilGeo = new THREE.BoxGeometry(0.04, 0.08, 0.02)
    for (const sx of [-0.13, 0.13]) {
      const eyeWhite = new THREE.Mesh(eyeWhiteGeo, eyeGlowMat)
      eyeWhite.position.set(sx, 0.06, -0.25)
      head.add(eyeWhite)

      const pupil = new THREE.Mesh(eyePupilGeo, eyePupilMat)
      pupil.position.set(0.01 * Math.sign(sx), -0.01, -0.011)
      eyeWhite.add(pupil)
    }

    // Creeper mouth/nose block (simple but more aggressive)
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.20, 0.02), mouthMat)
    mouth.position.set(0, -0.12, -0.25)
    head.add(mouth)
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, 0.02), mouthMat)
    nose.position.set(0, -0.02, -0.25)
    head.add(nose)

    // Legs with pivots so we can animate walking
    const legGeo = new THREE.BoxGeometry(0.16, 0.64, 0.16)
    const legMat = headMat
    const makeLeg = (x, z) => {
      const pivot = new THREE.Group()
      // Hip location: top of leg
      pivot.position.set(x, 0.64, z)
      const leg = new THREE.Mesh(legGeo, legMat)
      leg.position.set(0, -0.32, 0)
      pivot.add(leg)
      group.add(pivot)
      return pivot
    }

    const fl = makeLeg(-0.18, -0.10)
    const fr = makeLeg(0.18, -0.10)
    const bl = makeLeg(-0.18, 0.14)
    const br = makeLeg(0.18, 0.14)

    group.userData.legs = { fl, fr, bl, br }

    // Charged/blue electric aura (matches the provided image vibe)
    const charge = makeChargeFx()
    charge.group.position.y = 0
    group.add(charge.group)
    group.userData.chargeFx = charge

    const chargeLight = new THREE.PointLight(0x7ddcff, 1.1, 7.5)
    chargeLight.position.set(0, 1.1, 0)
    chargeLight.castShadow = false
    group.add(chargeLight)
    group.userData.chargeLight = chargeLight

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

  // Add simple faces for passive animals
  if (kind === 'sheep') {
    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })
    const eyePupilMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.95 })
    const eyeWhiteGeo = new THREE.BoxGeometry(0.08, 0.08, 0.02)
    const eyePupilGeo = new THREE.BoxGeometry(0.03, 0.03, 0.02)
    for (const sx of [-0.12, 0.12]) {
      const eyeWhite = new THREE.Mesh(eyeWhiteGeo, eyeWhiteMat)
      eyeWhite.position.set(sx, 0.06, -0.25)
      head.add(eyeWhite)

      const pupil = new THREE.Mesh(eyePupilGeo, eyePupilMat)
      pupil.position.set(0, 0, -0.011)
      eyeWhite.add(pupil)
    }
  }

  if (kind === 'pig') {
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.95 })
    const eyeGeo = new THREE.BoxGeometry(0.06, 0.06, 0.02)
    for (const sx of [-0.12, 0.12]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat)
      eye.position.set(sx, 0.08, -0.25)
      head.add(eye)
    }

    // Snout
    const snoutMat = new THREE.MeshStandardMaterial({ color: 0xd97f95, roughness: 0.9 })
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.14), snoutMat)
    snout.position.set(0, -0.02, -0.33)
    head.add(snout)

    const nostrilMat = new THREE.MeshStandardMaterial({ color: 0x3a1f26, roughness: 0.95 })
    const nostrilGeo = new THREE.BoxGeometry(0.04, 0.06, 0.02)
    for (const sx of [-0.06, 0.06]) {
      const n = new THREE.Mesh(nostrilGeo, nostrilMat)
      n.position.set(sx, 0.0, -0.08)
      snout.add(n)
    }
  }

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

    /** @type {{id:number, kind:'sheep'|'cow'|'pig'|'zombie'|'skeleton'|'spider'|'creeper'|'villager', pos:THREE.Vector3, vel:THREE.Vector3, yaw:number, hp:number, maxHp:number, speed:number, aggroRange:number, attackRange:number, attackCooldown:number, attackTimer:number, attackTimer:number, wanderTimer:number, wanderDir:THREE.Vector2, mesh:THREE.Object3D, burning:boolean, burnTick:number, burnTime:number, fireLight:THREE.PointLight|null, fireFx:THREE.Object3D|null, fireFxMats:THREE.Material[], burnMats:THREE.MeshStandardMaterial[], explodeTimer?:number, exploding?:boolean}[]} */
    this.mobs = []
    this.nextId = 1

    /** @type {{pos:THREE.Vector3, vel:THREE.Vector3, ttl:number, mesh:THREE.Object3D, shooterKind:string}[]} */
    this.projectiles = []

    /** @type {{pos:THREE.Vector3, ttl:number, dur:number, mesh:THREE.Object3D, light:THREE.PointLight|null}[]} */
    this.effects = []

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

  findNearest(kind, pos, maxDist = 2.0) {
    const k = String(kind ?? '')
    const md = Number(maxDist)
    if (!pos || !Number.isFinite(md)) return null
    let best = null
    let bestD2 = md * md
    for (const m of this.mobs) {
      if (m.kind !== k) continue
      const d2 = m.pos.distanceToSquared(pos)
      if (d2 <= bestD2) {
        bestD2 = d2
        best = m
      }
    }
    return best
  }

  countHostilesNear(pos, radius = 10) {
    const r = Number(radius)
    if (!pos || !Number.isFinite(r) || r <= 0) return 0
    const r2 = r * r
    let count = 0
    for (const m of this.mobs) {
      if (m.kind !== 'zombie' && m.kind !== 'skeleton' && m.kind !== 'spider' && m.kind !== 'creeper') continue
      if (m.pos.distanceToSquared(pos) > r2) continue
      count++
    }
    return count
  }

  wakeVillagersNear(pos, radius = 2.0) {
    const r = Number(radius)
    if (!pos || !Number.isFinite(r)) return 0
    const now = performance.now()
    let woke = 0
    const r2 = r * r
    for (const m of this.mobs) {
      if (m.kind !== 'villager') continue
      if (m.pos.distanceToSquared(pos) > r2) continue
      m.wakeUntilMs = now + 6500
      m.bedTarget = null
      m.bedScanTimer = 0
      woke++
    }
    return woke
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

  despawnKinds(kinds) {
    const set = new Set((kinds ?? []).map((k) => String(k)))
    if (set.size === 0) return 0
    let removed = 0
    for (const m of [...this.mobs]) {
      if (!set.has(m.kind)) continue
      this.scene.remove(m.mesh)
      const idx = this.mobs.indexOf(m)
      if (idx >= 0) this.mobs.splice(idx, 1)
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
            : kind === 'creeper'
              ? { hp: 14, speed: 1.05 * MONSTER_SPEED_MULT, aggroRange: 12, attackRange: 0, attackCooldown: 0 }
            : kind === 'villager'
              ? { hp: 12, speed: 1.35, aggroRange: 0, attackRange: 0, attackCooldown: 0 }
              : kind === 'pig'
                ? { hp: 10, speed: 2.1, aggroRange: 0, attackRange: 0, attackCooldown: 0 }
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
      explodeTimer: 0,
      exploding: false,
    }

    if (kind === 'zombie' || kind === 'skeleton' || kind === 'creeper' || kind === 'spider') {
      // Fire FX toggled by daylight burning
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
      for (let i = 0; i < 4; i++) this.spawn('pig', aroundPos)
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

    for (const fx of this.effects) {
      this.scene.remove(fx.mesh)
      if (fx.light) this.scene.remove(fx.light)
    }
    this.effects.length = 0
  }

  _spawnExplosionFx(pos) {
    const dur = 0.45

    const geo = new THREE.SphereGeometry(0.6, 10, 8)
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfff2c6,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.copy(pos)
    mesh.position.y += 0.55
    this.scene.add(mesh)

    const light = new THREE.PointLight(0xffc46a, 3.0, 10)
    light.position.copy(mesh.position)
    light.castShadow = false
    this.scene.add(light)

    this.effects.push({ pos: pos.clone(), ttl: dur, dur, mesh, light })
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

  update(dt, playerPos, { dealDamageToPlayer, onExplosion, isNight = false } = {}) {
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

    // Effects update
    if (this.effects.length) {
      const toRemove = []
      for (const fx of this.effects) {
        fx.ttl -= dt
        const age = fx.dur - fx.ttl
        const t = clamp01(age / fx.dur)
        const s = 0.6 + t * 5.0
        fx.mesh.scale.setScalar(s)
        const mat = fx.mesh.material
        if (mat && typeof mat.opacity === 'number') mat.opacity = (1 - t) * 0.85
        if (fx.light) fx.light.intensity = (1 - t) * 2.8
        if (fx.ttl <= 0) toRemove.push(fx)
      }
      for (const fx of toRemove) {
        this.scene.remove(fx.mesh)
        if (fx.light) this.scene.remove(fx.light)
        const idx = this.effects.indexOf(fx)
        if (idx >= 0) this.effects.splice(idx, 1)
      }
    }

    const zombies = this.mobs.filter((mm) => mm.kind === 'zombie')

    for (const m of this.mobs) {
      m.attackTimer = Math.max(0, m.attackTimer - dt)

      let speedMult = 1

      // Basic AI
      const toPlayer = new THREE.Vector3().subVectors(playerPos, m.pos)
      const dist = toPlayer.length()

      let desired = new THREE.Vector3(0, 0, 0)

      // Villagers: go to bed at night. If zombies are nearby, panic-run to bed.
      if (m.kind === 'villager' && (isNight || zombies.length)) {
        let nearestZ = null
        let nearestZD = Infinity
        if (zombies.length) {
          for (const z of zombies) {
            const d = z.pos.distanceTo(m.pos)
            if (d < nearestZD) {
              nearestZD = d
              nearestZ = z
            }
          }
        }

        const PANIC_TRIGGER = 18.0
        const SAFE_BED_DIST = 1.15

        // If the player just woke this villager, don't force them back to bed yet.
        const now = performance.now()
        const waking = Number(m.wakeUntilMs ?? 0) > now
        if (!waking) {
          const panicking = Boolean(nearestZ && nearestZD < PANIC_TRIGGER)
          speedMult = panicking ? 2.35 : 1.55

          // Cache target bed for a short time (bed search is a bit expensive).
          m.bedScanTimer = Math.max(0, Number(m.bedScanTimer ?? 0) - dt)
          if (!m.bedTarget || m.bedScanTimer <= 0) {
            m.bedTarget = nearestBed(this.world, m.pos, { radiusXZ: 16, radiusY: 10 })
            m.bedScanTimer = randRange(0.45, 0.95)
          }

          let safe = false
          if (m.bedTarget) {
            const tx = m.bedTarget.x + 0.5
            const tz = m.bedTarget.z + 0.5
            const dx = tx - m.pos.x
            const dz = tz - m.pos.z
            const d2 = dx * dx + dz * dz
            safe = d2 <= SAFE_BED_DIST * SAFE_BED_DIST

            if (!safe) {
              const toBed = new THREE.Vector3(tx - m.pos.x, 0, tz - m.pos.z)
              if (toBed.lengthSq() > 0.0001) desired.copy(toBed.normalize())
            } else {
              // Stay put near the bed.
              desired.set(0, 0, 0)
            }
          }

          // If no bed found, flee away from the nearest zombie.
          if (!m.bedTarget && nearestZ) {
            const away = new THREE.Vector3().subVectors(m.pos, nearestZ.pos)
            away.y = 0
            if (away.lengthSq() > 0.0001) desired.copy(away.normalize())
          }
        } else {
          // Recently woken: wander away a bit.
          speedMult = 1.8
        }
      }

      if ((m.kind === 'zombie' || m.kind === 'skeleton' || m.kind === 'spider' || m.kind === 'creeper') && dist < m.aggroRange) {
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
          // Melee monsters (and creeper chase)
          desired.copy(dir)

          if (m.kind === 'creeper') {
            // Proximity explosion
            const explodeTriggerDist = 2.55
            const explodeRadius = 3.4
            const fuseTime = 0.65

            if (!m.exploding && dist < explodeTriggerDist) {
              m.exploding = true
              m.explodeTimer = fuseTime
            }

            if (m.exploding) {
              m.explodeTimer = Math.max(0, (m.explodeTimer ?? 0) - dt)
              const pulse = 0.85 + 0.25 * Math.sin(performance.now() / 45)
              m.mesh.scale.set(pulse, 0.9 + 0.2 * pulse, pulse)

              if (m.explodeTimer <= 0) {
                // Damage player (fixed 14 HP if in radius)
                if (dist < explodeRadius && dealDamageToPlayer) dealDamageToPlayer(14)

                // Let the main game carve terrain, etc.
                if (typeof onExplosion === 'function') {
                  try {
                    onExplosion({
                      kind: 'creeper',
                      pos: { x: m.pos.x, y: m.pos.y, z: m.pos.z },
                      radius: explodeRadius,
                    })
                  } catch {
                    // ignore
                  }
                }

                this._spawnExplosionFx(m.pos)

                // Remove creeper
                this.scene.remove(m.mesh)
                this.mobs = this.mobs.filter((mm) => mm !== m)
                continue
              }
            }
          } else {
            if (dist < m.attackRange && m.attackTimer <= 0) {
              if (dealDamageToPlayer) dealDamageToPlayer(1)
              m.attackTimer = m.attackCooldown
            }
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
      const accel =
        m.kind === 'zombie' || m.kind === 'skeleton' || m.kind === 'spider' || m.kind === 'creeper' ? 4.5 : 9.0
      m.vel.x += (desired.x * (m.speed * speedMult) - m.vel.x) * accel * dt
      m.vel.z += (desired.z * (m.speed * speedMult) - m.vel.z) * accel * dt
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

      // Creeper: animate 4-leg walking
      if (m.kind === 'creeper') {
        const legs = m.mesh.userData?.legs
        if (legs && legs.fl && legs.fr && legs.bl && legs.br) {
          const planarSpeed = Math.hypot(m.vel.x, m.vel.z)
          const moving = planarSpeed > 0.12
          const speedN = m.speed > 0 ? clamp01(planarSpeed / m.speed) : 0

          if (!m.exploding && moving) {
            m.mesh.userData.walkTime = (m.mesh.userData.walkTime || 0) + dt * (7.0 + 6.0 * speedN)
          } else {
            // Ease back to idle pose
            m.mesh.userData.walkTime = m.mesh.userData.walkTime || 0
          }

          const t = m.mesh.userData.walkTime || 0
          const swing = !m.exploding && moving ? 0.65 * Math.sin(t) : 0
          const knee = !m.exploding && moving ? 0.10 * Math.sin(t * 2.0 + 0.7) : 0

          legs.fl.rotation.x = swing + knee
          legs.br.rotation.x = swing - knee
          legs.fr.rotation.x = -swing + knee
          legs.bl.rotation.x = -swing - knee
        }

        // Charged creeper aura animation
        const fx = m.mesh.userData?.chargeFx
        const light = m.mesh.userData?.chargeLight
        if (fx?.group) {
          updateSharedChargeTexture(performance.now())
          m.mesh.userData.chargeTime = (m.mesh.userData.chargeTime || 0) + dt
          const tt = m.mesh.userData.chargeTime
          fx.group.rotation.y = (fx.group.rotation.y || 0) + dt * (0.9 + 0.6 * Math.sin(tt * 1.7))
          const pulse = 0.55 + 0.45 * Math.sin(tt * (m.exploding ? 10.0 : 5.0))
          const op = 0.45 + 0.30 * pulse
          if (fx.mats?.length) {
            for (const mat of fx.mats) {
              if (!mat) continue
              if (mat.opacity !== undefined) mat.opacity = op
            }
          }
          fx.group.scale.setScalar(1.0 + 0.06 * pulse)
          if (light) light.intensity = 0.7 + 0.9 * pulse
        }
      }
    }
  }

  applyDaylight(dt, sunHeight) {
    // Hostile mobs burn when the sun is up (morning/day) if under open sky.
    // sunHeight: -1..1. Consider > 0 as "sun is above horizon".
    const isMorningOrDay = sunHeight > 0.0

    for (const m of [...this.mobs]) {
      if (m.kind !== 'zombie' && m.kind !== 'skeleton' && m.kind !== 'creeper' && m.kind !== 'spider') continue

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
