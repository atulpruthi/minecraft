import * as THREE from 'three'
import { WORLD } from '../voxel/constants.js'
import { heightAt } from '../voxel/world.js'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

const pieceCharToName = (t) =>
  ({ P: 'Pawn', R: 'Rook', N: 'Knight', B: 'Bishop', Q: 'Queen', K: 'King' }[t] ?? t)

const opposite = (c) => (c === 'w' ? 'b' : 'w')

const inside = (x, y) => x >= 0 && x < 8 && y >= 0 && y < 8

const cloneBoard = (board) => board.map((row) => row.map((p) => (p ? { ...p } : null)))

const makeInitialBoard = () => {
  /** @type {({c:'w'|'b',t:'P'|'R'|'N'|'B'|'Q'|'K'}|null)[][]} */
  const b = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => null))

  const back = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R']
  for (let x = 0; x < 8; x++) {
    b[1][x] = { c: 'w', t: 'P' }
    b[6][x] = { c: 'b', t: 'P' }
    b[0][x] = { c: 'w', t: /** @type {any} */ (back[x]) }
    b[7][x] = { c: 'b', t: /** @type {any} */ (back[x]) }
  }
  return b
}

const findKing = (board, color) => {
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const p = board[y][x]
      if (p && p.c === color && p.t === 'K') return { x, y }
    }
  }
  return null
}

const rayBetweenClear = (board, x0, y0, x1, y1) => {
  const dx = Math.sign(x1 - x0)
  const dy = Math.sign(y1 - y0)
  let x = x0 + dx
  let y = y0 + dy
  while (x !== x1 || y !== y1) {
    if (board[y][x]) return false
    x += dx
    y += dy
  }
  return true
}

const attacksSquare = (board, attackerColor, tx, ty) => {
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const p = board[y][x]
      if (!p || p.c !== attackerColor) continue

      const dx = tx - x
      const dy = ty - y
      const adx = Math.abs(dx)
      const ady = Math.abs(dy)

      switch (p.t) {
        case 'P': {
          const dir = attackerColor === 'w' ? 1 : -1
          if (dy === dir && (dx === 1 || dx === -1)) return true
          break
        }
        case 'N': {
          if ((adx === 1 && ady === 2) || (adx === 2 && ady === 1)) return true
          break
        }
        case 'B': {
          if (adx === ady && rayBetweenClear(board, x, y, tx, ty)) return true
          break
        }
        case 'R': {
          if ((dx === 0 || dy === 0) && rayBetweenClear(board, x, y, tx, ty)) return true
          break
        }
        case 'Q': {
          if ((adx === ady || dx === 0 || dy === 0) && rayBetweenClear(board, x, y, tx, ty)) return true
          break
        }
        case 'K': {
          if (adx <= 1 && ady <= 1) return true
          break
        }
        default:
          break
      }
    }
  }
  return false
}

const inCheck = (board, color) => {
  const king = findKing(board, color)
  if (!king) return false
  return attacksSquare(board, opposite(color), king.x, king.y)
}

/** @typedef {{fx:number,fy:number,tx:number,ty:number,promo?:'Q'}} Move */

const genPseudoMovesForPiece = (board, x, y) => {
  /** @type {Move[]} */
  const moves = []
  const p = board[y][x]
  if (!p) return moves

  const color = p.c
  const dir = color === 'w' ? 1 : -1

  const add = (tx, ty, promo) => {
    if (!inside(tx, ty)) return
    const target = board[ty][tx]
    if (target && target.c === color) return
    moves.push({ fx: x, fy: y, tx, ty, promo })
  }

  switch (p.t) {
    case 'P': {
      const ny = y + dir
      if (inside(x, ny) && !board[ny][x]) {
        // forward
        const promo = (color === 'w' && ny === 7) || (color === 'b' && ny === 0) ? 'Q' : undefined
        add(x, ny, promo)

        // double from start
        const startRank = color === 'w' ? 1 : 6
        const ny2 = y + dir * 2
        if (y === startRank && inside(x, ny2) && !board[ny2][x]) add(x, ny2)
      }

      // captures
      for (const dx of [-1, 1]) {
        const tx = x + dx
        const ty = y + dir
        if (!inside(tx, ty)) continue
        const t = board[ty][tx]
        if (t && t.c !== color) {
          const promo = (color === 'w' && ty === 7) || (color === 'b' && ty === 0) ? 'Q' : undefined
          add(tx, ty, promo)
        }
      }
      break
    }
    case 'N': {
      const deltas = [
        [1, 2],
        [2, 1],
        [-1, 2],
        [-2, 1],
        [1, -2],
        [2, -1],
        [-1, -2],
        [-2, -1],
      ]
      for (const [dx, dy] of deltas) add(x + dx, y + dy)
      break
    }
    case 'B': {
      for (const [dx, dy] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        for (let i = 1; i < 8; i++) {
          const tx = x + dx * i
          const ty = y + dy * i
          if (!inside(tx, ty)) break
          if (board[ty][tx]) {
            if (board[ty][tx].c !== color) add(tx, ty)
            break
          }
          add(tx, ty)
        }
      }
      break
    }
    case 'R': {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        for (let i = 1; i < 8; i++) {
          const tx = x + dx * i
          const ty = y + dy * i
          if (!inside(tx, ty)) break
          if (board[ty][tx]) {
            if (board[ty][tx].c !== color) add(tx, ty)
            break
          }
          add(tx, ty)
        }
      }
      break
    }
    case 'Q': {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        for (let i = 1; i < 8; i++) {
          const tx = x + dx * i
          const ty = y + dy * i
          if (!inside(tx, ty)) break
          if (board[ty][tx]) {
            if (board[ty][tx].c !== color) add(tx, ty)
            break
          }
          add(tx, ty)
        }
      }
      break
    }
    case 'K': {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue
          add(x + dx, y + dy)
        }
      }
      break
    }
    default:
      break
  }

  return moves
}

const makeMoveOnBoard = (board, move) => {
  const p = board[move.fy][move.fx]
  if (!p) return board
  const b = cloneBoard(board)
  const piece = { ...p }
  if (piece.t === 'P' && move.promo) piece.t = move.promo
  b[move.fy][move.fx] = null
  b[move.ty][move.tx] = piece
  return b
}

const genLegalMoves = (board, color) => {
  /** @type {Move[]} */
  const moves = []
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const p = board[y][x]
      if (!p || p.c !== color) continue
      const pm = genPseudoMovesForPiece(board, x, y)
      for (const m of pm) {
        const next = makeMoveOnBoard(board, m)
        if (!inCheck(next, color)) moves.push(m)
      }
    }
  }
  return moves
}

const makeChessPieceMesh = (color, type) => {
  const group = new THREE.Group()

  const isWhite = color === 'w'
  const mainMat = new THREE.MeshStandardMaterial({
    color: isWhite ? 0xf4f4f4 : 0x1f1f1f,
    roughness: 0.55,
    metalness: 0.05,
  })
  const accentMat = new THREE.MeshStandardMaterial({
    color: isWhite ? 0xdedede : 0x2b2b2b,
    roughness: 0.65,
    metalness: 0.04,
  })

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.16, 24), mainMat)
  base.position.set(0, 0.08, 0)
  group.add(base)

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.28, 20), accentMat)
  stem.position.set(0, 0.28, 0)
  group.add(stem)

  const addTop = (mesh) => {
    mesh.position.y += 0.42
    group.add(mesh)
  }

  switch (type) {
    case 'P': {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.32, 20), mainMat)
      addTop(body)
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 18), accentMat)
      head.position.y = 0.78
      group.add(head)
      break
    }
    case 'R': {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.44, 20), mainMat)
      addTop(tower)
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 20), accentMat)
      cap.position.y = 0.76
      group.add(cap)
      // Simple crenellations
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2
        const cren = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.12), mainMat)
        cren.position.set(Math.cos(a) * 0.22, 0.82, Math.sin(a) * 0.22)
        group.add(cren)
      }
      break
    }
    case 'N': {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.38, 20), mainMat)
      addTop(body)
      // Stylized knight head
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.12), accentMat)
      head.position.set(0, 0.78, 0.06)
      head.rotation.x = -0.25
      group.add(head)
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.18), accentMat)
      snout.position.set(0, 0.76, 0.18)
      group.add(snout)
      break
    }
    case 'B': {
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.56, 24), mainMat)
      body.position.y = 0.66
      group.add(body)
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 18), accentMat)
      bulb.position.y = 0.98
      group.add(bulb)
      break
    }
    case 'Q': {
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.62, 24), mainMat)
      body.position.y = 0.68
      group.add(body)
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 10, 18), accentMat)
      crown.position.y = 1.02
      crown.rotation.x = Math.PI / 2
      group.add(crown)
      const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 14), accentMat)
      jewel.position.y = 1.14
      group.add(jewel)
      break
    }
    case 'K': {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.56, 20), mainMat)
      body.position.y = 0.7
      group.add(body)
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 18), accentMat)
      cap.position.y = 1.02
      group.add(cap)
      // Cross
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.06), accentMat)
      v.position.y = 1.18
      group.add(v)
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.06), accentMat)
      h.position.y = 1.18
      group.add(h)
      break
    }
    default:
      break
  }

  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = false
    }
  })

  return group
}

export class AnimalChess {
  constructor({ scene }) {
    this.scene = scene

    this.active = false
    this.autoPlay = true

    this.group = new THREE.Group()
    this.group.visible = false
    this.scene.add(this.group)

    this.squareSize = 1.0
    this.boardOrigin = new THREE.Vector3(0, 0, 0) // center of a1
    this.boardY = 0

    this._board = makeInitialBoard()
    this.turn = 'w'

    /** @type {{x:number,y:number}|null} */
    this.selected = null

    /** @type {THREE.Object3D[]} */
    this._pickables = []

    /** @type {Map<string, THREE.Object3D>} */
    this._pieceMeshes = new Map()

    this._autoTimer = 0

    this._dirty = false

    this._buildStaticBoard()
    this._syncPieces()
  }

  markDirty() {
    this._dirty = true
  }

  consumeDirty() {
    const was = this._dirty
    this._dirty = false
    return was
  }

  shiftWrap(dx, dz) {
    if (!Number.isFinite(dx) || !Number.isFinite(dz)) return
    this.group.position.x += dx
    this.group.position.z += dz
  }

  getSaveState() {
    return {
      v: 1,
      active: !!this.active,
      autoPlay: !!this.autoPlay,
      turn: this.turn,
      board: cloneBoard(this._board),
      selected: this.selected ? { x: this.selected.x, y: this.selected.y } : null,
      boardOrigin: {
        x: Number(this.boardOrigin.x),
        y: Number(this.boardOrigin.y),
        z: Number(this.boardOrigin.z),
      },
      boardY: Number(this.boardY),
      groupPos: {
        x: Number(this.group.position.x),
        y: Number(this.group.position.y),
        z: Number(this.group.position.z),
      },
    }
  }

  applySaveState(state) {
    if (!state || typeof state !== 'object') return false

    const turn = state.turn === 'w' || state.turn === 'b' ? state.turn : null
    if (!turn) return false

    const board = state.board
    if (!Array.isArray(board) || board.length !== 8) return false

    /** @type {({c:'w'|'b',t:'P'|'R'|'N'|'B'|'Q'|'K'}|null)[][]} */
    const nextBoard = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => null))
    for (let y = 0; y < 8; y++) {
      if (!Array.isArray(board[y]) || board[y].length !== 8) return false
      for (let x = 0; x < 8; x++) {
        const p = board[y][x]
        if (p == null) {
          nextBoard[y][x] = null
          continue
        }
        if (!p || typeof p !== 'object') return false
        const c = p.c
        const t = p.t
        if (c !== 'w' && c !== 'b') return false
        if (!['P', 'R', 'N', 'B', 'Q', 'K'].includes(t)) return false
        nextBoard[y][x] = { c, t }
      }
    }

    this._board = nextBoard
    this.turn = turn
    this.autoPlay = typeof state.autoPlay === 'boolean' ? state.autoPlay : this.autoPlay

    const sel = state.selected
    if (
      sel &&
      typeof sel === 'object' &&
      Number.isInteger(sel.x) &&
      Number.isInteger(sel.y) &&
      inside(sel.x, sel.y)
    ) {
      this.selected = { x: sel.x, y: sel.y }
    } else {
      this.selected = null
    }

    const bo = state.boardOrigin
    if (bo && typeof bo === 'object') {
      const bx = Number(bo.x)
      const by = Number(bo.y)
      const bz = Number(bo.z)
      if ([bx, by, bz].every((n) => Number.isFinite(n))) {
        this.boardOrigin.set(bx, by, bz)
      }
    }
    if (Number.isFinite(Number(state.boardY))) this.boardY = Number(state.boardY)

    const gp = state.groupPos
    if (gp && typeof gp === 'object') {
      const gx = Number(gp.x)
      const gy = Number(gp.y)
      const gz = Number(gp.z)
      if ([gx, gy, gz].every((n) => Number.isFinite(n))) this.group.position.set(gx, gy, gz)
    }

    this._buildStaticBoard()
    this._syncPieces()
    this._setActive(!!state.active)
    this.markDirty()
    return true
  }

  _squareKey(x, y) {
    return `${x},${y}`
  }

  _buildStaticBoard() {
    // Clear old
    while (this.group.children.length) this.group.remove(this.group.children[0])
    this._pickables.length = 0

    const board = new THREE.Group()
    board.name = 'chessBoard'

    const light = new THREE.MeshStandardMaterial({ color: 0xcfa77a, roughness: 0.95 })
    const dark = new THREE.MeshStandardMaterial({ color: 0x6f4d2a, roughness: 0.95 })

    const tileGeo = new THREE.BoxGeometry(this.squareSize, 0.08, this.squareSize)

    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const mat = (x + y) % 2 === 0 ? light : dark
        const tile = new THREE.Mesh(tileGeo, mat)
        tile.position.copy(this._squareCenterWorld(x, y))
        tile.position.y = this.boardY - 0.04
        tile.receiveShadow = true
        tile.userData = { chessSquare: { x, y } }
        board.add(tile)
        this._pickables.push(tile)
      }
    }

    // Border
    const borderMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.9 })
    const border = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.15, 8.5), borderMat)
    border.position.copy(this.boardOrigin)
    border.position.x += (7 * this.squareSize) / 2
    border.position.z += (7 * this.squareSize) / 2
    border.position.y = this.boardY - 0.12
    border.receiveShadow = true
    board.add(border)

    this.group.add(board)
  }

  _squareCenterWorld(x, y) {
    return new THREE.Vector3(
      this.boardOrigin.x + x * this.squareSize,
      this.boardY,
      this.boardOrigin.z + y * this.squareSize
    )
  }

  _setActive(v) {
    this.active = v
    this.group.visible = v
    if (!v) this.selected = null
  }

  spawnNear(playerPos) {
    // Clamp spawn within generated terrain so it lands on blocks.
    const cx = clamp(Math.round(playerPos.x) + 4, 6, WORLD.sizeX - 14)
    const cz = clamp(Math.round(playerPos.z) + 4, 6, WORLD.sizeZ - 14)
    const ground = heightAt(cx, cz)

    this.boardY = ground + 1.15
    this.boardOrigin.set(cx, this.boardY, cz)

    // Reposition without resetting the game.
    this._buildStaticBoard()
    this._syncPieces()
    this._setActive(true)
    this.markDirty()
  }

  toggleNear(playerPos) {
    if (this.active) {
      this._setActive(false)
      this.markDirty()
      return
    }
    this.spawnNear(playerPos)
  }

  reset() {
    this._board = makeInitialBoard()
    this.turn = 'w'
    this.selected = null
    this._autoTimer = 0

    this.markDirty()

    this._buildStaticBoard()
    this._syncPieces()
  }

  getStatusLine() {
    if (!this.active) return ''
    const side = this.turn === 'w' ? 'White' : 'Black'
    const sel = this.selected ? ` • Selected: ${String.fromCharCode(97 + this.selected.x)}${this.selected.y + 1}` : ''
    return `Chess: ${side} to move${this.autoPlay ? ' • Auto' : ''}${sel}`
  }

  _syncPieces() {
    // Keep only board tiles in pickables; pieces are rebuilt every sync.
    this._pickables = this._pickables.filter((o) => o && o.userData && o.userData.chessSquare)

    // Remove old
    for (const obj of this._pieceMeshes.values()) this.group.remove(obj)
    this._pieceMeshes.clear()

    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const p = this._board[y][x]
        if (!p) continue
        const mesh = makeChessPieceMesh(p.c, p.t)
        mesh.position.copy(this._squareCenterWorld(x, y))
        mesh.position.y = this.boardY + 0.02
        mesh.userData = { chessPiece: { x, y } }
        this.group.add(mesh)
        this._pickables.push(mesh)
        this._pieceMeshes.set(this._squareKey(x, y), mesh)
      }
    }
  }

  _legalMovesForSelected() {
    if (!this.selected) return []
    const p = this._board[this.selected.y][this.selected.x]
    if (!p || p.c !== this.turn) return []
    return genLegalMoves(this._board, this.turn).filter((m) => m.fx === this.selected.x && m.fy === this.selected.y)
  }

  _tryMoveTo(tx, ty) {
    if (!this.selected) return false
    const legal = this._legalMovesForSelected()
    const m = legal.find((mm) => mm.tx === tx && mm.ty === ty)
    if (!m) return false

    this._board = makeMoveOnBoard(this._board, m)
    this.turn = opposite(this.turn)
    this.selected = null
    this._syncPieces()
    this.markDirty()
    return true
  }

  handleClick(raycaster) {
    if (!this.active) return false

    const hits = raycaster.intersectObjects(this._pickables, true)
    if (hits.length === 0) return false

    // Walk up to a node that has chessSquare or chessPiece
    let o = hits[0].object
    while (o && !o.userData?.chessSquare && !o.userData?.chessPiece) o = o.parent
    if (!o) return false

    if (o.userData.chessPiece) {
      const { x, y } = o.userData.chessPiece
      const p = this._board[y][x]
      if (p && p.c === this.turn) {
        this.selected = { x, y }
        return true
      }
      // Clicking an enemy piece counts as trying to move onto its square (capture)
      if (this.selected) return this._tryMoveTo(x, y)
      return true
    }

    if (o.userData.chessSquare) {
      const { x, y } = o.userData.chessSquare
      if (!this.selected) return true
      return this._tryMoveTo(x, y)
    }

    return false
  }

  update(dt) {
    if (!this.active) return

    if (!this.autoPlay) return

    this._autoTimer += dt
    if (this._autoTimer < 0.8) return
    this._autoTimer = 0

    const legal = genLegalMoves(this._board, this.turn)
    if (legal.length === 0) {
      // Stalemate/checkmate: just reset for a new game.
      this.reset()
      return
    }

    // Simple “animal AI”: random legal move.
    const m = legal[Math.floor(Math.random() * legal.length)]
    this._board = makeMoveOnBoard(this._board, m)
    this.turn = opposite(this.turn)
    this.selected = null
    this._syncPieces()
    this.markDirty()
  }

  debugDescribeSquare(x, y) {
    const p = this._board[y][x]
    if (!p) return 'Empty'
    return `${p.c === 'w' ? 'White' : 'Black'} ${pieceCharToName(p.t)}`
  }
}
