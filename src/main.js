import './style.css'
import * as THREE from 'three'
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Sky } from 'three/examples/jsm/objects/Sky.js'

import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js'
import { BrightnessContrastShader } from 'three/examples/jsm/shaders/BrightnessContrastShader.js'
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js'

import { createAtlasTexture } from './voxel/atlas.js'
import {
  BLOCK,
  BLOCK_NAMES,
  CHUNK,
  WORLD,
  chunkCoord,
  chunkKey,
  inBounds,
  isCollidableType,
  worldToCell,
} from './voxel/constants.js'
import { buildChunkGeometries } from './voxel/mesher.js'
import { VoxelWorld, heightAt, setWorldGenOffset, WATER_LEVEL, OCEAN_Z_END } from './voxel/world.js'
import { MobSystem } from './mobs/mobSystem.js'
import { ItemSystem } from './items/itemSystem.js'
import { AnimalChess } from './minigames/animalChess.js'
import { PlantSystem } from './plants/plantSystem.js'

const clamp01 = (n) => Math.max(0, Math.min(1, n))
const lerp = (a, b, t) => a + (b - a) * t
const lerpColor = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t)
const randRange = (a, b) => a + Math.random() * (b - a)
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))

const app = document.querySelector('#app')
app.innerHTML = `
  <div id="hud">
    <div id="menu" class="menu">
      <div class="menuCard menuCardMain">
        <div class="menuTopBar">
          <div class="menuLogoWrap">
            <div class="menuLogo">MINECRAFT</div>
          </div>
        </div>

        <div class="menuBodyWrap">

        <div id="menuRoot" class="menuRoot">
          <div class="menuRootMain">
            <button id="menuPlayBtn" class="menuBtn menuRootBtn">Play</button>
            <button id="menuSettingsBtn" class="menuBtn menuRootBtn">Settings</button>
            <button id="menuRealmsBtn" class="menuBtn menuRootBtn accent">Realms</button>
            <button id="menuMarketplaceBtn" class="menuBtn menuRootBtn">Marketplace</button>
          </div>

          <div class="menuRootSide">
            <div class="menuProfileCard">
              <div id="menuProfileTitle" class="menuProfileTitle">Player</div>
              <div id="menuProfileSub" class="menuProfileSub">Offline</div>
              <div class="menuProfileAvatar" aria-hidden="true"></div>
            </div>
            <button id="menuDressingRoomBtn" class="menuBtn menuRootSideBtn">Dressing Room</button>
          </div>
        </div>

        <div id="menuCreateWorld" class="menuPage hidden menuCreateWorld">
          <div class="menuCreateHeader">
            <button id="menuBackFromCreateWorldBtn" class="menuCreateBack">&lt; Create New World</button>
            <div class="menuCreateHeaderTitle">Game Settings</div>
          </div>

          <div class="menuCreateBody">
            <div class="menuCreateLeft">
              <div class="menuCreatePreview">
                <div class="menuCreatePreviewInner">Preview</div>
              </div>

              <div class="menuCreateNav">
                <div class="menuCreateNavItem active">Game</div>
                <div class="menuCreateNavItem disabled">Multiplayer</div>
                <div class="menuCreateNavItem disabled">Add-Ons</div>
              </div>

              <div class="menuCreateButtons">
                <button id="menuCreateWorldConfirmBtn" class="menuCreateBtn primary">Create</button>
                <button class="menuCreateBtn secondary" disabled>Create on Realms</button>
              </div>
            </div>

            <div class="menuCreateRight">
              <div class="menuCreateNotice">Achievements cannot be earned in this world.</div>

              <div class="menuCreatePanel">
                <div class="menuCreateLabel">World Name</div>
                <input id="createWorldName" class="menuCreateInput" placeholder="My World" />

                <div class="menuCreateLabel">Default Game Mode</div>
                <select id="createWorldMode" class="menuCreateSelect">
                  <option value="survival">Survival</option>
                  <option value="creative">Creative</option>
                </select>

                <div class="menuCreateLabel">Difficulty</div>
                <select id="createWorldDifficulty" class="menuCreateSelect">
                  <option value="normal">Normal</option>
                  <option value="peaceful">Peaceful</option>
                </select>

                <div class="menuCreateLabel">World Preferences</div>
                <label class="menuCreateCheckRow"><input type="checkbox" disabled /> Starting Map</label>
                <label class="menuCreateCheckRow"><input type="checkbox" disabled /> Bonus Chest</label>
              </div>
            </div>
          </div>
        </div>

        <div id="menuPlay" class="menuPage hidden">
          <div class="menuSectionTitle">Play</div>
          <button id="menuNewWorldBtn" class="menuBtn">New World</button>
          <div class="menuRow">
            <label class="menuLabel" for="menuCreativeToggle">Creative</label>
            <input id="menuCreativeToggle" class="menuCheckbox" type="checkbox" />
          </div>
          <div class="menuRow">
            <label class="menuLabel" for="menuPeacefulToggle">Peaceful</label>
            <input id="menuPeacefulToggle" class="menuCheckbox" type="checkbox" />
          </div>
          <button id="menuSavedWorldBtn" class="menuBtn">Saved Worlds</button>
          <button id="menuModsBtn" class="menuBtn">Mods</button>
          <button id="menuBackFromPlayBtn" class="menuBtn secondary">Back</button>
        </div>

        <div id="menuMods" class="menuPage hidden">
          <div class="menuSectionTitle">Mods</div>
          <div class="menuSaveRow">
            <div class="menuSaveLeft">
              <div class="menuSaveName">Endless Night</div>
              <div class="menuSaveMeta">A world with no morning. It stays night forever.</div>
            </div>
            <div class="menuSaveActions">
              <button id="menuEndlessNightBtn" class="menuBtnSmall">Play</button>
            </div>
          </div>

          <div class="menuSaveRow">
            <div class="menuSaveLeft">
              <div class="menuSaveName">Scariest World</div>
              <div class="menuSaveMeta">A staring monster sky and a night stalker that kills you on touch.</div>
            </div>
            <div class="menuSaveActions">
              <button id="menuScariestWorldBtn" class="menuBtnSmall">Play</button>
            </div>
          </div>

          <div class="menuSaveRow">
            <div class="menuSaveLeft">
              <div class="menuSaveName">Parkour Course Challenge</div>
              <div class="menuSaveMeta">A void parkour course with 1-block gaps. 1 jump = 1 score. Easy → Medium → Hard forward. No monsters.</div>
            </div>
            <div class="menuSaveActions">
              <button id="menuParkourCourseBtn" class="menuBtnSmall">Play</button>
            </div>
          </div>

          <div class="menuSaveRow">
            <div class="menuSaveLeft">
              <div class="menuSaveName">One Block Challenge</div>
              <div class="menuSaveMeta">A void world with a single block. Break blocks to collect them; placing costs inventory.</div>
            </div>
            <div class="menuSaveActions">
              <button id="menuOneBlockBtn" class="menuBtnSmall">Play</button>
            </div>
          </div>

          <div class="menuSaveRow">
            <div class="menuSaveLeft">
              <div class="menuSaveName">Want to go to the space</div>
              <div class="menuSaveMeta">A space world. Press R to spawn a rocket and live in space.</div>
            </div>
            <div class="menuSaveActions">
              <button id="menuSpaceBtn" class="menuBtnSmall">Play</button>
            </div>
          </div>

          <div class="menuSaveRow">
            <div class="menuSaveLeft">
              <div class="menuSaveName">Hardcore Mode</div>
              <div class="menuSaveMeta">No respawn. If you die, you are banned from that world. History shows a recording.</div>
            </div>
            <div class="menuSaveActions">
              <button id="menuHardcoreBtn" class="menuBtnSmall">Play</button>
            </div>
          </div>
          <button id="menuBackFromModsBtn" class="menuBtn secondary">Back</button>
        </div>

        <div id="menuSaves" class="menuPage hidden">
          <div class="menuSectionTitle">Saved Worlds</div>
          <div class="menuRow">
            <input id="menuNewWorldName" class="menuInput" placeholder="New world name (optional)" />
            <button id="menuCreateWorldBtn" class="menuBtnSmall">Create</button>
          </div>
          <div class="menuRow">
            <label class="menuLabel" for="menuCreateCreativeToggle">Creative</label>
            <input id="menuCreateCreativeToggle" class="menuCheckbox" type="checkbox" />
          </div>
          <div class="menuRow">
            <label class="menuLabel" for="menuCreatePeacefulToggle">Peaceful</label>
            <input id="menuCreatePeacefulToggle" class="menuCheckbox" type="checkbox" />
          </div>
          <div id="menuSavesList" class="menuSavesList"></div>
          <button id="menuBackFromSavesBtn" class="menuBtn secondary">Back</button>
        </div>

        <div id="menuSettings" class="menuPage hidden">
          <div class="menuSectionTitle">Settings</div>
          <button id="menuCostumeBtn" class="menuBtn">Costume</button>
          <button id="menuBackFromSettingsBtn" class="menuBtn secondary">Back</button>
        </div>

        <div id="menuCostume" class="menuPage hidden">
          <div class="menuSectionTitle">Costume</div>
          <div class="menuRow">
            <label class="menuLabel">Shirt</label>
            <input id="costumeShirt" class="menuColor" type="color" value="#2f7ad8" />
          </div>
          <div class="menuRow">
            <label class="menuLabel">Pants</label>
            <input id="costumePants" class="menuColor" type="color" value="#2b3c9d" />
          </div>
          <div class="menuRow">
            <label class="menuLabel">Hair</label>
            <input id="costumeHair" class="menuColor" type="color" value="#2b1b12" />
          </div>
          <div class="menuRow">
            <label class="menuLabel">Skin</label>
            <input id="costumeSkin" class="menuColor" type="color" value="#d9b38c" />
          </div>
          <button id="menuBackFromCostumeBtn" class="menuBtn secondary">Back</button>
        </div>

        </div>

        <div class="menuFooter">
          <div class="menuFooterLeft">© Voxel Sandbox</div>
          <div id="menuVersion" class="menuFooterRight">v0.0.1</div>
        </div>
      </div>
    </div>

    <div id="underwaterTint" class="underwaterTint hidden" aria-hidden="true"></div>

    <div id="title">Voxel Sandbox</div>
    <div id="help">Click to play • Arrows move • Space jump • Mouse1 break • Mouse2 place • 1-8 select • E eat • Q chat • X menu • R reset • F5 view • C city • V chess • M car • A airport • Shift+A plane • H train • Shift+H ride • Esc unlock</div>
    <div id="disasterAlarm" class="disasterAlarm hidden" role="status" aria-live="assertive"></div>
    <button id="accountBtn" aria-label="Account" class="accountBtn">Account</button>
    <div id="auth" aria-label="Account" class="auth hidden"></div>
    <div id="brightness" aria-label="Brightness"></div>
    <div id="health" aria-label="Health"></div>
    <button id="eatBtn" aria-label="Eat" class="eatBtn">Eat Apple (E)</button>
    <div id="tracker" aria-label="Tracker"></div>
    <div id="status"></div>
    <div id="chat" class="chat hidden" aria-label="Chat">
      <div id="commandPanel" class="commandPanel hidden" aria-label="Commands">
        <div id="commandEmpty" class="commandEmpty">Type a command</div>
        <input id="commandInput" class="chatInput commandInput" placeholder="/switchcreativemode" />
        <div class="chatHint">Enter to run • Esc to close</div>
        <div id="commandStatus" class="chatHint commandStatus hidden"></div>
      </div>
      <div id="aiPanel" class="aiPanel hidden" aria-label="AI Help">
        <div class="commandEmpty">AI Help</div>
        <div id="aiLog" class="aiLog" aria-label="AI conversation"></div>
        <input id="aiInput" class="chatInput aiInput" placeholder="Ask: how do I play?" />
        <div class="chatHint">Enter to ask • Esc to close</div>
      </div>
      <div id="chatLog" class="chatLog" aria-label="Chat messages"></div>
      <button id="aiHelpBtn" class="chatAiBtn" type="button">AI Help</button>
      <input id="chatInput" class="chatInput" placeholder="Type a message..." maxlength="200" />
      <div id="chatHint" class="chatHint">Enter to send • Q/Esc to close</div>
    </div>
    <div id="collection" aria-label="Collection"></div>
    <div id="crosshair" aria-hidden="true"></div>

    <div id="jumpscare" class="jumpscare hidden" aria-hidden="true">
      <div class="jumpscareFace" aria-hidden="true">
        <div class="jumpscareEyes"></div>
        <div class="jumpscareMouth"></div>
      </div>
    </div>

    <div id="transportPrompt" class="transportPrompt hidden" aria-label="Transport">
      <div class="transportPromptCard">
        <div id="transportPromptTitle" class="transportPromptTitle">Transport</div>
        <div id="transportPromptHint" class="transportPromptHint">A = Airport (Plane) • H = Train</div>
        <div id="transportPromptBody" class="transportPromptBody">Do you want to be Passenger or Pilot?</div>

        <div id="transportPromptDestWrap" class="transportPromptDestWrap hidden">
          <input id="transportPromptDestInput" class="menuInput transportPromptInput" placeholder="Where do you want to go? (x,z)" />
        </div>

        <div id="transportPromptBtnsRole" class="transportPromptBtns">
          <button id="transportPromptPassengerBtn" class="menuBtn">Passenger</button>
          <button id="transportPromptPilotBtn" class="menuBtn">Pilot</button>
        </div>

        <div id="transportPromptBtnsGo" class="transportPromptBtns hidden">
          <button id="transportPromptGoBtn" class="menuBtn transportPromptGoBtn">Go</button>
        </div>
      </div>
    </div>

    <div id="phone" class="phone hidden" aria-label="Phone">
      <div class="phoneCard">
        <div class="phoneTitle">Phone</div>
        <div class="phoneBody">
          <button id="phoneCallAmbulanceBtn" class="menuBtn">Call ambulance (hospital)</button>
          <div class="phoneHint">Click to select • W/Esc to close</div>
        </div>
      </div>
    </div>

    <div id="death" class="death" aria-label="Death screen">
      <div class="deathCard">
        <div class="deathTitle">You Died</div>
        <div id="deathSub" class="deathSub">Respawn to continue playing.</div>
        <div id="deathHistory" class="deathHistory hidden">
          <video id="deathHistoryVideo" class="deathHistoryVideo" controls playsinline></video>
        </div>
        <div class="deathActions">
          <button id="respawnBtn" class="deathBtn">Respawn</button>
          <button id="deathHomeBtn" class="deathBtn secondary">Home</button>
        </div>
      </div>
    </div>
  </div>
`

const statusEl = document.querySelector('#status')
const healthEl = document.querySelector('#health')
const collectionEl = document.querySelector('#collection')
const brightnessEl = document.querySelector('#brightness')
const authEl = document.querySelector('#auth')
const trackerEl = document.querySelector('#tracker')
const accountBtn = document.querySelector('#accountBtn')
const eatBtn = document.querySelector('#eatBtn')

const chatEl = document.querySelector('#chat')
const chatLogEl = document.querySelector('#chatLog')

const transportPromptEl = document.querySelector('#transportPrompt')
const transportPromptTitleEl = document.querySelector('#transportPromptTitle')
const transportPromptHintEl = document.querySelector('#transportPromptHint')
const transportPromptBodyEl = document.querySelector('#transportPromptBody')
const transportPromptDestWrapEl = document.querySelector('#transportPromptDestWrap')
const transportPromptDestInputEl = document.querySelector('#transportPromptDestInput')
const transportPromptBtnsRoleEl = document.querySelector('#transportPromptBtnsRole')
const transportPromptBtnsGoEl = document.querySelector('#transportPromptBtnsGo')
const transportPromptPassengerBtn = document.querySelector('#transportPromptPassengerBtn')
const transportPromptPilotBtn = document.querySelector('#transportPromptPilotBtn')
const transportPromptGoBtn = document.querySelector('#transportPromptGoBtn')
const chatInputEl = document.querySelector('#chatInput')
const chatHintEl = document.querySelector('#chatHint')

const commandPanelEl = document.querySelector('#commandPanel')
const commandInputEl = document.querySelector('#commandInput')
const commandEmptyEl = document.querySelector('#commandEmpty')
const commandStatusEl = document.querySelector('#commandStatus')

const aiPanelEl = document.querySelector('#aiPanel')
const aiLogEl = document.querySelector('#aiLog')
const aiInputEl = document.querySelector('#aiInput')
const aiHelpBtn = document.querySelector('#aiHelpBtn')

const phoneEl = document.querySelector('#phone')
const phoneCallAmbulanceBtn = document.querySelector('#phoneCallAmbulanceBtn')

const jumpscareEl = document.querySelector('#jumpscare')

const disasterAlarmEl = document.querySelector('#disasterAlarm')
const underwaterTintEl = document.querySelector('#underwaterTint')

let chatOpen = false
let commandOpen = false
let aiOpen = false

const INJURY = {
  brokenLeg: false,
  distanceMoved: 0,
  lastX: 0,
  lastZ: 0,
}

const AMBULANCE = {
  active: false,
  phase: 'idle',
  /** @type {null|{mesh:THREE.Group,pos:THREE.Vector3,vel:THREE.Vector3,yaw:number}} */
  car: null,
  /** @type {null|THREE.Vector3} */
  dest: null,
  /** @type {null|{x:number,y:number,z:number}} */
  bed: null,
  recoverUntilMs: 0,
}

const HARDCORE = {
  recorder: null,
  stream: null,
  chunks: /** @type {BlobPart[]} */ ([]),
  url: '',
  mime: '',
}

const hardcoreClearRecording = () => {
  try {
    if (HARDCORE.url) URL.revokeObjectURL(HARDCORE.url)
  } catch {
    // ignore
  }
  HARDCORE.url = ''
  HARDCORE.chunks = []
  HARDCORE.mime = ''
}

const hardcoreStopRecording = () => {
  try {
    if (HARDCORE.recorder && HARDCORE.recorder.state !== 'inactive') {
      HARDCORE.recorder.stop()
    }
  } catch {
    // ignore
  }

  try {
    if (HARDCORE.stream) {
      for (const t of HARDCORE.stream.getTracks()) t.stop?.()
    }
  } catch {
    // ignore
  }

  HARDCORE.stream = null
  HARDCORE.recorder = null
}

const hardcoreStartRecording = () => {
  if (!WORLD_MODS.hardcoreMode) return
  if (WORLD_MODS.hardcoreDead) return
  if (HARDCORE.recorder) return
  if (typeof MediaRecorder === 'undefined') return

  try {
    const canvas = renderer?.domElement
    if (!canvas || typeof canvas.captureStream !== 'function') return

    hardcoreClearRecording()

    const preferred = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
    let mimeType = ''
    for (const m of preferred) {
      try {
        if (MediaRecorder.isTypeSupported(m)) {
          mimeType = m
          break
        }
      } catch {
        // ignore
      }
    }
    HARDCORE.mime = mimeType

    HARDCORE.stream = canvas.captureStream(30)
    HARDCORE.chunks = []
    HARDCORE.recorder = new MediaRecorder(HARDCORE.stream, mimeType ? { mimeType } : undefined)
    HARDCORE.recorder.addEventListener('dataavailable', (e) => {
      try {
        if (e.data && e.data.size > 0) HARDCORE.chunks.push(e.data)
      } catch {
        // ignore
      }
    })
    HARDCORE.recorder.addEventListener('stop', () => {
      try {
        if (!HARDCORE.chunks.length) return
        const blob = new Blob(HARDCORE.chunks, { type: HARDCORE.mime || 'video/webm' })
        HARDCORE.url = URL.createObjectURL(blob)
      } catch {
        // ignore
      }
    })
    HARDCORE.recorder.start(250)
  } catch {
    hardcoreStopRecording()
  }
}

const showHardcoreHistory = () => {
  if (!WORLD_MODS.hardcoreMode) return

  try {
    deathHistoryEl?.classList.remove('hidden')
  } catch {
    // ignore
  }

  if (!HARDCORE.url) {
    // If the recorder just stopped, the 'stop' handler might not have run yet.
    try {
      if (HARDCORE.chunks.length) {
        const blob = new Blob(HARDCORE.chunks, { type: HARDCORE.mime || 'video/webm' })
        HARDCORE.url = URL.createObjectURL(blob)
      }
    } catch {
      // ignore
    }
  }

  if (!HARDCORE.url) {
    try {
      showStatusToast('No recording available in this browser.', 2400)
    } catch {
      // ignore
    }
    return
  }

  try {
    if (deathHistoryVideoEl) {
      deathHistoryVideoEl.src = HARDCORE.url
      deathHistoryVideoEl.currentTime = 0
      deathHistoryVideoEl.play?.()
    }
  } catch {
    // ignore
  }
}

const updateDeathUiForMode = () => {
  const hardcore = !!WORLD_MODS.hardcoreMode
  try {
    if (respawnBtn) respawnBtn.textContent = hardcore ? 'History' : 'Respawn'
  } catch {
    // ignore
  }
  try {
    if (deathSubEl) {
      deathSubEl.textContent = hardcore
        ? 'Hardcore mode: you are banned from this world after death.'
        : 'Respawn to continue playing.'
    }
  } catch {
    // ignore
  }

  try {
    deathHistoryEl?.classList.add('hidden')
    if (deathHistoryVideoEl) {
      deathHistoryVideoEl.pause?.()
      deathHistoryVideoEl.removeAttribute('src')
      deathHistoryVideoEl.load?.()
    }
  } catch {
    // ignore
  }
}

const phoneOpen = () => !!phoneEl && !phoneEl.classList.contains('hidden')

const openPhone = () => {
  if (!phoneEl) return
  phoneEl.classList.remove('hidden')
  try {
    controls.unlock()
  } catch {
    // ignore
  }
}

const closePhone = () => {
  try {
    phoneEl?.classList.add('hidden')
  } catch {
    // ignore
  }
  try {
    if (gameRunning && !playerDead) controls.lock()
  } catch {
    // ignore
  }
}

const breakLeg = () => {
  if (gameMode === 'creative') return
  if (INJURY.brokenLeg) return
  INJURY.brokenLeg = true
  INJURY.distanceMoved = 0
  INJURY.lastX = playerPos.x
  INJURY.lastZ = playerPos.z
  showStatusToast('You broke your leg! Press W to call an ambulance.', 2800)
}

const healLeg = () => {
  INJURY.brokenLeg = false
  INJURY.distanceMoved = 0
}

const brokenLegSpeedMul = () => {
  if (!INJURY.brokenLeg) return 1
  const baseSlow = 0.38
  const stopAfter = 22
  const t = clamp01(INJURY.distanceMoved / stopAfter)
  return Math.max(0, baseSlow * (1 - t))
}
/** @type {{name:string,text:string,system?:boolean,at:number}[]} */
const chatMessages = []

/** @type {{role:'user'|'ai', text:string, at:number}[]} */
const aiMessages = []

const escapeAiText = (txt) => String(txt ?? '').replace(/[<>]/g, '')

const makeAmbulanceMesh = () => {
  // Build from the existing car mesh so it matches the game style.
  const g = makeCarMesh('classic', { scheme: 'white' })
  g.scale.multiplyScalar(1.25)

  const redMat = new THREE.MeshStandardMaterial({ color: 0xd94141, roughness: 0.55, metalness: 0.15 })
  const crossA = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.02, 0.30), redMat)
  crossA.position.set(-0.10, 0.55, 0.0)
  const crossB = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.02, 0.10), redMat)
  crossB.position.set(-0.10, 0.55, 0.0)
  g.add(crossA)
  g.add(crossB)
  return g
}

const spawnAmbulanceWorld = (x, y, z, yaw = 0) => {
  const mesh = makeAmbulanceMesh()
  carGroup.add(mesh)
  const pos = new THREE.Vector3(x, y, z)
  const vel = new THREE.Vector3(0, 0, 0)
  const c = { mesh, pos, vel, yaw }
  cars.push(c)
  mesh.position.set(pos.x, pos.y, pos.z)
  mesh.rotation.y = yaw
  return c
}

const buildHospitalAt = (base) => {
  const x0 = clamp(Math.floor(base.x), 2, WORLD.sizeX - 12)
  const z0 = clamp(Math.floor(base.z), 2, WORLD.sizeZ - 12)
  const y = clamp(Math.floor(base.y), 4, WORLD.sizeY - 10)

  /** @type {{x:number,y:number,z:number,t:number}[]} */
  const es = []

  // Pad + clear space
  for (let dx = 0; dx < 9; dx++) {
    for (let dz = 0; dz < 9; dz++) {
      const x = x0 + dx
      const z = z0 + dz
      es.push({ x, y, z, t: BLOCK.Stone })
      es.push({ x, y: y + 1, z, t: BLOCK.White })
      for (let ay = 2; ay <= 6; ay++) es.push({ x, y: y + ay, z, t: 0 })
    }
  }

  // Small room (7x7) on top of the pad
  const rx0 = x0 + 1
  const rz0 = z0 + 1
  const ry0 = y + 1
  const size = 7
  const wallH = 4

  for (let h = 1; h <= wallH; h++) {
    for (let dx = 0; dx < size; dx++) {
      for (let dz = 0; dz < size; dz++) {
        const edge = dx === 0 || dz === 0 || dx === size - 1 || dz === size - 1
        if (!edge) continue
        const x = rx0 + dx
        const z = rz0 + dz

        // Door opening on the south side
        if (dz === size - 1 && dx === Math.floor(size / 2) && h <= 2) continue

        es.push({ x, y: ry0 + h, z, t: BLOCK.Brick })
      }
    }
  }

  for (let dx = 0; dx < size; dx++) {
    for (let dz = 0; dz < size; dz++) {
      const x = rx0 + dx
      const z = rz0 + dz
      es.push({ x, y: ry0 + wallH + 1, z, t: BLOCK.Stone })
    }
  }

  const bedX = rx0 + 2
  const bedZ = rz0 + 2
  const bedY = ry0 + 1
  es.push({ x: bedX, y: bedY, z: bedZ, t: BLOCK.Bed })

  applyEdits(es, { fromNetwork: false, rebuild: true })
  return { bed: { x: bedX, y: bedY, z: bedZ }, pad: { x: x0 + 4, y: y + 2, z: z0 + 10 } }
}

const startAmbulanceRide = () => {
  if (!INJURY.brokenLeg) return
  if (AMBULANCE.active) return

  try {
    if (activeCar) exitCar()
    if (activePlane) exitPlane()
    if (activeRocket) exitRocket()
    if (activeTrain) exitTrain()
  } catch {
    // ignore
  }

  // Pick a nearby spot for the hospital.
  const px = worldToCell(playerPos.x)
  const pz = worldToCell(playerPos.z)
  const hx = px + 18
  const hz = pz + 18
  const hy = WORLD_MODS.wantToGoToSpace
    ? SPACE.baseY + 1
    : Math.max(4, heightAt(clamp(hx, 0, WORLD.sizeX - 1), clamp(hz, 0, WORLD.sizeZ - 1)) + 1)

  const { bed, pad } = buildHospitalAt({ x: hx, y: hy, z: hz })

  // Spawn a big ambulance near the player.
  const ax = wrapFloat(playerPos.x + 4.5, WORLD.sizeX)
  const az = wrapFloat(playerPos.z + 2.5, WORLD.sizeZ)
  const ay = playerPos.y
  const c = spawnAmbulanceWorld(ax, ay, az, 0)

  // Put player in the ambulance.
  try {
    if (playerVisual) playerVisual.visible = false
  } catch {
    // ignore
  }
  player.velocity.set(0, 0, 0)
  player.onGround = true

  AMBULANCE.active = true
  AMBULANCE.phase = 'toHospital'
  AMBULANCE.car = c
  AMBULANCE.dest = new THREE.Vector3(pad.x + 0.5, pad.y, pad.z + 0.5)
  AMBULANCE.bed = bed
  AMBULANCE.recoverUntilMs = 0
  showStatusToast('Ambulance is taking you to the hospital...', 2400)

  try {
    controls.lock()
  } catch {
    // ignore
  }
}

const renderAi = () => {
  if (!aiLogEl) return
  const parts = []
  for (const m of aiMessages) {
    const safe = escapeAiText(m.text).replace(/\n/g, '<br/>')
    const cls = m.role === 'user' ? 'aiLine user' : 'aiLine ai'
    const prefix = m.role === 'user' ? 'You:' : 'AI:'
    parts.push(`<div class="${cls}"><span class="name">${prefix}</span> ${safe}</div>`)
  }
  aiLogEl.innerHTML = parts.join('')
  aiLogEl.scrollTop = aiLogEl.scrollHeight
}

const addAiMessage = (role, text) => {
  const msg = { role: role === 'user' ? 'user' : 'ai', text: String(text ?? '').trim(), at: Date.now() }
  if (!msg.text) return
  aiMessages.push(msg)
  while (aiMessages.length > 80) aiMessages.shift()
  renderAi()
}

const aiAnswer = (rawQuestion) => {
  const q = String(rawQuestion ?? '').replace(/\s+/g, ' ').trim()
  const s = q.toLowerCase()

  const controlsLine = 'Controls: Click to play • Arrows move • Space jump • Mouse1 break • Mouse2 place • 1-8 select • E eat • Q chat • X menu • R reset • F5 view • C city • V chess • M car • A airport • Shift+A plane • H train • Shift+H ride • Esc unlock'

  const mention = (txt) => String(txt).replace(/\s+/g, ' ').trim()

  if (!q) return 'Ask me something like: “how do I play?” or “how do I use the train?”'

  // If an AI buddy exists, interpret buddy commands first.
  try {
    const buddy = aiBuddyReply(q)
    if (buddy) return buddy
  } catch {
    // ignore
  }

  if (/(how\s*to\s*play|help|what\s*do\s*i\s*do|start)/i.test(q)) {
    return [
      'To start: click the game to lock the mouse, then use the movement keys to explore and build.',
      controlsLine,
      'Tip: Press Q to open chat. Press O to open the command panel. Try /help, /switchcreativemode, /switchsurvivalmode.',
    ].join('\n')
  }

  if (s.includes('control') || s.includes('key') || s.includes('move') || s.includes('jump')) {
    return controlsLine
  }

  if (s.includes('name') || s.includes('player name')) {
    return 'If chat is locked, type your player name into the chat box and press Enter. After that, chat works normally.'
  }

  if (s.includes('creative')) {
    return 'Creative mode: open chat (Q) and use the command panel (O) or type in chat: /switchcreativemode.'
  }
  if (s.includes('survival')) {
    return 'Survival mode: open chat (Q) and type: /switchsurvivalmode.'
  }
  if (s.includes('mod') || s.includes('mods')) {
    return 'Mods: press X to open the menu → Play → Mods. Each mod has its own Play button.'
  }

  if (s.includes('command') || s.includes('/')) {
    return 'Commands: press O to open the command panel, then type a command starting with /. Try /help.'
  }

  if (s.includes('car')) {
    return 'Cars: press M to enter/exit a nearby car. Use arrows to drive.'
  }
  if (s.includes('plane') || s.includes('airport')) {
    return 'Planes: press A for the airport prompt. Press Shift+A to control a plane if available.'
  }
  if (s.includes('train')) {
    return 'Trains: press H for the train prompt. Press Shift+H to ride (or exit) a train.'
  }

  if (s.includes('disaster') || s.includes('flood') || s.includes('tsunami') || s.includes('tornado') || s.includes('meteor') || s.includes('earthquake')) {
    return [
      'Natural disasters happen randomly while playing (each lasts ~60 seconds).',
      'Debug: press N to start/cancel a disaster. Hold Ctrl+N for flood, Shift+N for tornado, Alt+N for tsunami.',
      'If a disaster is active, pressing N cancels it (even from the menu).',
    ].join('\n')
  }

  if (s.includes('multiplayer') || s.includes('login') || s.includes('account') || s.includes('room')) {
    return mention('Multiplayer: click the Account button (top-right). Set a Multiplayer room, then press Copy link and share it with friends. Opening the link puts them in the same room.')
  }

  return [
    "I can help with controls, vehicles, mods, commands, disasters, and multiplayer.",
    "Try asking: 'controls', 'how to use train', 'how to open mods', or 'how to go creative'.",
  ].join('\n')
}

const openAiPanel = () => {
  if (!aiPanelEl || !aiInputEl) return
  if (!chatOpen) openChat()
  // Keep panels mutually exclusive.
  if (commandOpen) closeCommandPanel()

  try {
    const title = aiPanelEl.querySelector('.commandEmpty')
    if (title) title.textContent = AI_BUDDY.active ? 'AI Player' : 'AI Help'
    aiInputEl.placeholder = AI_BUDDY.active ? 'Tell the AI player: follow me / stay' : 'Ask: how do I play?'
  } catch {
    // ignore
  }

  aiOpen = true
  aiPanelEl.classList.remove('hidden')
  if (aiMessages.length === 0) {
    addAiMessage('ai', AI_BUDDY.active
      ? 'Hi! I am your AI player. Say: “follow me” or “stay”.'
      : 'Ask me how to play, controls, vehicles, mods, commands, disasters, or multiplayer.')
  }
  clearMovementInput()
  window.setTimeout(() => {
    try {
      aiInputEl.focus()
      aiInputEl.select?.()
    } catch {
      // ignore
    }
  }, 0)
}

const closeAiPanel = () => {
  aiOpen = false
  try {
    aiPanelEl?.classList.add('hidden')
    if (aiInputEl) aiInputEl.value = ''
    aiInputEl?.blur?.()
  } catch {
    // ignore
  }
}

const toggleAiPanel = () => {
  if (aiOpen) closeAiPanel()
  else openAiPanel()
}

const escapeChatText = (txt) => String(txt ?? "").replace(/[<>]/g, "")

const renderChat = () => {
  if (!chatLogEl) return
  const parts = []
  for (const m of chatMessages) {
    const safeName = escapeChatText(m.name)
    const safeText = escapeChatText(m.text)
    if (m.system) parts.push(`<div class="chatLine system">${safeText}</div>`)
    else parts.push(`<div class="chatLine"><span class="name">${safeName}:</span> ${safeText}</div>`)
  }
  chatLogEl.innerHTML = parts.join("")
  chatLogEl.scrollTop = chatLogEl.scrollHeight
}

const addChatMessage = (name, text, { system = false } = {}) => {
  const msg = {
    name: String(name ?? "player"),
    text: String(text ?? "").trim(),
    system: !!system,
    at: Date.now(),
  }
  if (!msg.text) return
  chatMessages.push(msg)
  while (chatMessages.length > 60) chatMessages.shift()
  renderChat()
}

// Chat name gate: if the player isn't logged in and hasn't set a name,
// use the chat input to capture their name (no browser prompt).
let nameGateHintShown = false

const hasPlayerName = () => {
  try {
    return !!cleanPlayerName(authUsername) || !!cleanPlayerName(playerName)
  } catch {
    return false
  }
}

const updateChatNameGateUI = () => {
  if (!chatInputEl || !chatHintEl) return
  if (!hasPlayerName()) {
    chatInputEl.placeholder = 'Ask Here The Player Name'
    chatHintEl.textContent = 'Enter to set name • Esc to close'
  } else {
    chatInputEl.placeholder = 'Type a message...'
    chatHintEl.textContent = 'Enter to send • Q/Esc to close'
  }
}

const clearMovementInput = () => {
  try {
    input.forward = false
    input.backward = false
    input.left = false
    input.right = false
    input.jump = false
    input.down = false
    input.placeHeld = false
  } catch {
    // ignore
  }
}

const openChat = () => {
  if (!chatEl || !chatInputEl) return
  chatOpen = true
  chatEl.classList.remove("hidden")
  updateChatNameGateUI()
  if (!hasPlayerName() && !nameGateHintShown) {
    nameGateHintShown = true
    addChatMessage('system', 'Enter your player name to enable chat.', { system: true })
  }
  clearMovementInput()
  window.setTimeout(() => {
    try {
      chatInputEl.focus()
      chatInputEl.select?.()
    } catch {
      // ignore
    }
  }, 0)
}

const closeChat = () => {
  if (!chatEl || !chatInputEl) return
  chatOpen = false
  chatEl.classList.add("hidden")
  // Closing chat also closes the command panel.
  try {
    commandOpen = false
    commandPanelEl?.classList.add('hidden')
    commandStatusEl?.classList.add('hidden')
    if (commandStatusEl) commandStatusEl.textContent = ''
    if (commandInputEl) commandInputEl.value = ''
  } catch {
    // ignore
  }
  // Closing chat also closes AI help.
  try {
    aiOpen = false
    aiPanelEl?.classList.add('hidden')
    if (aiInputEl) aiInputEl.value = ''
  } catch {
    // ignore
  }
  try { chatInputEl.blur() } catch {}
}

const setCommandEmptyUI = () => {
  if (!commandEmptyEl || !commandInputEl) return
  const v = String(commandInputEl.value ?? '').trim()
  commandEmptyEl.style.display = v ? 'none' : ''
}

const setCommandStatus = (msg) => {
  if (!commandStatusEl) return
  const t = String(msg ?? '').trim()
  if (!t) {
    commandStatusEl.textContent = ''
    commandStatusEl.classList.add('hidden')
    return
  }
  commandStatusEl.textContent = t
  commandStatusEl.classList.remove('hidden')
}

const runCommand = (text, { fromChat = false } = {}) => {
  const cleaned = String(text ?? '').replace(/\s+/g, ' ').trim()
  const fail = (msg) => {
    if (fromChat) addChatMessage('system', String(msg ?? 'Command error'), { system: true })
    else setCommandStatus(msg)
    return false
  }

  if (!cleaned) return false
  if (!cleaned.startsWith('/')) return fail('Commands must start with /')

  const cmd = cleaned.slice(1).trim()
  if (!cmd) return fail('Type a command after /')

  const parts = cmd.split(' ').filter(Boolean)
  const name = String(parts[0] ?? '').toLowerCase()
  const args = parts.slice(1)

  if (name === 'help') {
    const msg = 'Commands: /switchcreativemode, /switchsurvivalmode, /switchtonight, /spawnaiplayer'
    if (fromChat) addChatMessage('system', msg, { system: true })
    else setCommandStatus(msg)
    return true
  }

  if (name === 'spawnaiplayer') {
    const ok = spawnAiBuddy()
    if (!ok) return fail('Could not spawn AI player')
    if (!fromChat) setCommandStatus('OK')
    return true
  }

  if (name === 'switchcreativemode') {
    setGameMode('creative')
    try { saveGameState(true) } catch {}
    addChatMessage('system', 'Creative mode enabled', { system: true })
    if (!fromChat) setCommandStatus('OK')
    return true
  }

  if (name === 'switchsurvivalmode') {
    setGameMode('survival')
    try { saveGameState(true) } catch {}
    addChatMessage('system', 'Survival mode enabled', { system: true })
    if (!fromChat) setCommandStatus('OK')
    return true
  }

  if (name === 'switchtonight') {
    // Set to midnight immediately (does not force endless night mod).
    DAY.time = 0.0
    try { updateDayNight(0) } catch {}
    try { saveGameState(true) } catch {}
    addChatMessage('system', 'Switched to night', { system: true })
    if (!fromChat) setCommandStatus('OK')
    return true
  }

  return fail('Unknown command (try /help)')
}

const openCommandPanel = () => {
  if (!commandPanelEl || !commandInputEl) return
  if (!chatOpen) openChat()
  if (aiOpen) closeAiPanel()
  commandOpen = true
  commandPanelEl.classList.remove('hidden')
  setCommandEmptyUI()
  setCommandStatus('')
  clearMovementInput()
  window.setTimeout(() => {
    try {
      commandInputEl.focus()
      commandInputEl.select?.()
    } catch {
      // ignore
    }
  }, 0)
}

const closeCommandPanel = () => {
  commandOpen = false
  try {
    commandPanelEl?.classList.add('hidden')
    commandStatusEl?.classList.add('hidden')
    if (commandStatusEl) commandStatusEl.textContent = ''
    if (commandInputEl) commandInputEl.value = ''
    commandInputEl?.blur?.()
  } catch {
    // ignore
  }
}

const toggleCommandPanel = () => {
  if (commandOpen) closeCommandPanel()
  else openCommandPanel()
}

commandInputEl?.addEventListener('input', () => {
  setCommandEmptyUI()
  setCommandStatus('')
})

commandInputEl?.addEventListener('keydown', (e) => {
  // Keep these keys from bubbling into the global keybind handler.
  if (e.key === 'Enter') {
    e.preventDefault()
    e.stopPropagation()
    const ok = runCommand(commandInputEl.value)
    if (ok) {
      commandInputEl.value = ''
      setCommandEmptyUI()
    }
    return
  }
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closeCommandPanel()
  }
})

aiHelpBtn?.addEventListener('click', (e) => {
  e.preventDefault()
  e.stopPropagation()
  toggleAiPanel()
})

phoneCallAmbulanceBtn?.addEventListener('click', (e) => {
  e.preventDefault()
  e.stopPropagation()
  closePhone()
  startAmbulanceRide()
})

aiInputEl?.addEventListener('keydown', (e) => {
  // Keep these keys from bubbling into the global keybind handler.
  if (e.key === 'Enter') {
    e.preventDefault()
    e.stopPropagation()
    const q = String(aiInputEl.value ?? '').trim()
    if (!q) return
    addAiMessage('user', q)
    aiInputEl.value = ''
    addAiMessage('ai', aiAnswer(q))
    return
  }
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closeAiPanel()
    window.setTimeout(() => {
      try { chatInputEl?.focus?.() } catch {}
    }, 0)
  }
})

const toggleChat = () => {
  if (chatOpen) closeChat()
  else openChat()
}

chatInputEl?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault()

    // If player name is missing, treat the chat input as a "set name" field.
    if (!hasPlayerName()) {
      const cleaned = setPlayerNameStored(chatInputEl.value)
      if (!cleaned) {
        addChatMessage('system', 'Invalid name. Use letters/numbers/_/- only.', { system: true })
        chatInputEl.value = ''
        updateChatNameGateUI()
        return
      }
      addChatMessage('system', `Name set to ${cleaned}`, { system: true })
      chatInputEl.value = ''
      updateChatNameGateUI()
      return
    }

    const ok = sendChat(chatInputEl.value)
    if (ok) chatInputEl.value = ""
    return
  }
  if (e.key === "Escape") {
    e.preventDefault()
    closeChat()
  }
})

const deathEl = document.querySelector('#death')
const deathSubEl = document.querySelector('#deathSub')
const deathHistoryEl = document.querySelector('#deathHistory')
const deathHistoryVideoEl = document.querySelector('#deathHistoryVideo')
const respawnBtn = document.querySelector('#respawnBtn')
const deathHomeBtn = document.querySelector('#deathHomeBtn')

const menuEl = document.querySelector('#menu')
const menuRootEl = document.querySelector('#menuRoot')
const menuPlayEl = document.querySelector('#menuPlay')
const menuCreateWorldEl = document.querySelector('#menuCreateWorld')
const menuSavesEl = document.querySelector('#menuSaves')
const menuSettingsEl = document.querySelector('#menuSettings')
const menuCostumeEl = document.querySelector('#menuCostume')
const menuModsEl = document.querySelector('#menuMods')

const menuPlayBtn = document.querySelector('#menuPlayBtn')
const menuSettingsBtn = document.querySelector('#menuSettingsBtn')
const menuRealmsBtn = document.querySelector('#menuRealmsBtn')
const menuMarketplaceBtn = document.querySelector('#menuMarketplaceBtn')
const menuDressingRoomBtn = document.querySelector('#menuDressingRoomBtn')
const menuProfileTitleEl = document.querySelector('#menuProfileTitle')
const menuProfileSubEl = document.querySelector('#menuProfileSub')
const menuVersionEl = document.querySelector('#menuVersion')
const menuNewWorldBtn = document.querySelector('#menuNewWorldBtn')
const menuSavedWorldBtn = document.querySelector('#menuSavedWorldBtn')
const menuModsBtn = document.querySelector('#menuModsBtn')
const menuEndlessNightBtn = document.querySelector('#menuEndlessNightBtn')
const menuScariestWorldBtn = document.querySelector('#menuScariestWorldBtn')
const menuParkourCourseBtn = document.querySelector('#menuParkourCourseBtn')
const menuOneBlockBtn = document.querySelector('#menuOneBlockBtn')
const menuSpaceBtn = document.querySelector('#menuSpaceBtn')
const menuHardcoreBtn = document.querySelector('#menuHardcoreBtn')
const menuBackFromPlayBtn = document.querySelector('#menuBackFromPlayBtn')
const menuBackFromModsBtn = document.querySelector('#menuBackFromModsBtn')
const menuBackFromCreateWorldBtn = document.querySelector('#menuBackFromCreateWorldBtn')
const menuCreateWorldConfirmBtn = document.querySelector('#menuCreateWorldConfirmBtn')
const createWorldNameEl = document.querySelector('#createWorldName')
const createWorldModeEl = document.querySelector('#createWorldMode')
const createWorldDifficultyEl = document.querySelector('#createWorldDifficulty')
const menuNewWorldName = document.querySelector('#menuNewWorldName')
const menuCreateWorldBtn = document.querySelector('#menuCreateWorldBtn')
const menuCreativeToggle = document.querySelector('#menuCreativeToggle')
const menuCreateCreativeToggle = document.querySelector('#menuCreateCreativeToggle')
const menuPeacefulToggle = document.querySelector('#menuPeacefulToggle')
const menuCreatePeacefulToggle = document.querySelector('#menuCreatePeacefulToggle')
const menuSavesList = document.querySelector('#menuSavesList')
const menuBackFromSavesBtn = document.querySelector('#menuBackFromSavesBtn')
const menuCostumeBtn = document.querySelector('#menuCostumeBtn')
const menuBackFromSettingsBtn = document.querySelector('#menuBackFromSettingsBtn')
const menuBackFromCostumeBtn = document.querySelector('#menuBackFromCostumeBtn')

const updateMenuProfilePanel = () => {
  if (menuProfileTitleEl) menuProfileTitleEl.textContent = authUsername || playerName || 'Player'
  if (menuProfileSubEl) menuProfileSubEl.textContent = authToken ? 'Online' : 'Offline'
  if (menuVersionEl) {
    // Keep it simple; this is just the UI label in the menu.
    if (!menuVersionEl.textContent || !String(menuVersionEl.textContent).trim()) {
      menuVersionEl.textContent = 'v0.0.1'
    }
  }
}

const costumeShirt = document.querySelector('#costumeShirt')
const costumePants = document.querySelector('#costumePants')
const costumeHair = document.querySelector('#costumeHair')
const costumeSkin = document.querySelector('#costumeSkin')

const GAME_STATE_KEY = 'voxel_sandbox_state_v1'
const NEW_WORLD_MODE_KEY = 'voxel_new_world_mode_v1'
const NEW_WORLD_PEACEFUL_KEY = 'voxel_new_world_peaceful_v1'
const AUTH_TOKEN_KEY = 'voxel_auth_token_v1'
const AUTH_USERNAME_KEY = 'voxel_auth_username_v1'
const PLAYER_NAME_KEY = 'voxel_player_name_v1'
const MP_ROOM_KEY = 'voxel_mp_room_v1'
const APPEARANCE_KEY = 'voxel_appearance_v1'

const isQuotaExceededError = (e) => {
  const name = String(e?.name ?? '')
  const msg = String(e?.message ?? '')
  const code = Number(e?.code)
  return (
    name === 'QuotaExceededError' ||
    code === 22 ||
    code === 1014 ||
    /quota/i.test(msg)
  )
}

const storageGetPreferSession = (key) => {
  try {
    const v = sessionStorage.getItem(key)
    if (v != null) return v
  } catch {
    // ignore
  }
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const storageRemoveEverywhere = (key) => {
  try {
    localStorage.removeItem(key)
  } catch {
    // ignore
  }
  try {
    sessionStorage.removeItem(key)
  } catch {
    // ignore
  }
}

const storageSetPreferLocal = (key, value) => {
  const v = String(value ?? '')
  if (!v) {
    storageRemoveEverywhere(key)
    return 'none'
  }

  try {
    localStorage.setItem(key, v)
    try {
      sessionStorage.removeItem(key)
    } catch {
      // ignore
    }
    return 'local'
  } catch (e) {
    if (isQuotaExceededError(e)) {
      try {
        sessionStorage.setItem(key, v)
        return 'session'
      } catch {
        return 'memory'
      }
    }
    return 'memory'
  }
}

const setCreativeToggles = (on) => {
  const v = !!on
  if (menuCreativeToggle) menuCreativeToggle.checked = v
  if (menuCreateCreativeToggle) menuCreateCreativeToggle.checked = v
  try {
    localStorage.setItem(NEW_WORLD_MODE_KEY, v ? 'creative' : 'survival')
  } catch {
    // ignore
  }
}

// Restore last choice
try {
  const m = String(localStorage.getItem(NEW_WORLD_MODE_KEY) ?? '').toLowerCase()
  if (m) setCreativeToggles(m === 'creative')
} catch {
  // ignore
}

menuCreativeToggle?.addEventListener('change', () => setCreativeToggles(!!menuCreativeToggle.checked))
menuCreateCreativeToggle?.addEventListener('change', () => setCreativeToggles(!!menuCreateCreativeToggle.checked))

const setPeacefulToggles = (on) => {
  const v = !!on
  if (menuPeacefulToggle) menuPeacefulToggle.checked = v
  if (menuCreatePeacefulToggle) menuCreatePeacefulToggle.checked = v
  try {
    localStorage.setItem(NEW_WORLD_PEACEFUL_KEY, v ? '1' : '0')
  } catch {
    // ignore
  }
}

try {
  const v = String(localStorage.getItem(NEW_WORLD_PEACEFUL_KEY) ?? '').trim()
  if (v) setPeacefulToggles(v === '1' || v.toLowerCase() === 'true')
} catch {
  // ignore
}

menuPeacefulToggle?.addEventListener('change', () => setPeacefulToggles(!!menuPeacefulToggle.checked))
menuCreatePeacefulToggle?.addEventListener('change', () => setPeacefulToggles(!!menuCreatePeacefulToggle.checked))

const normalizeSlot = (raw) => {
  const s = String(raw ?? '').trim().replace(/\s+/g, '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
  return s || 'world1'
}

const stateKeyForSlot = (slot) => `${GAME_STATE_KEY}:${normalizeSlot(slot)}`
const editsKeyForSlot = (slot) => VoxelWorld.storageKey(normalizeSlot(slot))

const regionKey = (rx, rz) => `${Math.trunc(Number(rx) || 0)},${Math.trunc(Number(rz) || 0)}`

// Region-aware edits key. Region (0,0) uses the legacy slot key for backward compatibility.
const editsKeyForSlotRegion = (slot, rx, rz) => {
  const base = editsKeyForSlot(slot)
  const k = regionKey(rx, rz)
  return k === '0,0' ? base : `${base}:region:${k}`
}

let currentSlot = 'world1'

// World regions: stepping past the void edge swaps to a new region (new deterministic generation).
let WORLD_REGION = { x: 0, z: 0 }
/** @type {{[k:string]: {x:number,y:number,z:number}}} */
let REGION_POS = {}

const setWorldRegion = (rx, rz) => {
  WORLD_REGION = { x: Math.trunc(Number(rx) || 0), z: Math.trunc(Number(rz) || 0) }
  // Generation offset uses world sizes so each region produces distinct terrain.
  setWorldGenOffset(WORLD_REGION.x * WORLD.sizeX, WORLD_REGION.z * WORLD.sizeZ)
  // Separate edit storage per region.
  world.setStorageKey(editsKeyForSlotRegion(currentSlot, WORLD_REGION.x, WORLD_REGION.z))
}

const normalizeRoom = (raw) => {
  const s = String(raw ?? '').trim()
  const cleaned = s.replace(/\s+/g, '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
  return cleaned
}

const getMultiplayerRoom = () => {
  const roomFromUrl = normalizeRoom(new URLSearchParams(location.search).get('room'))
  if (roomFromUrl) {
    try {
      localStorage.setItem(MP_ROOM_KEY, roomFromUrl)
    } catch {
      // ignore
    }
    return roomFromUrl
  }
  const stored = normalizeRoom(localStorage.getItem(MP_ROOM_KEY) ?? '')
  // Avoid auto-connecting people to a "default" room; only connect when a
  // room is explicitly set (via URL or Account UI).
  return stored && stored !== 'default' ? stored : ''
}

const multiplayerShareUrl = (room) => {
  const r = normalizeRoom(room)
  const url = new URL(location.href)
  if (r) url.searchParams.set('room', r)
  else url.searchParams.delete('room')
  return url.toString()
}

const copyText = async (text) => {
  const t = String(text ?? '')
  if (!t) return false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(t)
      return true
    }
  } catch {
    // ignore
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = t
    ta.setAttribute('readonly', 'true')
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    ta.style.top = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return !!ok
  } catch {
    return false
  }
}

const escapeHtml = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

const slotHasLocalSave = (slot) => {
  const s = normalizeSlot(slot)
  return !!localStorage.getItem(stateKeyForSlot(s)) || !!localStorage.getItem(editsKeyForSlot(s))
}

const discoverLocalSlots = () => {
  /** @type {Set<string>} */
  const slots = new Set()
  const statePrefix = `${GAME_STATE_KEY}:`
  const editsPrefix = `${VoxelWorld.legacyStorageKey()}:`

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k) continue
      if (k.startsWith(statePrefix)) {
        slots.add(normalizeSlot(k.slice(statePrefix.length)))
      } else if (k.startsWith(editsPrefix)) {
        slots.add(normalizeSlot(k.slice(editsPrefix.length)))
      }
    }
  } catch {
    // ignore
  }

  return slots
}

const friendlySlotLabel = (slot) => {
  const s = normalizeSlot(slot)
  const m = s.match(/^world(\d+)$/i)
  if (m) return `World ${Number(m[1])}`
  if (s === 'world1') return 'World 1'
  return s
}

const listKnownSlots = () => {
  const slots = new Set()
  for (const s of discoverLocalSlots()) slots.add(s)
  for (const s of serverSavesIndex.keys()) slots.add(normalizeSlot(s))
  return Array.from(slots)
}

const readLocalStateSnapshot = (slot) => {
  try {
    const raw = localStorage.getItem(stateKeyForSlot(slot))
    if (!raw) return null
    const data = JSON.parse(raw)
    if (!data || typeof data !== 'object') return null
    return data
  } catch {
    return null
  }
}

const loadLocalSlotWorld = (slot) => {
  setActiveSlot(slot)

  const snap = readLocalStateSnapshot(currentSlot)
  const mods = snap && typeof snap.mods === 'object' ? snap.mods : null
  const oneBlock = !!(mods && mods.oneBlockChallenge)
  const parkour = !!(mods && mods.parkourCourseChallenge)
  const space = !!(mods && mods.wantToGoToSpace)

  // Restore saved region before generating/loading edits.
  try {
    const r = snap && typeof snap === 'object' ? snap.region : null
    const rx = r && typeof r === 'object' ? Math.trunc(Number(r.x) || 0) : 0
    const rz = r && typeof r === 'object' ? Math.trunc(Number(r.z) || 0) : 0
    WORLD_REGION = { x: rx, z: rz }
    setWorldGenOffset(rx * WORLD.sizeX, rz * WORLD.sizeZ)
    world.setStorageKey(editsKeyForSlotRegion(currentSlot, rx, rz))

    // Restore region positions map if present.
    if (snap && typeof snap.regionPos === 'object') {
      REGION_POS = {}
      for (const [k, v] of Object.entries(snap.regionPos)) {
        if (!v || typeof v !== 'object') continue
        const x = Number(v.x)
        const y = Number(v.y)
        const z = Number(v.z)
        if (![x, y, z].every((n) => Number.isFinite(n))) continue
        REGION_POS[String(k)] = { x, y, z }
      }
    }
  } catch {
    // ignore
  }

  edits = []
  if (space) {
    // Void base + deterministic space base.
    world.blocks.clear()
    try {
      buildSpaceBase()
    } catch {
      // ignore
    }
  } else if (oneBlock) {
    // Void base: the world is composed only of edits.
    world.blocks.clear()
  } else if (parkour) {
    // Void base + deterministic parkour platforms.
    world.blocks.clear()
    try {
      buildParkourCourseBase()
    } catch {
      // ignore
    }
  } else {
    world.generate()
  }
  edits = world.loadEdits()

  plants.scanWorld()
  rebuildAllChunks()
  mobs.clear()
  items.clear()
  clearCars()
  clearPlanes()
  clearRockets()
  clearTrains()
  clearVillageState()

  const resumed = loadGameState(currentSlot)

  // If we have an explicit saved position for this region, prefer it.
  try {
    const rk = regionKey(WORLD_REGION.x, WORLD_REGION.z)
    const rp = REGION_POS?.[rk]
    if (rp && [rp.x, rp.y, rp.z].every((n) => Number.isFinite(Number(n)))) {
      playerPos.set(Number(rp.x), Number(rp.y), Number(rp.z))
      if (playerPos.y < -30 || aabbCollides(playerPos.x, playerPos.y, playerPos.z)) spawn()
    } else if (!resumed) {
      spawn()
    }
  } catch {
    if (!resumed) spawn()
  }
  renderCollection()
  return resumed
}

const nextDefaultWorldId = () => {
  const slots = listKnownSlots()
  let maxN = 0
  for (const s of slots) {
    const m = String(s).match(/^world(\d+)$/i)
    if (!m) continue
    const n = Number(m[1])
    if (Number.isFinite(n)) maxN = Math.max(maxN, n)
  }
  return `world${Math.max(1, maxN + 1)}`
}

const uniqueSlotId = (desired) => {
  const base = normalizeSlot(desired)
  const existing = new Set(listKnownSlots())
  if (!existing.has(base)) return base
  const suffix = Date.now().toString(36)
  return normalizeSlot(`${base}_${suffix}`)
}

const migrateLegacySaveIfNeeded = () => {
  // Migrate the old single-save keys into World 1.
  const legacyState = localStorage.getItem(GAME_STATE_KEY)
  const legacyEdits = localStorage.getItem(VoxelWorld.legacyStorageKey())

  const targetState = stateKeyForSlot('world1')
  const targetEdits = editsKeyForSlot('world1')

  const hasLegacy = !!legacyState || !!legacyEdits
  const already = !!localStorage.getItem(targetState) || !!localStorage.getItem(targetEdits)
  if (!hasLegacy || already) return

  try {
    if (legacyState) localStorage.setItem(targetState, legacyState)
    if (legacyEdits) localStorage.setItem(targetEdits, legacyEdits)
    localStorage.removeItem(GAME_STATE_KEY)
    localStorage.removeItem(VoxelWorld.legacyStorageKey())
  } catch {
    // ignore
  }
}

let authToken = (storageGetPreferSession(AUTH_TOKEN_KEY) ?? '').trim()
let authUsername = (storageGetPreferSession(AUTH_USERNAME_KEY) ?? '').trim()
let playerName = (storageGetPreferSession(PLAYER_NAME_KEY) ?? '').trim()
let authBusy = false
let authMsg = ''
let authMsgIsError = false
const cleanPlayerName = (raw) => {
  const str = String(raw ?? '').trim()
  // Match server sanitization: no spaces, only a-zA-Z0-9_- , max 32 chars.
  return str.replace(/\s+/g, '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
}

const getPlayerDisplayName = () => {
  const a = cleanPlayerName(authUsername)
  if (a) return a
  const p = cleanPlayerName(playerName)
  if (p) return p
  return 'player'
}

const setPlayerNameStored = (rawName) => {
  const cleaned = cleanPlayerName(rawName)
  playerName = cleaned
  storageSetPreferLocal(PLAYER_NAME_KEY, cleaned)
  try {
    updateMenuProfilePanel()
  } catch {
    // ignore
  }

  return cleaned
}

const ensurePlayerDisplayName = () => {
  // No browser prompt. If needed, the name is captured via the chat box.
  return getPlayerDisplayName()
}

const setAuthStored = ({ token, username }) => {
  authToken = String(token ?? '').trim()
  authUsername = String(username ?? '').trim()

  const tokenStore = storageSetPreferLocal(AUTH_TOKEN_KEY, authToken)
  const userStore = storageSetPreferLocal(AUTH_USERNAME_KEY, authUsername)

  if (tokenStore === 'session' || userStore === 'session') {
    authMsg = 'Browser storage is full. Login is saved for this session only.'
    authMsgIsError = false
  }

  try {
    updateMenuProfilePanel()
  } catch {
    // ignore
  }
}

const clearAuthStored = () => {
  setAuthStored({ token: '', username: '' })
}

const showAuth = () => authEl.classList.remove('hidden')
const hideAuth = () => authEl.classList.add('hidden')

const toggleAuth = () => {
  renderAuthPanel()
  if (authEl.classList.contains('hidden')) showAuth()
  else hideAuth()
}

const parseHexColor = (s, fallback) => {
  const str = String(s ?? '').trim().replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(str)) return fallback
  return Number.parseInt(str, 16)
}

const colorToInputValue = (hex) => {
  const n = Number(hex)
  if (!Number.isFinite(n)) return '#000000'
  return `#${(n >>> 0).toString(16).padStart(6, '0').slice(-6)}`
}

const defaultAppearance = {
  shirt: 0x2f7ad8,
  pants: 0x2b3c9d,
  hair: 0x2b1b12,
  skin: 0xd9b38c,
}

let appearance = (() => {
  const raw = localStorage.getItem(APPEARANCE_KEY)
  if (!raw) return { ...defaultAppearance }
  try {
    const a = JSON.parse(raw)
    return {
      shirt: Number.isFinite(Number(a?.shirt)) ? Number(a.shirt) : defaultAppearance.shirt,
      pants: Number.isFinite(Number(a?.pants)) ? Number(a.pants) : defaultAppearance.pants,
      hair: Number.isFinite(Number(a?.hair)) ? Number(a.hair) : defaultAppearance.hair,
      skin: Number.isFinite(Number(a?.skin)) ? Number(a.skin) : defaultAppearance.skin,
    }
  } catch {
    return { ...defaultAppearance }
  }
})()

const saveAppearance = () => {
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(appearance))
  } catch {
    // ignore
  }
}

const applyAppearanceToPlayer = () => {
  const mats = playerVisual?.userData?.mats
  if (!mats) return
  if (mats.shirt?.color) mats.shirt.color.setHex(appearance.shirt)
  if (mats.pants?.color) mats.pants.color.setHex(appearance.pants)
  if (mats.hair?.color) mats.hair.color.setHex(appearance.hair)
  if (mats.skin?.color) mats.skin.color.setHex(appearance.skin)
}

if (eatBtn) {
  eatBtn.addEventListener('click', (e) => {
    e.preventDefault()
    tryEatApple()
  })
}

let gameRunning = false

let playerDead = false

let lastDeathInfo = null

const deathFx = []
const deathGibs = []
let bloodTex = null

const getBloodTexture = () => {
  if (bloodTex) return bloodTex
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const ctx = c.getContext('2d')
  ctx.clearRect(0, 0, c.width, c.height)

  // Irregular splat: layered circles + slight blur.
  ctx.fillStyle = 'rgba(160, 0, 0, 0.95)'
  for (let i = 0; i < 18; i++) {
    const r = 10 + Math.random() * 22
    const x = 64 + (Math.random() - 0.5) * 36
    const y = 64 + (Math.random() - 0.5) * 36
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'source-in'
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  ctx.globalCompositeOperation = 'source-over'

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  bloodTex = tex
  return tex
}

const clearDeathFx = () => {
  for (const fx of deathFx) {
    try {
      scene.remove(fx.mesh)
      fx.mesh.geometry?.dispose?.()
      // material/texture reused
    } catch {
      // ignore
    }
  }
  deathFx.length = 0
}

const clearDeathGibs = () => {
  for (const g of deathGibs) {
    try {
      scene.remove(g.mesh)
      g.mesh.geometry?.dispose?.()
      g.mesh.material?.dispose?.()
    } catch {
      // ignore
    }
  }
  deathGibs.length = 0
}

const spawnDeathGibs = () => {
  clearDeathGibs()

  const mats = playerVisual?.userData?.mats
  const skin = mats?.skin?.clone?.() ?? new THREE.MeshStandardMaterial({ color: 0x9b6b4a, roughness: 0.9, metalness: 0 })
  const hair = mats?.hair?.clone?.() ?? new THREE.MeshStandardMaterial({ color: 0x2b1b12, roughness: 0.95, metalness: 0 })
  const shirt = mats?.shirt?.clone?.() ?? new THREE.MeshStandardMaterial({ color: 0x2f7ad8, roughness: 0.92, metalness: 0 })
  const pants = mats?.pants?.clone?.() ?? new THREE.MeshStandardMaterial({ color: 0x2b3c9d, roughness: 0.92, metalness: 0 })
  const shoes = mats?.shoes?.clone?.() ?? new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.98, metalness: 0 })

  const parts = [
    { size: [0.42, 0.42, 0.42], mat: skin, off: [0, 1.45, 0] }, // head
    { size: [0.44, 0.2, 0.44], mat: hair, off: [0, 1.60, 0] }, // hair cap
    { size: [0.45, 0.55, 0.22], mat: shirt, off: [0, 1.07, 0] }, // body
    { size: [0.18, 0.52, 0.18], mat: shirt, off: [-0.36, 1.07, 0] }, // left arm
    { size: [0.18, 0.52, 0.18], mat: shirt, off: [0.36, 1.07, 0] }, // right arm
    { size: [0.18, 0.55, 0.18], mat: pants, off: [-0.14, 0.52, 0] }, // left leg
    { size: [0.18, 0.55, 0.18], mat: pants, off: [0.14, 0.52, 0] }, // right leg
    { size: [0.19, 0.11, 0.19], mat: shoes, off: [-0.14, 0.20, 0] }, // left shoe
    { size: [0.19, 0.11, 0.19], mat: shoes, off: [0.14, 0.20, 0] }, // right shoe
  ]

  const baseX = playerPos.x
  const baseY = playerPos.y
  const baseZ = playerPos.z

  for (const p of parts) {
    const geo = new THREE.BoxGeometry(p.size[0], p.size[1], p.size[2])
    const mat = p.mat?.clone?.() ?? new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 })
    mat.transparent = true
    mat.opacity = 1
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(baseX + p.off[0], baseY + p.off[1], baseZ + p.off[2])
    scene.add(mesh)

    // Burst outward + upward.
    const ax = (Math.random() - 0.5)
    const az = (Math.random() - 0.5)
    const len = Math.max(0.001, Math.hypot(ax, az))
    const nx = ax / len
    const nz = az / len
    const speed = 4.5 + Math.random() * 5.0
    const vel = new THREE.Vector3(nx * speed, 6.0 + Math.random() * 5.0, nz * speed)

    const angVel = new THREE.Vector3(
      (Math.random() - 0.5) * 10,
      (Math.random() - 0.5) * 10,
      (Math.random() - 0.5) * 10
    )

    deathGibs.push({ mesh, vel, angVel, age: 0, ttl: 3.25 + Math.random() * 0.6 })
  }
}

const updateDeathGibs = (dt) => {
  if (deathGibs.length === 0) return

  const gravity = 22.0
  for (let i = deathGibs.length - 1; i >= 0; i--) {
    const g = deathGibs[i]
    g.age += dt

    g.vel.y -= gravity * dt
    g.mesh.position.x += g.vel.x * dt
    g.mesh.position.y += g.vel.y * dt
    g.mesh.position.z += g.vel.z * dt

    g.mesh.rotation.x += g.angVel.x * dt
    g.mesh.rotation.y += g.angVel.y * dt
    g.mesh.rotation.z += g.angVel.z * dt

    const fade = Math.min(1, Math.max(0, (g.ttl - g.age) / 0.55))
    if (g.mesh.material && 'opacity' in g.mesh.material) {
      g.mesh.material.opacity = fade
    }

    if (g.age >= g.ttl || fade <= 0.01) {
      try {
        scene.remove(g.mesh)
        g.mesh.geometry?.dispose?.()
        g.mesh.material?.dispose?.()
      } catch {
        // ignore
      }
      deathGibs.splice(i, 1)
    }
  }
}

const spawnBloodLeakFx = () => {
  // A small puddle that grows for a moment.
  const baseY = playerPos.y + 0.03
  const tex = getBloodTexture()
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  const geo = new THREE.PlaneGeometry(1, 1)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(playerPos.x, baseY, playerPos.z)
  mesh.renderOrder = 50
  mesh.scale.setScalar(0.15)
  scene.add(mesh)
  deathFx.push({ mesh, age: 0, grow: 0.9, maxScale: 1.4, maxOpacity: 0.82 })

  // A few small satellite drops.
  const drops = 5 + Math.floor(Math.random() * 3)
  for (let i = 0; i < drops; i++) {
    const m2 = new THREE.Mesh(geo.clone(), mat.clone())
    m2.rotation.x = -Math.PI / 2
    m2.position.set(
      playerPos.x + (Math.random() - 0.5) * 1.1,
      baseY + 0.01,
      playerPos.z + (Math.random() - 0.5) * 1.1
    )
    m2.renderOrder = 50
    m2.scale.setScalar(0.06 + Math.random() * 0.11)
    scene.add(m2)
    deathFx.push({ mesh: m2, age: 0, grow: 0.55 + Math.random() * 0.35, maxScale: 0.45, maxOpacity: 0.65 })
  }
}

const updateDeathFx = (dt) => {
  for (const fx of deathFx) {
    fx.age += dt
    const t = Math.min(1, fx.age / fx.grow)
    const ease = 1 - Math.pow(1 - t, 3)
    const s = (fx.maxScale ?? 1) * (0.25 + 0.75 * ease)
    fx.mesh.scale.setScalar(s)
    const mat = fx.mesh.material
    if (mat && 'opacity' in mat) {
      mat.opacity = (fx.maxOpacity ?? 0.8) * ease
    }
  }
}

const showDeathScreen = () => {
  if (playerDead) return
  playerDead = true

  try {
    updateDeathUiForMode()
  } catch {
    // ignore
  }

  try {
    hideAuth()
  } catch {
    // ignore
  }

  try {
    deathEl?.classList.add('visible')
  } catch {
    // ignore
  }

  // Unlock so the user can click the respawn button.
  try {
    controls.unlock()
  } catch {
    // ignore
  }
}

const hideDeathScreen = () => {
  playerDead = false
  try {
    deathEl?.classList.remove('visible')
  } catch {
    // ignore
  }

  try {
    deathHistoryEl?.classList.add('hidden')
    if (deathHistoryVideoEl) {
      deathHistoryVideoEl.pause?.()
      deathHistoryVideoEl.removeAttribute('src')
      deathHistoryVideoEl.load?.()
    }
  } catch {
    // ignore
  }
}

const setMenuPage = (page) => {
  if (!menuEl) return
  menuRootEl?.classList.toggle('hidden', page !== 'root')
  menuPlayEl?.classList.toggle('hidden', page !== 'play')
  menuCreateWorldEl?.classList.toggle('hidden', page !== 'createWorld')
  menuSavesEl?.classList.toggle('hidden', page !== 'saves')
  menuSettingsEl?.classList.toggle('hidden', page !== 'settings')
  menuCostumeEl?.classList.toggle('hidden', page !== 'costume')
  menuModsEl?.classList.toggle('hidden', page !== 'mods')
}

const openCreateWorldPage = () => {
  // Prefill from the simple toggles if present.
  try {
    if (createWorldNameEl) createWorldNameEl.value = ''
    if (createWorldModeEl) createWorldModeEl.value = menuCreativeToggle?.checked ? 'creative' : 'survival'
    if (createWorldDifficultyEl) createWorldDifficultyEl.value = menuPeacefulToggle?.checked ? 'peaceful' : 'normal'
  } catch {
    // ignore
  }
  setMenuPage('createWorld')
}

const showMenu = () => {
  if (!menuEl) return
  hideDeathScreen()
  try {
    hideAuth()
  } catch {
    // ignore
  }
  menuEl.classList.add('visible')
  setMenuPage('root')
  gameRunning = false
  try {
    controls.unlock()
  } catch {
    // ignore
  }
}

const hideMenu = () => {
  if (!menuEl) return
  menuEl.classList.remove('visible')
}

const enterWorld = () => {
  if (WORLD_MODS.hardcoreMode && WORLD_MODS.hardcoreDead) {
    showMenu()
    try {
      showStatusToast('Hardcore: you died. This world is locked.', 2600)
    } catch {
      // ignore
    }
    return
  }

  gameRunning = true
  hideMenu()
  applyAppearanceToPlayer()
  if (playerDead || playerStats.hp <= 0) spawn()

  try {
    hardcoreStartRecording()
  } catch {
    // ignore
  }

  // If name missing, ask via the chat box (no popup).
  try {
    if (!hasPlayerName()) openChat()
  } catch {
    // ignore
  }
}

const setActiveSlot = (slot) => {
  currentSlot = normalizeSlot(slot)
  world.setStorageKey(editsKeyForSlotRegion(currentSlot, WORLD_REGION.x, WORLD_REGION.z))
}

const refreshSavedWorldAvailability = () => {
  if (!menuSavedWorldBtn) return
  // Always allow opening the list (it also lets you create new worlds).
  menuSavedWorldBtn.disabled = false
}

let difficulty = 'normal' // 'normal' | 'peaceful'

const setDifficulty = (d) => {
  const v = String(d ?? '').toLowerCase()
  difficulty = v === 'peaceful' ? 'peaceful' : 'normal'

  // Peaceful: instantly remove hostiles but keep animals/villagers.
  if (difficulty === 'peaceful' && typeof mobs?.despawnKinds === 'function') {
    mobs.despawnKinds(['zombie', 'skeleton', 'spider', 'creeper'])
  }
}

const resetToNewWorldInSlot = async (slot, { mode = 'survival', difficulty: diff = 'normal' } = {}) => {
  setActiveSlot(slot)
  setGameMode(mode)
  setDifficulty(diff)

  // Reset region state for a fresh world.
  WORLD_REGION = { x: 0, z: 0 }
  REGION_POS = {}
  setWorldGenOffset(0, 0)
  world.setStorageKey(editsKeyForSlotRegion(currentSlot, 0, 0))
  try {
    localStorage.removeItem(stateKeyForSlot(currentSlot))
    localStorage.removeItem(editsKeyForSlotRegion(currentSlot, 0, 0))
  } catch {
    // ignore
  }

  if (authToken) {
    try {
      await apiFetch(`/api/save?slot=${encodeURIComponent(currentSlot)}`, { method: 'DELETE' })
    } catch {
      // ignore
    }
  }

  edits = []
  world.generate()
  rebuildAllChunks()
  plants.scanWorld()
  mobs.clear()
  clearPlanes()
  clearTrains()
  clearVillageState()
  mobs.seed(playerPos, { animals: true, zombies: false })
  spawn()
  renderCollection()

  // Persist mode/difficulty immediately for brand-new worlds.
  saveGameState(true)
}

let serverSavesIndex = new Map()

const fetchServerSavesIndex = async () => {
  serverSavesIndex = new Map()
  if (!authToken) return serverSavesIndex
  try {
    const res = await apiFetch('/api/saves')
    if (!res.ok) return serverSavesIndex
    const data = await res.json()
    if (!data || typeof data !== 'object' || !Array.isArray(data.saves)) return serverSavesIndex
    for (const s of data.saves) {
      const slot = normalizeSlot(s?.slot)
      const savedAt = Number(s?.savedAt)
      if (slot && Number.isFinite(savedAt)) serverSavesIndex.set(slot, savedAt)
    }
  } catch {
    // ignore
  }
  return serverSavesIndex
}

const formatSavedAt = (ms) => {
  const t = Number(ms)
  if (!Number.isFinite(t) || t <= 0) return ''
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString()
}

const renderSavesList = async () => {
  if (!menuSavesList) return
  await fetchServerSavesIndex()
  menuSavesList.innerHTML = ''

  const slots = listKnownSlots()
  slots.sort((a, b) => {
    const aAt = serverSavesIndex.get(a) ?? -1
    const bAt = serverSavesIndex.get(b) ?? -1
    if (Number.isFinite(aAt) && Number.isFinite(bAt) && aAt !== bAt) return bAt - aAt
    // Prefer saved worlds before empty-ish
    const aLocal = slotHasLocalSave(a)
    const bLocal = slotHasLocalSave(b)
    if (aLocal !== bLocal) return aLocal ? -1 : 1
    return String(a).localeCompare(String(b))
  })

  if (slots.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'menuSaveEmpty'
    empty.textContent = 'No saved worlds yet. Create one above.'
    menuSavesList.appendChild(empty)
    return
  }

  for (const slotId of slots) {
    const label = friendlySlotLabel(slotId)
    const local = slotHasLocalSave(slotId)
    const serverAt = serverSavesIndex.get(slotId)
    const exists = local || Number.isFinite(serverAt)
    const savedAtText = Number.isFinite(serverAt) ? formatSavedAt(serverAt) : ''

    const row = document.createElement('div')
    row.className = 'menuSaveRow'

    const left = document.createElement('div')
    left.className = 'menuSaveLeft'
    left.innerHTML = `
      <div class="menuSaveName">${escapeHtml(label)}</div>
      <div class="menuSaveMeta">${exists ? (savedAtText ? `Last saved: ${escapeHtml(savedAtText)}` : local ? 'Saved locally' : 'Saved') : 'Empty'}</div>
    `.trim()

    const right = document.createElement('div')
    right.className = 'menuSaveActions'

    const loadBtn = document.createElement('button')
    loadBtn.className = 'menuBtnSmall'
    loadBtn.textContent = 'Load'
    loadBtn.disabled = !exists
    loadBtn.addEventListener('click', async () => {
      setActiveSlot(slotId)
      let ok = false
      if (authToken) ok = await loadServerSave(currentSlot)
      if (!ok) {
        loadLocalSlotWorld(currentSlot)
      }
      enterWorld()
      try {
        controls.lock()
      } catch {
        // ignore
      }
    })

    const newBtn = document.createElement('button')
    newBtn.className = 'menuBtnSmall'
    newBtn.textContent = 'New'
    newBtn.addEventListener('click', async () => {
      if (exists) {
        const ok = window.confirm(`Overwrite ${label}? This will delete the saved world.`)
        if (!ok) return
      }
      const mode = menuCreateCreativeToggle?.checked ? 'creative' : 'survival'
      const diff = menuCreatePeacefulToggle?.checked ? 'peaceful' : 'normal'
      await resetToNewWorldInSlot(slotId, { mode, difficulty: diff })
      enterWorld()
      try {
        controls.lock()
      } catch {
        // ignore
      }
    })

    const delBtn = document.createElement('button')
    delBtn.className = 'menuBtnSmall danger'
    delBtn.textContent = 'Delete'
    delBtn.disabled = !exists
    delBtn.addEventListener('click', async () => {
      const ok = window.confirm(`Delete ${label}?`)
      if (!ok) return
      setActiveSlot(slotId)
      try {
        localStorage.removeItem(stateKeyForSlot(currentSlot))
        localStorage.removeItem(editsKeyForSlot(currentSlot))
      } catch {
        // ignore
      }
      if (authToken) {
        try {
          await apiFetch(`/api/save?slot=${encodeURIComponent(currentSlot)}`, { method: 'DELETE' })
        } catch {
          // ignore
        }
      }
      await renderSavesList()
      refreshSavedWorldAvailability()
    })

    right.appendChild(loadBtn)
    right.appendChild(newBtn)
    right.appendChild(delBtn)

    row.appendChild(left)
    row.appendChild(right)
    menuSavesList.appendChild(row)
  }
}

const syncCostumeInputs = () => {
  if (costumeShirt) costumeShirt.value = colorToInputValue(appearance.shirt)
  if (costumePants) costumePants.value = colorToInputValue(appearance.pants)
  if (costumeHair) costumeHair.value = colorToInputValue(appearance.hair)
  if (costumeSkin) costumeSkin.value = colorToInputValue(appearance.skin)
}

const wireCostumeInput = (el, key) => {
  if (!el) return
  el.addEventListener('input', () => {
    appearance = { ...appearance, [key]: parseHexColor(el.value, appearance[key]) }
    saveAppearance()
    applyAppearanceToPlayer()
    saveGameState(true)
  })
}

wireCostumeInput(costumeShirt, 'shirt')
wireCostumeInput(costumePants, 'pants')
wireCostumeInput(costumeHair, 'hair')
wireCostumeInput(costumeSkin, 'skin')

menuPlayBtn?.addEventListener('click', () => {
  refreshSavedWorldAvailability()
  setMenuPage('play')
})
menuSettingsBtn?.addEventListener('click', () => {
  setMenuPage('settings')
})

menuRealmsBtn?.addEventListener('click', async () => {
  setMenuPage('saves')
  await renderSavesList()
  refreshSavedWorldAvailability()
})

menuMarketplaceBtn?.addEventListener('click', () => {
  syncCostumeInputs()
  setMenuPage('costume')
})

menuDressingRoomBtn?.addEventListener('click', () => {
  syncCostumeInputs()
  setMenuPage('costume')
})

menuBackFromPlayBtn?.addEventListener('click', () => setMenuPage('root'))
menuModsBtn?.addEventListener('click', () => setMenuPage('mods'))
menuBackFromModsBtn?.addEventListener('click', () => setMenuPage('play'))

menuEndlessNightBtn?.addEventListener('click', async () => {
  const slotId = 'endlessnight'
  const mode = menuCreativeToggle?.checked ? 'creative' : 'survival'
  const diff = menuPeacefulToggle?.checked ? 'peaceful' : 'normal'

  await resetToNewWorldInSlot(slotId, { mode, difficulty: diff })
  setEndlessNight(true)
  saveGameState(true)

  enterWorld()
  try {
    controls.lock()
  } catch {
    // ignore
  }
})

menuScariestWorldBtn?.addEventListener('click', async () => {
  const slotId = 'scariestworld'
  const mode = menuCreativeToggle?.checked ? 'creative' : 'survival'
  const diff = menuPeacefulToggle?.checked ? 'peaceful' : 'normal'

  await resetToNewWorldInSlot(slotId, { mode, difficulty: diff })
  setScariestWorld(true)
  saveGameState(true)

  enterWorld()
  try {
    controls.lock()
  } catch {
    // ignore
  }
})

const setupParkourCourseWorld = () => {
  // Void world: clear all blocks.
  try {
    world.blocks?.clear?.()
  } catch {
    // ignore
  }
  edits = []

  parkourResetRun(true)

  try {
    buildParkourCourseBase()
  } catch {
    // ignore
  }

  try {
    world.saveEdits(edits)
  } catch {
    // ignore
  }

  plants.scanWorld()
  rebuildAllChunks()
  mobs.clear()
  items.clear()
  clearCars()
  clearPlanes()
  clearRockets()
  clearTrains()
  clearVillageState()

  spawn()
  saveGameState(true)
}

menuParkourCourseBtn?.addEventListener('click', async () => {
  const slotId = 'parkourcourse'
  const mode = menuCreativeToggle?.checked ? 'creative' : 'survival'
  const diff = menuPeacefulToggle?.checked ? 'peaceful' : 'normal'

  await resetToNewWorldInSlot(slotId, { mode, difficulty: diff })
  setParkourCourseChallenge(true)
  setupParkourCourseWorld()

  enterWorld()
  try {
    controls.lock()
  } catch {
    // ignore
  }
})

const setupOneBlockChallengeWorld = () => {
  // Void world: clear all blocks.
  try {
    world.blocks?.clear?.()
  } catch {
    // ignore
  }
  edits = []

  // Place the single core block near the center.
  const sx = Math.floor(WORLD.sizeX * 0.5)
  const sz = Math.floor(WORLD.sizeZ * 0.5)
  const baseY = 10

  const pool = [BLOCK.Grass, BLOCK.Dirt, BLOCK.Stone, BLOCK.Wood, BLOCK.Sand, BLOCK.Brick, BLOCK.White, BLOCK.Leaves]
  const t = pool[Math.floor(Math.random() * pool.length)]
  WORLD_MODS.oneBlockCore = { x: sx, y: baseY, z: sz }

  world.set(sx, baseY, sz, t)
  world.applyEdit(edits, sx, baseY, sz, t)
  try {
    world.saveEdits(edits)
  } catch {
    // ignore
  }

  plants.scanWorld()
  rebuildAllChunks()
  mobs.clear()
  items.clear()
  clearCars()
  clearPlanes()
  clearRockets()
  clearTrains()

  spawn()
  saveGameState(true)
}

const setupSpaceWorld = () => {
  // Void world: clear all blocks.
  try {
    world.blocks?.clear?.()
  } catch {
    // ignore
  }
  edits = []

  try {
    buildSpaceBase()
  } catch {
    // ignore
  }

  try {
    world.saveEdits(edits)
  } catch {
    // ignore
  }

  plants.scanWorld()
  rebuildAllChunks()
  mobs.clear()
  items.clear()
  clearCars()
  clearPlanes()
  clearRockets()
  clearTrains()
  clearVillageState()

  spawn()
  saveGameState(true)
  showStatusToast('Space world ready (press R for rocket)', 2400)
}

menuOneBlockBtn?.addEventListener('click', async () => {
  const slotId = 'oneblock'
  const mode = menuCreativeToggle?.checked ? 'creative' : 'survival'
  const diff = menuPeacefulToggle?.checked ? 'peaceful' : 'normal'

  await resetToNewWorldInSlot(slotId, { mode, difficulty: diff })
  setOneBlockChallenge(true)
  // Start with empty inventory; blocks are earned by breaking.
  WORLD_MODS.oneBlockInv = {}
  setupOneBlockChallengeWorld()

  enterWorld()
  try {
    controls.lock()
  } catch {
    // ignore
  }
})

menuSpaceBtn?.addEventListener('click', async () => {
  const slotId = 'space'
  const mode = menuCreativeToggle?.checked ? 'creative' : 'survival'
  const diff = menuPeacefulToggle?.checked ? 'peaceful' : 'normal'

  await resetToNewWorldInSlot(slotId, { mode, difficulty: diff })
  setWantToGoToSpace(true)
  setupSpaceWorld()

  enterWorld()
  try {
    controls.lock()
  } catch {
    // ignore
  }
})

menuHardcoreBtn?.addEventListener('click', async () => {
  const slotId = 'hardcore'
  const diff = menuPeacefulToggle?.checked ? 'peaceful' : 'normal'

  // Hardcore implies survival (death matters).
  await resetToNewWorldInSlot(slotId, { mode: 'survival', difficulty: diff })

  // Keep it simple: Hardcore Mode runs by itself.
  setEndlessNight(false)
  setScariestWorld(false)
  setParkourCourseChallenge(false)
  setOneBlockChallenge(false)
  setWantToGoToSpace(false)

  setHardcoreMode(true)
  WORLD_MODS.hardcoreDead = false
  try {
    hardcoreStopRecording()
    hardcoreClearRecording()
  } catch {
    // ignore
  }
  saveGameState(true)

  enterWorld()
  try {
    controls.lock()
  } catch {
    // ignore
  }
})
menuBackFromSavesBtn?.addEventListener('click', () => setMenuPage('root'))
menuBackFromSettingsBtn?.addEventListener('click', () => setMenuPage('root'))
menuCostumeBtn?.addEventListener('click', () => {
  syncCostumeInputs()
  setMenuPage('costume')
})
menuBackFromCostumeBtn?.addEventListener('click', () => setMenuPage('settings'))

menuNewWorldBtn?.addEventListener('click', async () => {
  openCreateWorldPage()
})

menuBackFromCreateWorldBtn?.addEventListener('click', () => setMenuPage('play'))

menuCreateWorldConfirmBtn?.addEventListener('click', async () => {
  await fetchServerSavesIndex()
  const rawName = String(createWorldNameEl?.value ?? '').trim()
  const base = rawName ? normalizeSlot(rawName) : nextDefaultWorldId()
  const chosen = uniqueSlotId(base)
  const mode = String(createWorldModeEl?.value ?? '').toLowerCase() === 'creative' ? 'creative' : 'survival'
  const diff = String(createWorldDifficultyEl?.value ?? '').toLowerCase() === 'peaceful' ? 'peaceful' : 'normal'
  await resetToNewWorldInSlot(chosen, { mode, difficulty: diff })
  enterWorld()
  try {
    controls.lock()
  } catch {
    // ignore
  }
})

menuCreateWorldBtn?.addEventListener('click', async () => {
  await fetchServerSavesIndex()
  const rawName = String(menuNewWorldName?.value ?? '').trim()
  const base = rawName ? normalizeSlot(rawName) : nextDefaultWorldId()
  const slotId = uniqueSlotId(base)
  if (menuNewWorldName) menuNewWorldName.value = ''
  const mode = menuCreateCreativeToggle?.checked ? 'creative' : 'survival'
  const diff = menuCreatePeacefulToggle?.checked ? 'peaceful' : 'normal'
  await resetToNewWorldInSlot(slotId, { mode, difficulty: diff })
  enterWorld()
  try {
    controls.lock()
  } catch {
    // ignore
  }
})

menuSavedWorldBtn?.addEventListener('click', async () => {
  setMenuPage('saves')
  await renderSavesList()
  refreshSavedWorldAvailability()
})

// Initialize profile text on load
updateMenuProfilePanel()

// Allow reopening the auth panel (Register/Login) after playing offline.
accountBtn?.addEventListener('pointerdown', (e) => e.stopPropagation())
accountBtn?.addEventListener('click', (e) => {
  e.stopPropagation()
  toggleAuth()
})

window.addEventListener('keydown', (e) => {
  if (e.key === 'u' || e.key === 'U') {
    toggleAuth()
  }
})

const setAuthMessage = (msg, { error = false } = {}) => {
  authMsg = String(msg ?? '')
  authMsgIsError = !!error
  renderAuthPanel()
}

// ---- Multiplayer (WebSocket) ----
const MP = {
  ws: null,
  connected: false,
  yourId: null,
  room: getMultiplayerRoom(),
  peers: new Map(), // id -> { mesh, username }
  editQueue: [],
  editFlushTimer: null,
  lastPosSentAt: 0,
  lastShiftReqAt: 0,
  retryMs: 1200,
  lastRetryToastAt: 0,
}

const setMultiplayerRoom = (rawRoom, { updateUrl = true } = {}) => {
  const r = normalizeRoom(rawRoom)
  if (!r) return false
  MP.room = r
  try {
    localStorage.setItem(MP_ROOM_KEY, r)
  } catch {
    // ignore
  }

  if (updateUrl) {
    try {
      const u = new URL(location.href)
      u.searchParams.set('room', r)
      history.replaceState(null, '', u.toString())
    } catch {
      // ignore
    }
  }

  // Reconnect to join the new room.
  try {
    if (MP.ws && (MP.ws.readyState === WebSocket.OPEN || MP.ws.readyState === WebSocket.CONNECTING)) {
      MP.ws.close()
    }
  } catch {
    // ignore
  }
  // connectMultiplayer() retries if the server isn't running.
  connectMultiplayer()
  return true
}

const wsUrl = () => {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  // In dev, the API/save server is usually on 8787 while Vite is 5173/5174.
  const devPorts = new Set(['5173', '5174', '5175'])
  const port = !location.port || devPorts.has(location.port) ? '8787' : location.port

  const params = new URLSearchParams()
  if (MP.room) params.set('room', MP.room)
  if (authToken) params.set('token', authToken)
  const qs = params.toString()
  return `${proto}://${location.hostname}:${port}/ws${qs ? `?${qs}` : ''}`
}

const makeRemotePlayerMesh = (seed = 0) => {
  const group = new THREE.Group()
  const hue = (seed * 0.17) % 1
  const bodyMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(hue, 0.45, 0.55), roughness: 0.9 })
  const headMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL((hue + 0.04) % 1, 0.35, 0.72), roughness: 0.9 })

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.35), bodyMat)
  body.position.set(0, 1.0, 0)
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), headMat)
  head.position.set(0, 1.55, 0)
  group.add(body)
  group.add(head)

  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = false
    }
  })
  return group
}

// ---- AI buddy (local NPC) ----
const AI_BUDDY = {
  active: false,
  username: 'AI Player',
  mesh: null,
  mode: 'follow', // 'follow' | 'stay'
  anchor: new THREE.Vector3(),
}

const spawnAiBuddy = () => {
  if (AI_BUDDY.active) {
    addChatMessage('system', 'AI player is already spawned.', { system: true })
    return true
  }

  const mesh = makeRemotePlayerMesh(1337)
  mesh.userData.aiBuddy = true
  scene.add(mesh)

  const yaw = Number(camera?.rotation?.y ?? 0)
  const back = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw))
  const spawnPos = new THREE.Vector3(
    wrapFloat(playerPos.x + back.x * 1.6, WORLD.sizeX),
    playerPos.y,
    wrapFloat(playerPos.z + back.z * 1.6, WORLD.sizeZ)
  )
  mesh.position.copy(spawnPos)
  mesh.rotation.y = yaw + Math.PI

  AI_BUDDY.active = true
  AI_BUDDY.mesh = mesh
  AI_BUDDY.mode = 'follow'
  AI_BUDDY.anchor.copy(spawnPos)
  addChatMessage('system', 'AI player spawned. Press Shift+A to talk (when no plane is nearby).', { system: true })
  return true
}

const aiBuddyReply = (rawText) => {
  const text = String(rawText ?? '').replace(/\s+/g, ' ').trim()
  if (!AI_BUDDY.active) return null

  if (/\b(follow|come with|come with me|walk with|go with)\b/i.test(text)) {
    AI_BUDDY.mode = 'follow'
    return 'Okay. I will follow you.'
  }

  if (/\b(stay|wait|stop)\b/i.test(text)) {
    AI_BUDDY.mode = 'stay'
    try { AI_BUDDY.anchor.copy(AI_BUDDY.mesh?.position ?? playerPos) } catch {}
    return 'Okay. I will stay here.'
  }

  if (/\b(hello|hi|hey)\b/i.test(text)) {
    return 'Hi! Tell me what to do: “follow me” or “stay”.'
  }

  if (/\b(what can you do|help|commands)\b/i.test(text)) {
    return 'I can: follow you, or stay. Say: “follow me” or “stay”.'
  }

  const s = text.toLowerCase()
  if (s.includes('?')) return "I'm here with you. Tell me: follow me / stay."
  return 'Okay.'
}

const updateAiBuddy = (dt) => {
  if (!AI_BUDDY.active || !AI_BUDDY.mesh) return
  const m = AI_BUDDY.mesh

  // Teleport back if it gets too far (world shift / region change).
  const dx0 = m.position.x - playerPos.x
  const dz0 = m.position.z - playerPos.z
  if ((dx0 * dx0 + dz0 * dz0) > (60 * 60)) {
    m.position.set(playerPos.x, playerPos.y, playerPos.z)
  }

  let target
  if (AI_BUDDY.mode === 'stay') {
    target = AI_BUDDY.anchor
  } else {
    const yaw = Number(camera?.rotation?.y ?? 0)
    const back = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw))
    target = new THREE.Vector3(
      wrapFloat(playerPos.x + back.x * 2.0, WORLD.sizeX),
      playerPos.y,
      wrapFloat(playerPos.z + back.z * 2.0, WORLD.sizeZ)
    )
  }

  const k = 1 - Math.exp(-dt * 6.0)
  m.position.x = wrapFloat(m.position.x + (target.x - m.position.x) * k, WORLD.sizeX)
  m.position.y = m.position.y + (target.y - m.position.y) * k
  m.position.z = wrapFloat(m.position.z + (target.z - m.position.z) * k, WORLD.sizeZ)

  // Face the player.
  const fx = playerPos.x - m.position.x
  const fz = playerPos.z - m.position.z
  if (Number.isFinite(fx) && Number.isFinite(fz) && (fx * fx + fz * fz) > 0.0001) {
    m.rotation.y = Math.atan2(-fx, -fz)
  }
}

const mpSend = (msg) => {
  try {
    if (!MP.ws || MP.ws.readyState !== WebSocket.OPEN) return
    MP.ws.send(JSON.stringify(msg))
  } catch {
    // ignore
  }
}


const sendChat = (text) => {
  const cleaned = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 200)
  if (!cleaned) return false

  // Require a player name before chatting (if not logged in).
  if (!hasPlayerName()) {
    addChatMessage('system', 'Set your player name first (open chat and type it).', { system: true })
    return false
  }

  // Slash-commands: run locally instead of sending as chat.
  if (cleaned.startsWith('/')) {
    const ok = runCommand(cleaned, { fromChat: true })
    return ok
  }

  addChatMessage(getPlayerDisplayName(), cleaned)
  if (MP.connected) mpSend({ type: "chat", text: cleaned })
  return true
}
const mpQueueEdits = (editsToSend) => {
  if (!MP.connected) return
  if (!Array.isArray(editsToSend) || editsToSend.length === 0) return
  MP.editQueue.push(...editsToSend)

  if (MP.editFlushTimer) return
  MP.editFlushTimer = window.setTimeout(() => {
    MP.editFlushTimer = null
    if (!MP.connected || MP.editQueue.length === 0) return
    const batch = MP.editQueue.splice(0, MP.editQueue.length)
    mpSend({ type: 'edits', edits: batch })
  }, 60)
}

const applyEdits = (incomingEdits, { fromNetwork = false, rebuild = true } = {}) => {
  if (!Array.isArray(incomingEdits) || incomingEdits.length === 0) return

  /** @type {Set<string>} */
  const touched = new Set()
  /** @type {{x:number,y:number,z:number,t:number}[]} */
  const mpBulk = []

  for (const e of incomingEdits) {
    if (!e || typeof e !== 'object') continue
    const x = e.x
    const y = e.y
    const z = e.z
    const t = e.t
    if (![x, y, z, t].every((n) => Number.isInteger(n))) continue
    if (!inBounds(x, y, z)) continue

    world.set(x, y, z, t)
    world.applyEdit(edits, x, y, z, t)
    plants.onBlockSet(x, y, z, t)
    for (const ck of touchedChunksForBlock(x, y, z)) touched.add(ck)
  }

  if (rebuild) {
    for (const ck of touched) {
      const [cx, cy, cz] = ck.split(',').map((n) => Number(n))
      rebuildChunk(cx, cy, cz)
    }
  }

  if (!fromNetwork) {
    scheduleSave()
    mpQueueEdits(incomingEdits)
  }
}

const applyWorldShift = (dx, dz) => {
  if (!Number.isInteger(dx) || !Number.isInteger(dz)) return false
  if (dx === 0 && dz === 0) return true

  playerPos.x = wrapFloat(playerPos.x + dx, WORLD.sizeX)
  playerPos.z = wrapFloat(playerPos.z + dz, WORLD.sizeZ)

  world.shiftWrap(dx, dz)
  shiftEditsWrap(dx, dz)

  mobs.shiftWrap(dx, dz)
  items.shiftWrap(dx, dz)
  chess.shiftWrap(dx, dz)
  shiftCarsWrap(dx, dz)
  shiftPlanesWrap(dx, dz)
  shiftRocketsWrap(dx, dz)
  shiftTrainsWrap(dx, dz)

  // Remote players
  for (const p of MP.peers.values()) {
    const m = p.mesh
    m.position.x = wrapFloat(m.position.x + dx, WORLD.sizeX)
    m.position.z = wrapFloat(m.position.z + dz, WORLD.sizeZ)
  }

  // AI buddy
  try {
    if (AI_BUDDY.active && AI_BUDDY.mesh) {
      AI_BUDDY.mesh.position.x = wrapFloat(AI_BUDDY.mesh.position.x + dx, WORLD.sizeX)
      AI_BUDDY.mesh.position.z = wrapFloat(AI_BUDDY.mesh.position.z + dz, WORLD.sizeZ)
      AI_BUDDY.anchor.x = wrapFloat(AI_BUDDY.anchor.x + dx, WORLD.sizeX)
      AI_BUDDY.anchor.z = wrapFloat(AI_BUDDY.anchor.z + dz, WORLD.sizeZ)
    }
  } catch {
    // ignore
  }

  plants.scanWorld()
  rebuildAllChunks()

  hovered = null
  selection.visible = false
  return true
}

const maybeRequestWorldShift = () => {
  const margin = 10
  const step = CHUNK.size
  let dx = 0
  let dz = 0

  if (playerPos.x < margin) dx = step
  else if (playerPos.x > WORLD.sizeX - margin) dx = -step

  if (playerPos.z < margin) dz = step
  else if (playerPos.z > WORLD.sizeZ - margin) dz = -step

  if (dx === 0 && dz === 0) return false
  if (!MP.connected) return false

  const now = performance.now()
  if (now - MP.lastShiftReqAt < 180) return true
  MP.lastShiftReqAt = now
  mpSend({ type: 'shiftRequest', dx, dz })
  return true
}

const setPeer = (id, { username, pos }) => {
  if (id === MP.yourId) return
  const existing = MP.peers.get(id)
  if (!existing) {
    const mesh = makeRemotePlayerMesh(id)
    mesh.position.set(pos?.x ?? 0, pos?.y ?? 0, pos?.z ?? 0)
    scene.add(mesh)
    MP.peers.set(id, { mesh, username: username || 'player' })
  } else {
    if (username) existing.username = username
  }
}

const removePeer = (id) => {
  const p = MP.peers.get(id)
  if (!p) return
  scene.remove(p.mesh)
  MP.peers.delete(id)
}

const connectMultiplayer = () => {
  if (!MP.room) return
  if (MP.ws && (MP.ws.readyState === WebSocket.OPEN || MP.ws.readyState === WebSocket.CONNECTING)) return

  try {
    MP.ws = new WebSocket(wsUrl())
  } catch {
    MP.ws = null
    MP.connected = false
    return
  }

  MP.ws.addEventListener('open', () => {
    MP.connected = true
    MP.retryMs = 1200
    mpSend({ type: 'hello', username: getPlayerDisplayName(), room: MP.room })
  })

  MP.ws.addEventListener('close', () => {
    MP.connected = false
    MP.yourId = null
    for (const id of MP.peers.keys()) removePeer(id)
    // retry with backoff (server might not be running)
    const now = performance.now()
    if (now - MP.lastRetryToastAt > 12_000) {
      MP.lastRetryToastAt = now
      try { showStatusToast('Multiplayer server offline (retrying)...', 2000) } catch {}
    }
    MP.retryMs = Math.min(20_000, Math.floor(MP.retryMs * 1.6))
    window.setTimeout(() => connectMultiplayer(), MP.retryMs)
  })

  MP.ws.addEventListener('message', (ev) => {
    let msg
    try {
      msg = JSON.parse(ev.data)
    } catch {
      return
    }
    if (!msg || typeof msg !== 'object') return

    if (msg.type === 'init') {
      MP.yourId = msg.you?.id ?? null
      if (msg.room) MP.room = normalizeRoom(msg.room) || MP.room
      if (Array.isArray(msg.players)) {
        for (const pl of msg.players) {
          if (!pl || typeof pl !== 'object') continue
          setPeer(pl.id, { username: pl.username, pos: pl.pos })
        }
      }
      if (Array.isArray(msg.edits)) {
        // Multiplayer uses a shared in-memory world on the server.
        // Reset local world to the deterministic base before applying shared edits.
        edits = []
        world.generate()
        plants.scanWorld()
        rebuildAllChunks()

        if (msg.edits.length) applyEdits(msg.edits, { fromNetwork: true, rebuild: true })
      }
      return
    }

    if (msg.type === 'playerJoin') {
      const pl = msg.player
      if (pl && typeof pl === 'object') setPeer(pl.id, { username: pl.username, pos: pl.pos })
      return
    }

    if (msg.type === 'playerLeave') {
      removePeer(msg.id)
      return
    }

    if (msg.type === 'playerMeta') {
      const p = MP.peers.get(msg.id)
      if (p && msg.username) p.username = msg.username
      return
    }

    if (msg.type === 'pos') {
      const id = msg.id
      if (id === MP.yourId) return
      const p = MP.peers.get(id)
      const pos = msg.pos
      if (!p || !pos) return
      if (![pos.x, pos.y, pos.z].every((n) => Number.isFinite(Number(n)))) return
      p.mesh.position.set(Number(pos.x), Number(pos.y), Number(pos.z))
      if (Number.isFinite(Number(pos.yaw))) p.mesh.rotation.y = Number(pos.yaw)
      return
    }

    if (msg.type === 'shift') {
      const dx = Number(msg.dx)
      const dz = Number(msg.dz)
      if (![dx, dz].every((n) => Number.isInteger(n))) return
      applyWorldShift(dx, dz)
      return
    }

    if (msg.type === 'edits') {
      if (Array.isArray(msg.edits)) applyEdits(msg.edits, { fromNetwork: true, rebuild: true })
      return
    }

    if (msg.type === 'chat') {
      const text = String(msg.text ?? "").trim()
      if (!text) return
      const username = String(msg.username ?? "player")
      addChatMessage(username, text)
      return
    }
  })
}

const apiFetch = async (url, options = {}) => {
  const headers = new Headers(options.headers ?? {})
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`)
  return fetch(url, { ...options, headers })
}

const authRequest = async (path, body) => {
  authBusy = true
  renderAuthPanel()
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

    const data = await res.json().catch(() => null)
    if (!res.ok) {
      const msg = data?.error || `Request failed (${res.status})`
      throw new Error(msg)
    }
    return data
  } finally {
    authBusy = false
    renderAuthPanel()
  }
}

const validateToken = async () => {
  if (!authToken) return false
  try {
    const res = await apiFetch('/api/me')
    if (!res.ok) throw new Error('Not logged in')
    const data = await res.json().catch(() => null)
    const username = data?.user?.username
    if (username) setAuthStored({ token: authToken, username })
    return true
  } catch {
    clearAuthStored()
    return false
  }
}

const renderAuthPanel = () => {
  // Prevent clicks inside the panel from locking pointer.
  authEl.onpointerdown = (e) => e.stopPropagation()
  authEl.onclick = (e) => e.stopPropagation()

  const busyAttr = authBusy ? 'disabled' : ''
  const msg = authMsg ? escapeHtml(authMsg) : ''
  const msgClass = authMsgIsError ? 'msg error' : 'msg'

  if (authToken) {
    authEl.innerHTML = `
      <h3>Account</h3>
      <div class="msg">Signed in as <b>${escapeHtml(authUsername || 'user')}</b></div>
      <div class="msg">Multiplayer room (share with friends)</div>
      <div class="row">
        <input id="mp-room" placeholder="Room code" value="${escapeHtml(MP.room)}" ${busyAttr} />
      </div>
      <div class="row">
        <button id="mp-apply" ${busyAttr}>Set room</button>
        <button id="mp-copy" ${busyAttr}>Copy link</button>
      </div>
      <div class="row">
        <button id="auth-save" ${busyAttr}>Save now</button>
        <button id="auth-logout" ${busyAttr}>Logout</button>
      </div>
      ${authMsg ? `<div class="${msgClass}">${msg}</div>` : ''}
    `

    const mpRoomEl = authEl.querySelector('#mp-room')
    const mpApplyBtn = authEl.querySelector('#mp-apply')
    const mpCopyBtn = authEl.querySelector('#mp-copy')

    const applyRoom = () => {
      const next = String(mpRoomEl?.value ?? '').trim()
      const ok = setMultiplayerRoom(next)
      if (!ok) return setAuthMessage('Invalid room code (letters/numbers/_/- only).', { error: true })
      setAuthMessage(`Room set: ${normalizeRoom(next)}`, { error: false })
      window.setTimeout(() => setAuthMessage(''), 1200)
      try { showStatusToast(`Room: ${normalizeRoom(next)}`, 1600) } catch {}
    }

    mpApplyBtn?.addEventListener('click', applyRoom)
    mpRoomEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') applyRoom()
    })
    mpCopyBtn?.addEventListener('click', async () => {
      const room = normalizeRoom(String(mpRoomEl?.value ?? MP.room)) || MP.room
      const link = multiplayerShareUrl(room)
      const ok = await copyText(link)
      if (ok) {
        setAuthMessage('Multiplayer link copied.', { error: false })
        window.setTimeout(() => setAuthMessage(''), 1200)
      } else {
        // Fallback: show it so the user can manually copy.
        setAuthMessage(link, { error: false })
      }
    })

    authEl.querySelector('#auth-save')?.addEventListener('click', async () => {
      setAuthMessage('Saving…')
      await pushServerSave()
      setAuthMessage('Saved.', { error: false })
      window.setTimeout(() => setAuthMessage(''), 1200)
    })
    authEl.querySelector('#auth-logout')?.addEventListener('click', () => {
      clearAuthStored()
      // Full refresh ensures all client state (auth headers, MP identity, save timers) resets cleanly.
      window.setTimeout(() => window.location.reload(), 50)
    })
    return
  }

  authEl.innerHTML = `
    <h3>Account</h3>
    <div class="msg">Log in to save to the server (MySQL).</div>
    <div class="msg">Multiplayer room (share with friends)</div>
    <div class="row">
      <input id="mp-room" placeholder="Room code" value="${escapeHtml(MP.room)}" ${busyAttr} />
    </div>
    <div class="row">
      <button id="mp-apply" ${busyAttr}>Set room</button>
      <button id="mp-copy" ${busyAttr}>Copy link</button>
    </div>
    <div class="row">
      <input id="auth-username" placeholder="Username" autocomplete="username" value="${escapeHtml(authUsername)}" ${busyAttr} />
    </div>
    <div class="row">
      <input id="auth-password" placeholder="Password" autocomplete="current-password" type="password" ${busyAttr} />
    </div>
    <div class="row">
      <button id="auth-login" ${busyAttr}>Login</button>
      <button id="auth-register" ${busyAttr}>Register</button>
    </div>
    <div class="row">
      <button id="auth-offline" ${busyAttr}>Play offline</button>
    </div>
    ${authMsg ? `<div class="${msgClass}">${msg}</div>` : ''}
  `

  const usernameEl = authEl.querySelector('#auth-username')
  const passwordEl = authEl.querySelector('#auth-password')
  const loginBtn = authEl.querySelector('#auth-login')
  const registerBtn = authEl.querySelector('#auth-register')
  const offlineBtn = authEl.querySelector('#auth-offline')

  const mpRoomEl = authEl.querySelector('#mp-room')
  const mpApplyBtn = authEl.querySelector('#mp-apply')
  const mpCopyBtn = authEl.querySelector('#mp-copy')

  const applyRoom = () => {
    const next = String(mpRoomEl?.value ?? '').trim()
    const ok = setMultiplayerRoom(next)
    if (!ok) return setAuthMessage('Invalid room code (letters/numbers/_/- only).', { error: true })
    setAuthMessage(`Room set: ${normalizeRoom(next)}`, { error: false })
    window.setTimeout(() => setAuthMessage(''), 1200)
    try { showStatusToast(`Room: ${normalizeRoom(next)}`, 1600) } catch {}
  }

  mpApplyBtn?.addEventListener('click', applyRoom)
  mpRoomEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') applyRoom()
  })
  mpCopyBtn?.addEventListener('click', async () => {
    const room = normalizeRoom(String(mpRoomEl?.value ?? MP.room)) || MP.room
    const link = multiplayerShareUrl(room)
    const ok = await copyText(link)
    if (ok) {
      setAuthMessage('Multiplayer link copied.', { error: false })
      window.setTimeout(() => setAuthMessage(''), 1200)
    } else {
      setAuthMessage(link, { error: false })
    }
  })

  const getCreds = () => {
    const username = String(usernameEl?.value ?? '').trim()
    const password = String(passwordEl?.value ?? '')
    return { username, password }
  }

  const onAuthSuccess = async ({ token, username }) => {
    setAuthStored({ token, username })
    setAuthMessage('Logged in. Syncing…')
    hideAuth()
    const loaded = await loadServerSave(currentSlot)
    if (!loaded) {
      await pushServerSave()
      setAuthMessage('Uploaded local world to server.')
    } else {
      setAuthMessage('Loaded server save.')
    }
    window.setTimeout(() => setAuthMessage(''), 1400)
  }

  const doLogin = async () => {
    const { username, password } = getCreds()
    if (!username) return setAuthMessage('Enter a username.', { error: true })
    if (!password) return setAuthMessage('Enter a password.', { error: true })
    try {
      const data = await authRequest('/api/auth/login', { username, password })
      await onAuthSuccess(data)
    } catch (e) {
      setAuthMessage(e?.message || 'Login failed.', { error: true })
      showAuth()
    }
  }

  const doRegister = async () => {
    const { username, password } = getCreds()
    if (!username) return setAuthMessage('Enter a username.', { error: true })
    if (!password) return setAuthMessage('Enter a password.', { error: true })
    try {
      const data = await authRequest('/api/auth/register', { username, password })
      await onAuthSuccess(data)
    } catch (e) {
      setAuthMessage(e?.message || 'Register failed.', { error: true })
      showAuth()
    }
  }

  loginBtn?.addEventListener('click', doLogin)
  registerBtn?.addEventListener('click', doRegister)
  offlineBtn?.addEventListener('click', () => {
    setAuthMessage('Playing offline. Your progress stays in this browser.', { error: false })
    hideAuth()
  })
  passwordEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') doLogin()
  })
}

// Render immediately (then refine after token validation in start())
renderAuthPanel()
if (!authToken) showAuth()

const SETTINGS = {
  brightness: (() => {
    const v = Number(localStorage.getItem('brightness') ?? '1')
    return Number.isFinite(v) ? Math.max(0.6, Math.min(1.6, v)) : 1
  })(),
}

const updateBrightnessUI = () => {
  brightnessEl.textContent = `Brightness: ${SETTINGS.brightness.toFixed(2)}  (-/=/[/])`
}
updateBrightnessUI()

// ---- Three.js setup ----
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x87ceeb)
scene.fog = new THREE.Fog(0x87ceeb, 24, 110)

// Natural-disaster visuals live here (meteors, flashes, etc)
const disasterFxGroup = new THREE.Group()
disasterFxGroup.frustumCulled = false
scene.add(disasterFxGroup)

// Simple cars (for cities)
const carGroup = new THREE.Group()
carGroup.frustumCulled = false
scene.add(carGroup)

// Simple planes (airport)
const planeGroup = new THREE.Group()
planeGroup.frustumCulled = false
scene.add(planeGroup)

// Simple trains (tracks)
const trainGroup = new THREE.Group()
trainGroup.frustumCulled = false
scene.add(trainGroup)

// Simple rockets (space mod)
const rocketGroup = new THREE.Group()
rocketGroup.frustumCulled = false
scene.add(rocketGroup)

// Scariest World visuals + entities
const scaryWorldGroup = new THREE.Group()
scaryWorldGroup.frustumCulled = false
scene.add(scaryWorldGroup)

let scarySkySprite = null
let scarySkyTexture = null

let nightStalkerMesh = null
const nightStalkerPos = new THREE.Vector3()
let nightStalkerYaw = 0
let nightStalkerActive = false

/** @type {{mesh:THREE.Group,pos:THREE.Vector3,vel:THREE.Vector3,yaw:number}[]} */
const cars = []
let activeCar = null

/** @type {{mesh:THREE.Group,pos:THREE.Vector3,vel:THREE.Vector3,yaw:number,speed:number,name:string}[]} */
const planes = []
let activePlane = null

/** @type {{mesh:THREE.Group,pos:THREE.Vector3,vel:THREE.Vector3,yaw:number,vy:number,throttle:number,name:string,flame?:THREE.Mesh|null}[]} */
const rockets = []
let activeRocket = null

/** @type {{mesh:THREE.Group,pos:THREE.Vector3,yaw:number,speed:number,u:number,vy:number,falling:boolean,track:{x0:number,z:number,y:number,railY:number,bedY:number,len:number},name:string}[]} */
const trains = []
let activeTrain = null

const clearCars = () => {
  for (const c of cars) carGroup.remove(c.mesh)
  cars.length = 0
  activeCar = null
}

const clearPlanes = () => {
  for (const p of planes) planeGroup.remove(p.mesh)
  planes.length = 0
  activePlane = null
}

const clearRockets = () => {
  for (const r of rockets) rocketGroup.remove(r.mesh)
  rockets.length = 0
  activeRocket = null
}

const clearTrains = () => {
  for (const t of trains) trainGroup.remove(t.mesh)
  trains.length = 0
  activeTrain = null
}

const makeTextSprite = (text) => {
  const t = String(text ?? '').slice(0, 16)
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = 'rgba(0,0,0,0.55)'
  ctx.fillRect(0, 28, canvas.width, 72)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 56px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(t, canvas.width / 2, canvas.height / 2)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true

  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true })
  const spr = new THREE.Sprite(mat)
  spr.scale.set(1.4, 0.7, 1)
  spr.renderOrder = 10
  return spr
}

const makeScarySkyTexture = () => {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')

  // Base darkness
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = 'rgba(0,0,0,0)'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  // A simple staring face: two eyes + a faint mouth
  const w = canvas.width
  const h = canvas.height
  const eyeY = h * 0.46
  const eyeDx = w * 0.18
  const eyeR = h * 0.13

  const drawEye = (cx) => {
    // White of eye
    ctx.beginPath()
    ctx.fillStyle = 'rgba(255,255,255,0.92)'
    ctx.ellipse(cx, eyeY, eyeR * 1.05, eyeR * 0.85, 0, 0, Math.PI * 2)
    ctx.fill()

    // Iris
    ctx.beginPath()
    ctx.fillStyle = 'rgba(0,0,0,0.96)'
    ctx.ellipse(cx, eyeY, eyeR * 0.30, eyeR * 0.42, 0, 0, Math.PI * 2)
    ctx.fill()

    // Spec highlight
    ctx.beginPath()
    ctx.fillStyle = 'rgba(255,255,255,0.55)'
    ctx.ellipse(cx - eyeR * 0.12, eyeY - eyeR * 0.12, eyeR * 0.10, eyeR * 0.10, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  drawEye(w * 0.5 - eyeDx)
  drawEye(w * 0.5 + eyeDx)

  // Mouth
  ctx.beginPath()
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'
  ctx.lineWidth = Math.max(2, Math.floor(h * 0.02))
  ctx.ellipse(w * 0.5, h * 0.77, w * 0.18, h * 0.06, 0, 0, Math.PI * 2)
  ctx.stroke()

  // Soft vignette
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.55)
  grad.addColorStop(0, 'rgba(0,0,0,0.0)')
  grad.addColorStop(1, 'rgba(0,0,0,0.62)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

const makeNightStalkerMesh = () => {
  const g = new THREE.Group()
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.95, metalness: 0.0 })
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0.0, emissive: 0xffffff, emissiveIntensity: 0.6 })

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.75, 6, 10), bodyMat)
  body.position.set(0, 0.85, 0)
  g.add(body)

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), bodyMat)
  head.position.set(0, 1.55, 0)
  g.add(head)

  const eyeGeo = new THREE.SphereGeometry(0.06, 10, 8)
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat)
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat)
  eyeL.position.set(-0.10, 1.58, 0.28)
  eyeR.position.set(0.10, 1.58, 0.28)
  g.add(eyeL)
  g.add(eyeR)

  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = false
    }
  })

  return g
}

const makePlaneMesh = (name = 'it') => {
  const g = new THREE.Group()
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe6e6e6, roughness: 0.35, metalness: 0.25 })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1f1f1f, roughness: 0.55, metalness: 0.15 })
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fd6ff, roughness: 0.15, metalness: 0.0, transparent: true, opacity: 0.55 })

  const add = (m) => {
    g.add(m)
    return m
  }

  // Fuselage
  const fusGeo = new THREE.CylinderGeometry(0.20, 0.23, 2.2, 12)
  fusGeo.rotateZ(Math.PI / 2)
  const fus = add(new THREE.Mesh(fusGeo, bodyMat))
  fus.position.set(0, 0.35, 0)

  // Nose
  const noseGeo = new THREE.ConeGeometry(0.20, 0.45, 12)
  noseGeo.rotateZ(-Math.PI / 2)
  const nose = add(new THREE.Mesh(noseGeo, bodyMat))
  nose.position.set(1.30, 0.35, 0)

  // Cockpit glass
  const cockpit = add(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.16, 0.22), glassMat))
  cockpit.position.set(0.75, 0.47, 0)

  // Wings
  const wing = add(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.04, 2.2), bodyMat))
  wing.position.set(0.10, 0.35, 0)

  // Tail wing
  const tailWing = add(new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.03, 0.85), bodyMat))
  tailWing.position.set(-0.92, 0.43, 0)

  // Vertical tail
  const fin = add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.35, 0.35), bodyMat))
  fin.position.set(-1.05, 0.60, 0)

  // Simple landing gear blocks
  const gear1 = add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.10, 0.12), darkMat))
  gear1.position.set(0.55, 0.08, 0.30)
  const gear2 = gear1.clone()
  gear2.position.z = -0.30
  add(gear2)
  const gear3 = add(new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, 0.10), darkMat))
  gear3.position.set(-0.75, 0.08, 0)

  // Name tag
  const tag = makeTextSprite(name)
  tag.position.set(0.0, 1.05, 0.0)
  g.add(tag)

  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = false
    }
  })

  g.scale.setScalar(1.6)
  return g
}

const spawnPlaneWorld = (x, y, z, yaw = 0, name = 'it') => {
  const mesh = makePlaneMesh(name)
  planeGroup.add(mesh)
  const pos = new THREE.Vector3(x, y, z)
  const vel = new THREE.Vector3(0, 0, 0)
  const p = { mesh, pos, vel, yaw, speed: 0, name: String(name ?? 'it') }
  planes.push(p)
  mesh.position.set(pos.x, pos.y, pos.z)
  mesh.rotation.y = yaw
  return p
}

const shiftPlanesWrap = (dx, dz) => {
  for (const p of planes) {
    p.pos.x = wrapFloat(p.pos.x + dx, WORLD.sizeX)
    p.pos.z = wrapFloat(p.pos.z + dz, WORLD.sizeZ)
    p.mesh.position.set(p.pos.x, p.pos.y, p.pos.z)
  }
}

const findNearestPlane = (pos, maxDist = 7.0) => {
  let best = null
  let bestD2 = maxDist * maxDist
  for (const p of planes) {
    const dx = p.pos.x - pos.x
    const dz = p.pos.z - pos.z
    const d2 = dx * dx + dz * dz
    if (d2 < bestD2) {
      bestD2 = d2
      best = p
    }
  }
  return best
}

const exitPlane = () => {
  if (!activePlane) return
  const p = activePlane
  activePlane = null
  if (seatedTransport && seatedTransport.type === 'plane' && seatedTransport.vehicle === p) seatedTransport = null

  const right = new THREE.Vector3(Math.cos(p.yaw + Math.PI / 2), 0, Math.sin(p.yaw + Math.PI / 2))
  playerPos.x = wrapFloat(p.pos.x + right.x * 2.0, WORLD.sizeX)
  playerPos.z = wrapFloat(p.pos.z + right.z * 2.0, WORLD.sizeZ)
  playerPos.y = p.pos.y
  player.velocity.set(0, 0, 0)
  player.onGround = true
  try {
    if (playerVisual) playerVisual.visible = true
  } catch {
    // ignore
  }
  showStatusToast('Exited plane', 1400)
}

const togglePlaneControl = () => {
  if (!gameRunning || playerDead) return
  if (activePlane) return exitPlane()
  if (activeCar) exitCar()
  if (activeTrain) exitTrain()
  const p = findNearestPlane(playerPos, 7.2)
  if (!p) {
    showStatusToast('No plane nearby', 1600)
    return
  }
  activePlane = p
  seatedTransport = { type: 'plane', role: 'pilot', vehicle: p, dest: null, seat: seatOffsetsFor('plane', 'pilot') }
  player.velocity.set(0, 0, 0)
  player.onGround = true
  applySeatToPlayer('plane', p.pos, p.yaw, seatedTransport.seat)
  try {
    if (playerVisual) playerVisual.visible = false
  } catch {
    // ignore
  }
  showStatusToast(`Flying ${p.name} (Shift+A to exit)`, 2000)
}

const spawnAirport = () => {
  if (!gameRunning || playerDead) return

  // Build near the player (or on the hovered block).
  const base = (() => {
    if (hovered) return { x: hovered.x, y: hovered.y + 1, z: hovered.z }
    return { x: worldToCell(playerPos.x), y: worldToCell(playerPos.y), z: worldToCell(playerPos.z) }
  })()

  const runwayLen = 26
  const runwayWid = 7

  const x0 = Math.max(1, Math.min(WORLD.sizeX - runwayLen - 2, base.x - Math.floor(runwayLen / 2)))
  const z0 = Math.max(1, Math.min(WORLD.sizeZ - runwayWid - 2, base.z - Math.floor(runwayWid / 2)))

  // Use local terrain height as a reference and place the runway above it.
  let maxHy = 0
  for (let dx = 0; dx < runwayLen; dx++) {
    for (let dz = 0; dz < runwayWid; dz++) {
      maxHy = Math.max(maxHy, heightAt(x0 + dx, z0 + dz))
    }
  }
  const y = Math.max(3, Math.min(WORLD.sizeY - 12, maxHy + 1))

  /** @type {{x:number,y:number,z:number,t:number}[]} */
  const es = []
  for (let dx = 0; dx < runwayLen; dx++) {
    for (let dz = 0; dz < runwayWid; dz++) {
      const x = x0 + dx
      const z = z0 + dz

      // Flat runway surface + centerline.
      const mid = Math.floor(runwayWid / 2)
      const surfaceT = dz === mid && dx % 3 !== 0 ? BLOCK.White : BLOCK.Stone
      es.push({ x, y, z, t: surfaceT })

      // Clear some space above the runway.
      for (let ay = 1; ay <= 5; ay++) {
        es.push({ x, y: y + ay, z, t: 0 })
      }

    }
  }

  applyEdits(es, { fromNetwork: false, rebuild: true })

  // Spawn a plane at the runway start.
  const px = x0 + 2 + 0.5
  const pz = z0 + Math.floor(runwayWid / 2) + 0.5
  const py = y + 1.2
  spawnPlaneWorld(px, py, pz, 0, 'it')

  showStatusToast('Airport built (Shift+A to fly the plane)', 2400)
}

// ---- Rockets (space mod) ----
const makeRocketMesh = (name = 'rocket') => {
  const g = new THREE.Group()

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xececec, roughness: 0.45, metalness: 0.25 })
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xd94141, roughness: 0.55, metalness: 0.18 })
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fd6ff, roughness: 0.12, metalness: 0.0, transparent: true, opacity: 0.55 })
  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xff9c3a,
    roughness: 0.2,
    metalness: 0.0,
    emissive: 0xff7a1a,
    emissiveIntensity: 1.25,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
  })

  const add = (m) => {
    g.add(m)
    return m
  }

  // Body
  const body = add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.30, 2.4, 14), bodyMat))
  body.position.set(0, 1.25, 0)

  // Stripe band
  const band = add(new THREE.Mesh(new THREE.CylinderGeometry(0.301, 0.301, 0.22, 14), stripeMat))
  band.position.set(0, 1.25, 0)

  // Nose cone
  const nose = add(new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.70, 14), bodyMat))
  nose.position.set(0, 2.75, 0)

  // Window
  const win = add(new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.18, 0.05), glassMat))
  win.position.set(0, 1.95, 0.27)

  // Fins
  for (let i = 0; i < 4; i++) {
    const fin = add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.35, 0.22), stripeMat))
    const a = (i / 4) * Math.PI * 2
    fin.position.set(Math.cos(a) * 0.26, 0.45, Math.sin(a) * 0.26)
    fin.rotation.y = a
  }

  // Engine bell
  const bell = add(new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.32, 14), stripeMat))
  bell.position.set(0, 0.18, 0)
  bell.rotation.x = Math.PI

  // Flame (scaled by throttle)
  const flame = add(new THREE.Mesh(new THREE.ConeGeometry(0.20, 0.75, 12), flameMat))
  flame.position.set(0, -0.18, 0)
  flame.rotation.x = Math.PI
  flame.visible = false

  // Name tag
  const tag = makeTextSprite(name)
  tag.position.set(0, 3.55, 0)
  g.add(tag)

  g.userData.flame = flame

  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = false
    }
  })
  g.scale.setScalar(1.5)
  return g
}

const spawnRocketWorld = (x, y, z, yaw = 0, name = 'rocket') => {
  const mesh = makeRocketMesh(name)
  rocketGroup.add(mesh)
  const pos = new THREE.Vector3(x, y, z)
  const vel = new THREE.Vector3(0, 0, 0)
  const flame = mesh?.userData?.flame || null
  const r = {
    mesh,
    pos,
    vel,
    yaw,
    vy: 0,
    throttle: 0,
    name: String(name ?? 'rocket'),
    flame,
  }
  rockets.push(r)
  mesh.position.set(pos.x, pos.y, pos.z)
  mesh.rotation.y = yaw
  return r
}

const shiftRocketsWrap = (dx, dz) => {
  for (const r of rockets) {
    r.pos.x = wrapFloat(r.pos.x + dx, WORLD.sizeX)
    r.pos.z = wrapFloat(r.pos.z + dz, WORLD.sizeZ)
    r.mesh.position.set(r.pos.x, r.pos.y, r.pos.z)
  }
}

const findNearestRocket = (pos, maxDist = 7.0) => {
  let best = null
  let bestD2 = maxDist * maxDist
  for (const r of rockets) {
    const dx = r.pos.x - pos.x
    const dz = r.pos.z - pos.z
    const d2 = dx * dx + dz * dz
    if (d2 < bestD2) {
      bestD2 = d2
      best = r
    }
  }
  return best
}

const exitRocket = () => {
  if (!activeRocket) return
  const r = activeRocket
  activeRocket = null
  if (seatedTransport && seatedTransport.type === 'rocket' && seatedTransport.vehicle === r) seatedTransport = null

  const right = new THREE.Vector3(Math.cos(r.yaw + Math.PI / 2), 0, Math.sin(r.yaw + Math.PI / 2))
  playerPos.x = wrapFloat(r.pos.x + right.x * 1.8, WORLD.sizeX)
  playerPos.z = wrapFloat(r.pos.z + right.z * 1.8, WORLD.sizeZ)
  playerPos.y = r.pos.y
  player.velocity.set(0, 0, 0)
  player.onGround = true
  try {
    if (playerVisual) playerVisual.visible = true
  } catch {
    // ignore
  }
  showStatusToast('Exited rocket', 1400)
}

const enterRocketAsPilot = (r) => {
  if (!r) return
  if (activeCar) exitCar()
  if (activePlane) exitPlane()
  if (activeTrain) exitTrain()
  if (activeRocket) exitRocket()

  seatedTransport = { type: 'rocket', role: 'pilot', vehicle: r, dest: null, seat: seatOffsetsFor('rocket', 'pilot') }
  activeRocket = r
  player.velocity.set(0, 0, 0)
  player.onGround = true
  applySeatToPlayer('rocket', r.pos, r.yaw, seatedTransport.seat)
  try {
    if (playerVisual) playerVisual.visible = false
  } catch {
    // ignore
  }
  showStatusToast('Rocket controls: arrows steer/throttle, Space/Shift up/down (R to exit)', 2600)
}

const toggleRocketControl = () => {
  if (!gameRunning || playerDead) return
  if (!WORLD_MODS.wantToGoToSpace) return
  if (activeRocket) return exitRocket()

  const near = findNearestRocket(playerPos, 7.5)
  if (near) return enterRocketAsPilot(near)

  // Spawn on the space pad (center platform) and enter.
  const sx = Math.floor(WORLD.sizeX * 0.5)
  const sz = Math.floor(WORLD.sizeZ * 0.5)
  const ry = SPACE.baseY + 1.2
  const r = spawnRocketWorld(sx + 0.5, ry, sz + 0.5, 0, 'rocket')
  enterRocketAsPilot(r)
}

const makeTrainMesh = (name = 'train') => {
  const g = new THREE.Group()

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd94141, roughness: 0.45, metalness: 0.15 })
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1f1f1f, roughness: 0.65, metalness: 0.05 })
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fd6ff, roughness: 0.15, metalness: 0.0, transparent: true, opacity: 0.45 })
  const seatMat = new THREE.MeshStandardMaterial({ color: 0xe6e6e6, roughness: 0.6, metalness: 0.05 })
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.55, metalness: 0.2 })

  const add = (m) => {
    g.add(m)
    return m
  }

  // Engine
  {
    const base = add(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.75, 1.2), bodyMat))
    base.position.set(0, 0.55, 0)
    const roof = add(new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 1.15), roofMat))
    roof.position.set(-0.25, 0.97, 0)
    const cab = add(new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.28, 0.9), glassMat))
    cab.position.set(0.55, 0.88, 0)

    const bumper = add(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.25, 1.15), metalMat))
    bumper.position.set(1.42, 0.40, 0)
  }

  // Cars (very long)
  const carsCount = 7
  const carLen = 2.8
  const gap = 0.18
  let cursor = -(2.6 / 2 + gap + carLen / 2)

  for (let i = 0; i < carsCount; i++) {
    const car = new THREE.Group()
    g.add(car)

    const base = new THREE.Mesh(new THREE.BoxGeometry(carLen, 0.7, 1.18), bodyMat)
    base.position.set(cursor, 0.55, 0)
    car.add(base)

    const roof = new THREE.Mesh(new THREE.BoxGeometry(carLen * 0.98, 0.28, 1.12), roofMat)
    roof.position.set(cursor, 0.96, 0)
    car.add(roof)

    // Window strip
    const win = new THREE.Mesh(new THREE.BoxGeometry(carLen * 0.82, 0.22, 0.98), glassMat)
    win.position.set(cursor, 0.78, 0)
    car.add(win)

    // Seats (simple blocks inside)
    const seatGeo = new THREE.BoxGeometry(0.25, 0.25, 0.22)
    const seatBackGeo = new THREE.BoxGeometry(0.25, 0.28, 0.08)
    const rows = 5
    for (let r = 0; r < rows; r++) {
      const rx = cursor - carLen * 0.30 + (r / (rows - 1)) * (carLen * 0.60)
      // Left seat
      const s1 = new THREE.Mesh(seatGeo, seatMat)
      s1.position.set(rx, 0.35, 0.22)
      car.add(s1)
      const b1 = new THREE.Mesh(seatBackGeo, seatMat)
      b1.position.set(rx, 0.52, 0.30)
      car.add(b1)

      // Right seat
      const s2 = new THREE.Mesh(seatGeo, seatMat)
      s2.position.set(rx, 0.35, -0.22)
      car.add(s2)
      const b2 = new THREE.Mesh(seatBackGeo, seatMat)
      b2.position.set(rx, 0.52, -0.30)
      car.add(b2)
    }

    cursor -= carLen + gap
  }

  // Name tag
  {
    const tag = makeTextSprite(name)
    tag.position.set(-4.0, 1.65, 0.0)
    g.add(tag)
  }

  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = false
    }
  })

  g.scale.setScalar(1.15)
  return g
}

const spawnTrainWorld = (x, y, z, track, yaw = 0, name = 'train') => {
  const mesh = makeTrainMesh(name)
  trainGroup.add(mesh)
  const pos = new THREE.Vector3(x, y, z)
  const u = wrapFloat(x - (track.x0 + 0.5), WORLD.sizeX)
  const t = { mesh, pos, yaw, speed: 0, u, vy: 0, falling: false, track, name: String(name ?? 'train') }
  trains.push(t)
  mesh.position.set(pos.x, pos.y, pos.z)
  mesh.rotation.y = yaw
  return t
}

const trainTrackIntactAt = (t, cellX) => {
  if (!t || !t.track) return false
  const railY = Number.isInteger(t.track.railY) ? t.track.railY : Math.round(t.track.y - 1.05)
  const bedY = Number.isInteger(t.track.bedY) ? t.track.bedY : railY - 1
  const zL = wrapInt(t.track.z - 1, WORLD.sizeZ)
  const zR = wrapInt(t.track.z + 1, WORLD.sizeZ)

  // Note: our track builder places wooden ties on some rail cells (same Y),
  // so the rail cells can be White *or* Wood. Treat any collidable block
  // at rail height as an intact track segment.
  const railL = inBounds(cellX, railY, zL) && isCollidableType(world.get(cellX, railY, zL))
  const railR = inBounds(cellX, railY, zR) && isCollidableType(world.get(cellX, railY, zR))
  const supL = inBounds(cellX, bedY, zL) && isCollidableType(world.get(cellX, bedY, zL))
  const supR = inBounds(cellX, bedY, zR) && isCollidableType(world.get(cellX, bedY, zR))
  return railL && railR && supL && supR
}

const maybeKillPlayerFromTrainExplosion = (pos, t) => {
  if (gameMode === 'creative') return
  if (!pos) return

  // Always lethal if you're riding it.
  if (activeTrain === t) {
    die({ reason: 'train_explosion' })
    return
  }

  // Also lethal if you're close.
  const dx0 = pos.x - playerPos.x
  const dz0 = pos.z - playerPos.z
  const dx = Math.min(Math.abs(dx0), WORLD.sizeX - Math.abs(dx0))
  const dz = Math.min(Math.abs(dz0), WORLD.sizeZ - Math.abs(dz0))
  const dy = pos.y - playerPos.y
  const d2 = dx * dx + dy * dy + dz * dz
  if (d2 <= 6.0 * 6.0) die({ reason: 'train_explosion' })
}

const explodeTrain = (t, idx = null) => {
  if (!t) return

  // If the player was riding, stop vehicle control and show the player again.
  if (activeTrain === t) {
    activeTrain = null
    try {
      if (playerVisual) playerVisual.visible = true
    } catch {
      // ignore
    }
  }

  // Explosion / crater.
  try {
    carveCreeperCrater(t.pos, 4.8)
  } catch {
    // ignore
  }

  // Remove train mesh.
  try {
    trainGroup.remove(t.mesh)
  } catch {
    // ignore
  }

  if (idx == null) {
    const i = trains.indexOf(t)
    if (i >= 0) trains.splice(i, 1)
  } else {
    trains.splice(idx, 1)
  }

  maybeKillPlayerFromTrainExplosion(t.pos, t)
}

const updateTrains = (dt) => {
  if (!gameRunning || playerDead) return
  const gravity = 32.0

  for (let i = trains.length - 1; i >= 0; i--) {
    const t = trains[i]
    if (!t) continue

    // If the track under this train is broken, it falls.
    if (!t.falling) {
      const cx = wrapInt(worldToCell(t.pos.x), WORLD.sizeX)
      if (!trainTrackIntactAt(t, cx)) {
        t.falling = true
        t.vy = 0
        t.speed = 0
      }
    }

    if (t.falling) {
      t.vy -= gravity * dt
      t.pos.y += t.vy * dt

      // Keep mesh in sync.
      t.mesh.position.set(t.pos.x, t.pos.y, t.pos.z)

      // Player follows if riding.
      if (activeTrain === t) {
        playerPos.set(t.pos.x, t.pos.y, t.pos.z)
        player.velocity.set(0, 0, 0)
        player.onGround = true
      }

      // Explode on impact.
      const cx = wrapInt(worldToCell(t.pos.x), WORLD.sizeX)
      const cz = wrapInt(worldToCell(t.pos.z), WORLD.sizeZ)
      const yCheck = worldToCell(t.pos.y - 0.9)
      const hitGround =
        t.pos.y <= 1.1 ||
        yCheck <= 0 ||
        (inBounds(cx, yCheck, cz) && isCollidableType(world.get(cx, yCheck, cz)))

      if (hitGround || t.pos.y < -20) {
        explodeTrain(t, i)
      }
    }
  }
}

const shiftTrainsWrap = (dx, dz) => {
  for (const t of trains) {
    t.pos.x = wrapFloat(t.pos.x + dx, WORLD.sizeX)
    t.pos.z = wrapFloat(t.pos.z + dz, WORLD.sizeZ)
    t.mesh.position.set(t.pos.x, t.pos.y, t.pos.z)

    // Track reference shifts too.
    t.track.x0 = wrapInt(t.track.x0 + dx, WORLD.sizeX)
    t.track.z = wrapInt(t.track.z + dz, WORLD.sizeZ)
  }
}

const findNearestTrain = (pos, maxDist = 7.5) => {
  let best = null
  let bestD2 = maxDist * maxDist
  for (const t of trains) {
    const dx = t.pos.x - pos.x
    const dz = t.pos.z - pos.z
    const d2 = dx * dx + dz * dz
    if (d2 < bestD2) {
      bestD2 = d2
      best = t
    }
  }
  return best
}

const exitTrain = () => {
  if (!activeTrain) return
  const t = activeTrain
  activeTrain = null
  if (seatedTransport && seatedTransport.type === 'train' && seatedTransport.vehicle === t) seatedTransport = null

  const right = new THREE.Vector3(Math.cos(t.yaw + Math.PI / 2), 0, Math.sin(t.yaw + Math.PI / 2))
  if (regionModeEnabled()) {
    playerPos.x = t.pos.x + right.x * 1.8
    playerPos.z = t.pos.z + right.z * 1.8
  } else {
    playerPos.x = wrapFloat(t.pos.x + right.x * 1.8, WORLD.sizeX)
    playerPos.z = wrapFloat(t.pos.z + right.z * 1.8, WORLD.sizeZ)
  }
  playerPos.y = t.pos.y
  player.velocity.set(0, 0, 0)
  player.onGround = true
  try {
    if (playerVisual) playerVisual.visible = true
  } catch {
    // ignore
  }
  showStatusToast('Exited train', 1400)
}

const toggleTrainRide = () => {
  if (!gameRunning || playerDead) return
  if (activeTrain) return exitTrain()
  if (activeCar) exitCar()
  if (activePlane) exitPlane()

  const t = findNearestTrain(playerPos, 7.8)
  if (!t) {
    showStatusToast('No train nearby', 1600)
    return
  }
  activeTrain = t
  seatedTransport = { type: 'train', role: 'pilot', vehicle: t, dest: null, seat: seatOffsetsFor('train', 'pilot') }
  player.velocity.set(0, 0, 0)
  player.onGround = true
  applySeatToPlayer('train', t.pos, t.yaw, seatedTransport.seat)
  try {
    if (playerVisual) playerVisual.visible = false
  } catch {
    // ignore
  }
  showStatusToast('Riding train (Shift+H to exit)', 2000)
}

const spawnTrainAndTracks = (opts = {}) => {
  if (!gameRunning || playerDead) return

  const spawnTrain = opts?.spawnTrain !== false

  const base = (() => {
    if (opts?.baseCell && typeof opts.baseCell === 'object') {
      const x = Math.trunc(Number(opts.baseCell.x))
      const y = Math.trunc(Number(opts.baseCell.y))
      const z = Math.trunc(Number(opts.baseCell.z))
      if ([x, y, z].every((n) => Number.isInteger(n))) return { x, y, z }
    }
    if (hovered) return { x: hovered.x, y: hovered.y + 1, z: hovered.z }
    return { x: worldToCell(playerPos.x), y: worldToCell(playerPos.y), z: worldToCell(playerPos.z) }
  })()

  // Endless tracks: span the whole wrapped world.
  const len = WORLD.sizeX
  const wid = 5
  const x0 = 0
  const z0 = Math.max(1, Math.min(WORLD.sizeZ - wid - 2, base.z - Math.floor(wid / 2)))
  const zMid = z0 + Math.floor(wid / 2)

  let maxHy = 0
  for (let dx = 0; dx < len; dx++) {
    for (let dz = 0; dz < wid; dz++) {
      maxHy = Math.max(maxHy, heightAt(wrapInt(x0 + dx, WORLD.sizeX), z0 + dz))
    }
  }
  const y = Math.max(3, Math.min(WORLD.sizeY - 14, maxHy + 1))

  /** @type {{x:number,y:number,z:number,t:number}[]} */
  const es = []

  for (let dx = 0; dx < len; dx++) {
    for (let dz = 0; dz < wid; dz++) {
      const x = wrapInt(x0 + dx, WORLD.sizeX)
      const z = z0 + dz

      // Bed
      es.push({ x, y, z, t: BLOCK.Stone })

      // Rails (two lines)
      if (z === zMid - 1 || z === zMid + 1) {
        es.push({ x, y: y + 1, z, t: BLOCK.White })
      }

      // Ties
      if (dx % 2 === 0 && (z === zMid - 1 || z === zMid || z === zMid + 1)) {
        es.push({ x, y: y + 1, z, t: BLOCK.Wood })
      }

      // Clear above
      for (let ay = 2; ay <= 6; ay++) es.push({ x, y: y + ay, z, t: 0 })
    }
  }

  applyEdits(es, { fromNetwork: false, rebuild: true })

  const track = { x0, z: zMid, y: y + 2.05, railY: y + 1, bedY: y, len }
  if (spawnTrain) {
    // Spawn the train near the player so it's easy to ride.
    const px = wrapInt(base.x, WORLD.sizeX) + 0.5
    const pz = zMid + 0.5
    const py = track.y
    spawnTrainWorld(px, py, pz, track, 0, 'train')
    showStatusToast('Tracks built (Shift+H to ride the train)', 2400)
  }
  return track
}

/** @typedef {'classic'|'sport'|'hyper'} CarVariant */

const pickBodyColor = (scheme) => {
  switch (scheme) {
    case 'red':
      return 0xd94141
    case 'yellow':
      return 0xf1c40f
    case 'blue':
      return 0x2e86de
    case 'white':
      return 0xe6e6e6
    case 'black':
      return 0x1e1e1e
    default:
      return 0xd94141
  }
}

/** @param {CarVariant} variant */
const makeCarMesh = (variant = 'classic', opts = {}) => {
  const g = new THREE.Group()
  const scheme = opts?.scheme ?? 'red'
  const bodyColor = pickBodyColor(scheme)

  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.28, metalness: 0.55 })
  const bodyMat2 = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.35, metalness: 0.25 })
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdadada, roughness: 0.18, metalness: 0.95 })
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xf7f1d5, roughness: 0.4, metalness: 0.1, emissive: 0x3a2f12, emissiveIntensity: 0.6 })
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fd6ff, roughness: 0.15, metalness: 0.0, transparent: true, opacity: 0.55 })
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.95, metalness: 0.0 })

  const add = (mesh) => {
    g.add(mesh)
    return mesh
  }

  const wheelGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.09, 14)
  wheelGeo.rotateZ(Math.PI / 2)
  const wheel = (x, z, r = 0) => {
    const m = new THREE.Mesh(wheelGeo, wheelMat)
    m.position.set(x, 0.12, z)
    m.rotation.x = r
    return m
  }

  if (variant === 'sport') {
    // Low wedge supercar (no logos/branding)
    const bodyRear = add(new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.26, 0.78), bodyMat))
    bodyRear.position.set(-0.05, 0.21, 0)

    const bodyMid = add(new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, 0.74), bodyMat))
    bodyMid.position.set(0.12, 0.19, 0)

    const bodyFront = add(new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, 0.70), bodyMat))
    bodyFront.position.set(0.42, 0.15, 0)

    const splitter = add(new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.04, 0.76), bodyMat2))
    splitter.position.set(0.46, 0.08, 0)

    const cabin = add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.20, 0.64), bodyMat2))
    cabin.position.set(-0.05, 0.36, 0)

    const glass = add(new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.16, 0.60), glassMat))
    glass.position.set(-0.02, 0.38, 0)

    const intakeL = add(new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.10, 0.14), bodyMat2))
    intakeL.position.set(-0.12, 0.20, 0.39)
    const intakeR = intakeL.clone()
    intakeR.position.z = -0.39
    add(intakeR)

    const wing = add(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.03, 0.78), bodyMat2))
    wing.position.set(-0.55, 0.44, 0)
    const wingPost1 = add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.06), bodyMat2))
    wingPost1.position.set(-0.70, 0.37, 0.28)
    const wingPost2 = wingPost1.clone()
    wingPost2.position.z = -0.28
    add(wingPost2)

    const headL = add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.12), lightMat))
    headL.position.set(0.70, 0.18, 0.22)
    const headR = headL.clone()
    headR.position.z = -0.22
    add(headR)

    add(wheel(0.48, 0.36))
    add(wheel(0.48, -0.36))
    add(wheel(-0.52, 0.36))
    add(wheel(-0.52, -0.36))
  } else if (variant === 'hyper') {
    // Rounded hypercar silhouette (no logos/branding)
    const coreGeo = new THREE.CylinderGeometry(0.40, 0.36, 1.25, 18)
    coreGeo.rotateX(Math.PI / 2)
    const core = add(new THREE.Mesh(coreGeo, bodyMat))
    core.position.set(0.00, 0.20, 0)

    const beltGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.27, 18)
    beltGeo.rotateX(Math.PI / 2)
    const belt = add(new THREE.Mesh(beltGeo, bodyMat2))
    belt.scale.set(1.0, 0.55, 1.0)
    belt.position.set(0.00, 0.25, 0)

    const cockpitGeo = new THREE.CylinderGeometry(0.28, 0.24, 0.62, 18)
    cockpitGeo.rotateX(Math.PI / 2)
    const cockpit = add(new THREE.Mesh(cockpitGeo, bodyMat2))
    cockpit.position.set(-0.16, 0.40, 0)

    const bubbleGeo = new THREE.CylinderGeometry(0.25, 0.21, 0.55, 18)
    bubbleGeo.rotateX(Math.PI / 2)
    const bubble = add(new THREE.Mesh(bubbleGeo, glassMat))
    bubble.position.set(-0.15, 0.41, 0)

    const grilleRingGeo = new THREE.TorusGeometry(0.18, 0.045, 12, 24)
    const grilleRing = add(new THREE.Mesh(grilleRingGeo, chromeMat))
    grilleRing.rotation.y = Math.PI / 2
    grilleRing.scale.y = 1.35
    grilleRing.position.set(0.62, 0.21, 0)

    const grilleInner = add(new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), bodyMat2))
    grilleInner.rotation.y = Math.PI / 2
    grilleInner.position.set(0.60, 0.21, 0)

    const headL = add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.16), lightMat))
    headL.position.set(0.58, 0.26, 0.28)
    const headR = headL.clone()
    headR.position.z = -0.28
    add(headR)

    add(wheel(0.42, 0.38))
    add(wheel(0.42, -0.38))
    add(wheel(-0.56, 0.38))
    add(wheel(-0.56, -0.38))
  } else {
    // Classic boxy car
    const body = add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.35, 0.7), bodyMat))
    body.position.set(0, 0.23, 0)
    const top = add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.25, 0.66), bodyMat))
    top.position.set(-0.05, 0.42, 0)
    const glass = add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 0.62), glassMat))
    glass.position.set(-0.05, 0.45, 0)

    add(wheel(0.45, 0.33))
    add(wheel(0.45, -0.33))
    add(wheel(-0.45, 0.33))
    add(wheel(-0.45, -0.33))
  }

  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = false
    }
  })

  // Scale up so cars feel closer to real-life size.
  const scale = variant === 'hyper' ? 1.85 : variant === 'sport' ? 1.75 : 1.6
  g.scale.setScalar(scale)
  return g
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} yaw
 * @param {{variant?:CarVariant, scheme?:string}} [opts]
 */
const spawnCarWorld = (x, y, z, yaw = 0, opts = undefined) => {
  const variant = opts?.variant ?? 'classic'
  const mesh = makeCarMesh(variant, { scheme: opts?.scheme })
  carGroup.add(mesh)

  // Slight lift so scaled wheels don't sink into the voxel ground.
  const s = mesh.scale?.y ?? 1
  const lift = 0.05 * s
  const pos = new THREE.Vector3(x, y + lift, z)
  const vel = new THREE.Vector3(0, 0, 0)
  const c = { mesh, pos, vel, yaw }
  cars.push(c)
  mesh.position.set(pos.x, pos.y, pos.z)
  mesh.rotation.y = yaw
  return c
}

const shiftCarsWrap = (dx, dz) => {
  for (const c of cars) {
    c.pos.x = wrapFloat(c.pos.x + dx, WORLD.sizeX)
    c.pos.z = wrapFloat(c.pos.z + dz, WORLD.sizeZ)
    c.mesh.position.set(c.pos.x, c.pos.y, c.pos.z)
  }
}

const findNearestCar = (pos, maxDist = 4.0) => {
  let best = null
  let bestD2 = maxDist * maxDist
  for (const c of cars) {
    const dx = c.pos.x - pos.x
    const dz = c.pos.z - pos.z
    const d2 = dx * dx + dz * dz
    if (d2 < bestD2) {
      bestD2 = d2
      best = c
    }
  }
  return best
}

const exitCar = () => {
  if (!activeCar) return
  const c = activeCar
  activeCar = null
  // Place player slightly to the side of the car.
  const right = new THREE.Vector3(Math.cos(c.yaw + Math.PI / 2), 0, Math.sin(c.yaw + Math.PI / 2))
  playerPos.x = wrapFloat(c.pos.x + right.x * 1.1, WORLD.sizeX)
  playerPos.z = wrapFloat(c.pos.z + right.z * 1.1, WORLD.sizeZ)
  playerPos.y = c.pos.y
  player.velocity.set(0, 0, 0)
  player.onGround = true
  try {
    if (playerVisual) playerVisual.visible = true
  } catch {
    // ignore
  }
  showStatusToast('Exited car', 1400)
}

const toggleCarDrive = () => {
  if (!gameRunning || playerDead) return
  if (activeCar) return exitCar()
  if (activePlane) exitPlane()
  if (activeTrain) exitTrain()
  const c = findNearestCar(playerPos, 4.2)
  if (!c) {
    showStatusToast('No car nearby', 1600)
    return
  }
  activeCar = c
  player.velocity.set(0, 0, 0)
  player.onGround = true
  playerPos.set(c.pos.x, c.pos.y, c.pos.z)
  try {
    if (playerVisual) playerVisual.visible = false
  } catch {
    // ignore
  }
  showStatusToast('Driving (M to exit)', 1800)
}

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 250)
camera.position.set(0, 1.7, 0)

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
renderer.physicallyCorrectLights = true
app.appendChild(renderer.domElement)

// Post-processing (more depth + realism)
const composer = new EffectComposer(renderer)
composer.setPixelRatio(renderer.getPixelRatio())
const renderPass = new RenderPass(scene, camera)
composer.addPass(renderPass)

const ssaoPass = new SSAOPass(scene, camera, window.innerWidth, window.innerHeight)
ssaoPass.kernelRadius = 12
ssaoPass.minDistance = 0.004
ssaoPass.maxDistance = 0.22
composer.addPass(ssaoPass)

const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.14, 0.7, 0.95)
composer.addPass(bloomPass)

// Anti-aliasing (better than FXAA)
const smaaPass = new SMAAPass(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio())
composer.addPass(smaaPass)

// Subtle color grading
const gradePass = new ShaderPass(BrightnessContrastShader)
gradePass.material.uniforms.brightness.value = 0.02
gradePass.material.uniforms.contrast.value = 0.10
composer.addPass(gradePass)

// Subtle vignette to add depth
const vignettePass = new ShaderPass(VignetteShader)
vignettePass.material.uniforms.offset.value = 1.0
vignettePass.material.uniforms.darkness.value = 1.12
composer.addPass(vignettePass)

// Physical sky
const sky = new Sky()
sky.scale.setScalar(450000)
scene.add(sky)

// Sky defaults (tuned later in updateDayNight)
sky.material.uniforms.turbidity.value = 8
sky.material.uniforms.rayleigh.value = 2.4
sky.material.uniforms.mieCoefficient.value = 0.005
sky.material.uniforms.mieDirectionalG.value = 0.8

// Subtle environment lighting for PBR materials
const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture

const ambient = new THREE.AmbientLight(0xffffff, 0.45)
scene.add(ambient)

const sun = new THREE.DirectionalLight(0xffffff, 0.9)
sun.position.set(40, 70, 15)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.bias = -0.0002
sun.shadow.normalBias = 0.02
sun.shadow.radius = 2.5
// Shadow camera bounds (keep it reasonably tight for quality)
sun.shadow.camera.left = -60
sun.shadow.camera.right = 60
sun.shadow.camera.top = 60
sun.shadow.camera.bottom = -60
sun.shadow.camera.near = 1
sun.shadow.camera.far = 180
scene.add(sun)

const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x3b2f24, 0.35)
scene.add(hemi)

// Visible sun disc
const sunDisc = (() => {
  const geo = new THREE.SphereGeometry(2.6, 18, 18)
  const mat = new THREE.MeshBasicMaterial({ color: 0xfff1cc })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  scene.add(mesh)
  return mesh
})()

// Stars (visible at night)
const stars = (() => {
  const count = 900
  const positions = new Float32Array(count * 3)
  const radius = 140
  for (let i = 0; i < count; i++) {
    // Upper hemisphere
    const u = Math.random()
    const v = Math.random()
    const theta = u * Math.PI * 2
    const phi = v * (Math.PI / 2)
    const r = radius + Math.random() * 30
    const x = r * Math.cos(theta) * Math.cos(phi)
    const y = r * Math.sin(phi) + 10
    const z = r * Math.sin(theta) * Math.cos(phi)
    positions[i * 3 + 0] = x
    positions[i * 3 + 1] = y
    positions[i * 3 + 2] = z
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const m = new THREE.PointsMaterial({ color: 0xffffff, size: 0.7, sizeAttenuation: true, transparent: true, opacity: 0 })
  const pts = new THREE.Points(g, m)
  pts.frustumCulled = false
  scene.add(pts)
  return pts
})()

// Day/night cycle settings
const DAY = {
  secondsPerDay: 240, // 4 minutes per full cycle
  time: 0.18, // start morning-ish
}

// World mods (stored per save slot in the game state snapshot)
const WORLD_MODS = {
  endlessNight: false,
  scariestWorld: false,
  parkourCourseChallenge: false,
  parkourScore: 0,
  parkourLastIndex: 0,
  oneBlockChallenge: false,
  wantToGoToSpace: false,
  hardcoreMode: false,
  hardcoreDead: false,
  /** @type {{[k:string]: number}} */
  oneBlockInv: {},
  /** @type {{x:number,y:number,z:number} | null} */
  oneBlockCore: null,
}

const setHardcoreMode = (on) => {
  WORLD_MODS.hardcoreMode = !!on
  if (!WORLD_MODS.hardcoreMode) {
    WORLD_MODS.hardcoreDead = false
    try {
      hardcoreStopRecording()
      hardcoreClearRecording()
    } catch {
      // ignore
    }
  }
}

const setEndlessNight = (on) => {
  WORLD_MODS.endlessNight = !!on
  if (WORLD_MODS.endlessNight) {
    setWantToGoToSpace(false)
    // True midnight (keeps sun below horizon and hides the sun disc)
    DAY.time = 0.0
  }
}

// Scary World runtime state (not persisted; only the flag is persisted)
let scaryIntroPending = false
let scaryNextJumpscareAtMs = 0

const setScariestWorld = (on) => {
  WORLD_MODS.scariestWorld = !!on
  if (WORLD_MODS.scariestWorld) setWantToGoToSpace(false)
  scaryIntroPending = WORLD_MODS.scariestWorld
  scaryNextJumpscareAtMs = 0

  if (!WORLD_MODS.scariestWorld) {
    try {
      jumpscareEl?.classList.add('hidden')
    } catch {
      // ignore
    }

    // Clear runtime visuals/entities.
    try {
      if (scarySkySprite) scaryWorldGroup.remove(scarySkySprite)
    } catch {
      // ignore
    }
    try {
      if (scarySkySprite?.material?.map) scarySkySprite.material.map.dispose()
    } catch {
      // ignore
    }
    try {
      scarySkySprite?.material?.dispose?.()
    } catch {
      // ignore
    }
    scarySkySprite = null
    scarySkyTexture = null

    try {
      if (nightStalkerMesh) scaryWorldGroup.remove(nightStalkerMesh)
    } catch {
      // ignore
    }
    nightStalkerMesh = null
    nightStalkerActive = false
  }
}

const setWantToGoToSpace = (on) => {
  WORLD_MODS.wantToGoToSpace = !!on
  if (WORLD_MODS.wantToGoToSpace) {
    // Keep mods exclusive.
    setEndlessNight(false)
    setScariestWorld(false)
    setParkourCourseChallenge(false)
    setOneBlockChallenge(false)

    // Space is always dark.
    DAY.time = 0.0

    try {
      sky.visible = false
      sunDisc.visible = false
    } catch {
      // ignore
    }
  } else {
    try {
      sky.visible = true
    } catch {
      // ignore
    }
    try {
      clearRockets()
    } catch {
      // ignore
    }
  }
}

const ensureScaryWorldRuntime = () => {
  if (!scarySkySprite) {
    scarySkyTexture = makeScarySkyTexture()
    const mat = new THREE.SpriteMaterial({
      map: scarySkyTexture,
      transparent: true,
      opacity: 0.88,
      depthTest: false,
      depthWrite: false,
      fog: false,
    })
    const spr = new THREE.Sprite(mat)
    spr.frustumCulled = false
    spr.renderOrder = 999
    spr.scale.set(150, 75, 1)
    scaryWorldGroup.add(spr)
    scarySkySprite = spr
  }

  if (!nightStalkerMesh) {
    nightStalkerMesh = makeNightStalkerMesh()
    nightStalkerMesh.visible = false
    nightStalkerMesh.frustumCulled = false
    nightStalkerMesh.renderOrder = 50
    scaryWorldGroup.add(nightStalkerMesh)
  }
}

const updateScaryWorld = (dt, isNight) => {
  if (!WORLD_MODS.scariestWorld) return

  ensureScaryWorldRuntime()

  // ---- Sky monster: always in front of camera ("staring") ----
  try {
    const camPos = updateScaryWorld._camPos || (updateScaryWorld._camPos = new THREE.Vector3())
    const camDir = updateScaryWorld._camDir || (updateScaryWorld._camDir = new THREE.Vector3())
    camera.getWorldPosition(camPos)
    camera.getWorldDirection(camDir)

    // Keep within camera far plane (250). Put it "in the sky".
    scarySkySprite.position.copy(camPos)
    scarySkySprite.position.addScaledVector(camDir, 140)
    scarySkySprite.position.y += 28
  } catch {
    // ignore
  }

  // ---- Jumpscares: immediate once, then periodic ----
  try {
    const now = performance.now()
    if (scaryIntroPending) {
      scaryIntroPending = false
      triggerJumpscare('sky_intro')
      scaryNextJumpscareAtMs = now + randRange(4500, 9000)
    } else if (now >= scaryNextJumpscareAtMs) {
      triggerJumpscare('sky')
      const min = isNight ? 6500 : 12000
      const max = isNight ? 14000 : 22000
      scaryNextJumpscareAtMs = now + randRange(min, max)
    }
  } catch {
    // ignore
  }

  // ---- Night stalker ----
  if (!isNight) {
    if (nightStalkerMesh) nightStalkerMesh.visible = false
    nightStalkerActive = false
    return
  }

  // Spawn once per night.
  if (!nightStalkerActive) {
    nightStalkerActive = true

    const ang = Math.random() * Math.PI * 2
    const dist = randRange(18, 28)
    const sx = wrapFloat(playerPos.x + Math.cos(ang) * dist, WORLD.sizeX)
    const sz = wrapFloat(playerPos.z + Math.sin(ang) * dist, WORLD.sizeZ)
    const cx = clamp(worldToCell(sx), 1, WORLD.sizeX - 2)
    const cz = clamp(worldToCell(sz), 1, WORLD.sizeZ - 2)
    const sy = heightAt(cx, cz) + 1.05

    nightStalkerPos.set(sx, sy, sz)
    nightStalkerYaw = 0
    if (nightStalkerMesh) {
      nightStalkerMesh.position.copy(nightStalkerPos)
      nightStalkerMesh.visible = true
    }
  }

  if (!nightStalkerMesh || !nightStalkerMesh.visible) return

  // Chase player on XZ.
  const dx = wrapDelta(playerPos.x - nightStalkerPos.x, WORLD.sizeX)
  const dz = wrapDelta(playerPos.z - nightStalkerPos.z, WORLD.sizeZ)
  const d = Math.hypot(dx, dz)

  // Touch kill + jumpscare.
  const dy = (playerPos.y + 0.9) - (nightStalkerPos.y + 1.2)
  if (d < 1.1 && Math.abs(dy) < 2.0) {
    triggerJumpscare('touch')
    die({ reason: 'scary_world' })
    return
  }

  const speed = 2.35
  if (d > 0.001) {
    const step = Math.min(d, speed * dt)
    nightStalkerPos.x = wrapFloat(nightStalkerPos.x + (dx / d) * step, WORLD.sizeX)
    nightStalkerPos.z = wrapFloat(nightStalkerPos.z + (dz / d) * step, WORLD.sizeZ)
  }

  // Keep feet near terrain height (cheap; uses generator height).
  try {
    const cx = clamp(worldToCell(nightStalkerPos.x), 1, WORLD.sizeX - 2)
    const cz = clamp(worldToCell(nightStalkerPos.z), 1, WORLD.sizeZ - 2)
    nightStalkerPos.y = heightAt(cx, cz) + 1.05
  } catch {
    // ignore
  }

  nightStalkerYaw = Math.atan2(-dx, -dz)
  nightStalkerMesh.position.copy(nightStalkerPos)
  nightStalkerMesh.rotation.y = nightStalkerYaw
}

const OB_INV_KEY = (t) => String(Math.trunc(Number(t)))
const obGetCount = (t) => {
  const k = OB_INV_KEY(t)
  const v = WORLD_MODS.oneBlockInv?.[k]
  return Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0
}

const obAdd = (t, n = 1) => {
  const k = OB_INV_KEY(t)
  const cur = obGetCount(t)
  const add = Number.isFinite(Number(n)) ? Math.floor(Number(n)) : 0
  WORLD_MODS.oneBlockInv[k] = Math.max(0, cur + add)
}

const obConsume = (t, n = 1) => {
  const k = OB_INV_KEY(t)
  const cur = obGetCount(t)
  const need = Number.isFinite(Number(n)) ? Math.max(0, Math.floor(Number(n))) : 0
  if (cur < need) return false
  WORLD_MODS.oneBlockInv[k] = Math.max(0, cur - need)
  return true
}

const setOneBlockChallenge = (on) => {
  WORLD_MODS.oneBlockChallenge = !!on
  if (WORLD_MODS.oneBlockChallenge) setWantToGoToSpace(false)
  if (!WORLD_MODS.oneBlockChallenge) {
    WORLD_MODS.oneBlockCore = null
    WORLD_MODS.oneBlockInv = {}
  }
}

// ---- Parkour Course Challenge ----
const PARKOUR = {
  baseY: 12,
  startZ: 2,
  /** @type {Map<string, number>} */
  platformIndexByKey: new Map(),
  platformCount: 0,
}

// ---- Want To Go To Space (mod) ----
const SPACE = {
  baseY: 18,
  stationY: 30,
  stationSize: 9,
  padSize: 9,
}

const parkourPlatformKey = (x, y, z) => `${x},${y},${z}`

const parkourDifficultyForIndex = (idx) => {
  const i = Math.max(0, Math.floor(Number(idx) || 0))
  if (i < 8) return 'easy'
  if (i < 16) return 'medium'
  return 'hard'
}

const parkourResetRun = (force = false) => {
  if (!WORLD_MODS.parkourCourseChallenge && !force) return
  WORLD_MODS.parkourScore = 0
  WORLD_MODS.parkourLastIndex = 0
}

const parkourMulberry32 = (seed = 0) => {
  let a = (Number(seed) || 0) >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const buildParkourCourseBase = () => {
  // Builds into world.blocks (base), not edits.
  PARKOUR.platformIndexByKey.clear()

  const y = PARKOUR.baseY
  const xMin = 2
  const xMax = WORLD.sizeX - 3
  const zMin = PARKOUR.startZ
  const zMax = WORLD.sizeZ - 2
  const step = 2 // 1-block gap

  const startX = clamp(Math.floor(WORLD.sizeX * 0.5), xMin, xMax)
  let x = startX

  // Deterministic RNG per slot+region so it doesn't change on refresh.
  const seed = ((WORLD_REGION.x * 73856093) ^ (WORLD_REGION.z * 19349663) ^ 0x9e3779b9) >>> 0
  const rand = parkourMulberry32(seed)

  let idx = 0
  for (let z = zMin; z <= zMax; z += step) {
    world.set(x, y, z, BLOCK.Brick)
    PARKOUR.platformIndexByKey.set(parkourPlatformKey(x, y, z), idx)
    idx++

    const diff = parkourDifficultyForIndex(idx)
    const r = rand()
    let dx = 0
    if (diff === 'medium') {
      if (r < 0.35) dx = rand() < 0.5 ? -1 : 1
    } else if (diff === 'hard') {
      if (r < 0.65) dx = rand() < 0.5 ? -1 : 1
    }
    x = clamp(x + dx, xMin, xMax)
  }
  PARKOUR.platformCount = idx
}

const buildSpaceBase = () => {
  // Builds into world.blocks (base), not edits.
  const cx = clamp(Math.floor(WORLD.sizeX * 0.5), 2, WORLD.sizeX - 3)
  const cz = clamp(Math.floor(WORLD.sizeZ * 0.5), 2, WORLD.sizeZ - 3)

  const y0 = clamp(Math.floor(SPACE.baseY), 4, WORLD.sizeY - 10)
  const platformR = 10

  // Main platform (2-block thick so it feels sturdy).
  for (let dx = -platformR; dx <= platformR; dx++) {
    for (let dz = -platformR; dz <= platformR; dz++) {
      const x = cx + dx
      const z = cz + dz
      if (x < 1 || z < 1 || x >= WORLD.sizeX - 1 || z >= WORLD.sizeZ - 1) continue

      const edge = Math.abs(dx) === platformR || Math.abs(dz) === platformR
      const topT = edge ? BLOCK.Brick : BLOCK.White
      world.set(x, y0 - 1, z, BLOCK.Stone)
      world.set(x, y0, z, topT)
    }
  }

  // Simple launchpad markings.
  for (let i = -4; i <= 4; i++) {
    const x = cx + i
    const z = cz
    if (x > 0 && x < WORLD.sizeX - 1) world.set(x, y0, z, BLOCK.Brick)
  }
  for (let i = -4; i <= 4; i++) {
    const x = cx
    const z = cz + i
    if (z > 0 && z < WORLD.sizeZ - 1) world.set(x, y0, z, BLOCK.Brick)
  }

  // Small station above (a box with a doorway).
  const yS = clamp(Math.floor(SPACE.stationY), y0 + 8, WORLD.sizeY - 6)
  const s = clamp(Math.floor(SPACE.stationSize), 7, 15)
  const half = Math.floor(s / 2)

  // Floor.
  for (let dx = -half; dx <= half; dx++) {
    for (let dz = -half; dz <= half; dz++) {
      const x = cx + dx
      const z = cz + dz
      if (x < 1 || z < 1 || x >= WORLD.sizeX - 1 || z >= WORLD.sizeZ - 1) continue
      world.set(x, yS - 1, z, BLOCK.Stone)
      world.set(x, yS, z, BLOCK.White)
    }
  }

  // Walls.
  const wallH = 4
  for (let h = 1; h <= wallH; h++) {
    for (let dx = -half; dx <= half; dx++) {
      for (let dz = -half; dz <= half; dz++) {
        const edge = Math.abs(dx) === half || Math.abs(dz) === half
        if (!edge) continue

        // Door opening on the +Z side.
        if (dz === half && Math.abs(dx) <= 0 && h <= 2) continue

        const x = cx + dx
        const z = cz + dz
        if (x < 1 || z < 1 || x >= WORLD.sizeX - 1 || z >= WORLD.sizeZ - 1) continue
        world.set(x, yS + h, z, BLOCK.Stone)
      }
    }
  }

  // Roof.
  for (let dx = -half; dx <= half; dx++) {
    for (let dz = -half; dz <= half; dz++) {
      const x = cx + dx
      const z = cz + dz
      if (x < 1 || z < 1 || x >= WORLD.sizeX - 1 || z >= WORLD.sizeZ - 1) continue
      const edge = Math.abs(dx) === half || Math.abs(dz) === half
      world.set(x, yS + wallH + 1, z, edge ? BLOCK.Brick : BLOCK.White)
    }
  }

  // Support pillar up to the station doorway.
  const pillarX = cx
  const pillarZ = cz + half
  for (let y = y0 + 1; y <= yS; y++) {
    if (pillarZ <= 0 || pillarZ >= WORLD.sizeZ - 1) break
    world.set(pillarX, y, pillarZ, BLOCK.Brick)
  }
}

const setParkourCourseChallenge = (on) => {
  WORLD_MODS.parkourCourseChallenge = !!on
  if (WORLD_MODS.parkourCourseChallenge) {
    // Keep mods exclusive + disable monsters from other mods.
    setEndlessNight(false)
    setScariestWorld(false)
    setOneBlockChallenge(false)
    setWantToGoToSpace(false)
  }
}

const parkourTryScoreLanding = () => {
  if (!WORLD_MODS.parkourCourseChallenge) return

  // Platforms are always on a fixed Y. Find which platform cell the player's feet overlap.
  const y = PARKOUR.baseY
  const x0 = clamp(worldToCell(playerPos.x - player.radius), 0, WORLD.sizeX - 1)
  const x1 = clamp(worldToCell(playerPos.x + player.radius), 0, WORLD.sizeX - 1)
  const z0 = clamp(worldToCell(playerPos.z - player.radius), 0, WORLD.sizeZ - 1)
  const z1 = clamp(worldToCell(playerPos.z + player.radius), 0, WORLD.sizeZ - 1)

  /** @type {number | null} */
  let best = null
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      const k = parkourPlatformKey(x, y, z)
      const idx = PARKOUR.platformIndexByKey.get(k)
      if (!Number.isFinite(Number(idx))) continue
      const n = Math.floor(Number(idx))
      if (best == null || n < best) best = n
    }
  }
  if (best == null) return

  const last = Math.max(0, Math.floor(Number(WORLD_MODS.parkourLastIndex) || 0))
  const next = last + 1
  if (best === next) {
    WORLD_MODS.parkourLastIndex = best
    WORLD_MODS.parkourScore = Math.max(0, Math.floor(Number(WORLD_MODS.parkourScore) || 0)) + 1
    showStatusToast(`Score +1 (${WORLD_MODS.parkourScore})`, 900)
    return
  }

  // If we land on start (idx 0) or any already-cleared platform, don't score.
  if (best <= last) return
}

const updateDayNight = (dt) => {
  if (WORLD_MODS.wantToGoToSpace) {
    // Locked deep night with stars, no fog, no sun.
    DAY.time = 0.0
    try {
      sunDisc.visible = false
    } catch {
      // ignore
    }
    try {
      sun.intensity = 0.02
      ambient.intensity = 0.18
      hemi.intensity = 0.06
    } catch {
      // ignore
    }

    const skyCol = new THREE.Color(0x02020a)
    scene.background = skyCol
    scene.fog.color.copy(skyCol)
    scene.fog.near = 9999
    scene.fog.far = 99999
    stars.material.opacity = 0.98
    renderer.toneMappingExposure = 1.05
    return { dayFactor: 0, nightFactor: 1, sunHeight: -1 }
  }

  if (WORLD_MODS.endlessNight) {
    DAY.time = 0.0
  } else {
    DAY.time = (DAY.time + dt / DAY.secondsPerDay) % 1
  }

  // sunAngle: -pi/2 sunrise, 0 noon, pi/2 sunset, pi midnight
  const sunAngle = DAY.time * Math.PI * 2 - Math.PI / 2
  const sunHeight = Math.sin(sunAngle) // -1..1
  const dayFactor = clamp01(sunHeight * 0.85 + 0.15) // 0 night..1 day
  const nightFactor = 1 - dayFactor

  // Move sun in a simple arc
  const sunRadius = 90
  sun.position.set(Math.cos(sunAngle) * sunRadius, 35 + sunHeight * 55, Math.sin(sunAngle) * sunRadius)

  // Update physical sky scattering + sun position
  const sunDir = sun.position.clone().normalize()
  sky.material.uniforms.sunPosition.value.copy(sunDir.multiplyScalar(10000))

  // Scattering: clearer at midday, heavier at dawn/dusk
  const dusk = clamp01((0.28 - Math.abs(sunHeight)) / 0.28)
  sky.material.uniforms.turbidity.value = lerp(6.5, 11.5, dusk)
  sky.material.uniforms.rayleigh.value = lerp(3.0, 1.7, dusk)
  sky.material.uniforms.mieCoefficient.value = lerp(0.0035, 0.008, dusk)
  sky.material.uniforms.mieDirectionalG.value = 0.8

  // Place sun disc a bit farther in the same direction
  sunDisc.position.copy(sun.position).normalize().multiplyScalar(135)
  sunDisc.position.y = Math.max(sunDisc.position.y, 6)
  sunDisc.visible = sunHeight > -0.05

  // Lighting intensities
  sun.intensity = lerp(0.0, 1.25, Math.pow(dayFactor, 1.15))
  ambient.intensity = lerp(0.04, 0.32, dayFactor)
  hemi.intensity = lerp(0.06, 0.40, dayFactor)

  // Warmer at sunrise/sunset
  const warmT = clamp01((0.35 - sunHeight) / 0.55) * clamp01((sunHeight + 0.25) / 0.55)
  sun.color.copy(lerpColor(0xffffff, 0xffc08a, dusk * 0.9 + warmT * 0.6))
  hemi.color.copy(lerpColor(0xcfe8ff, 0xffd7b0, dusk * 0.55))
  hemi.groundColor.copy(lerpColor(0x3b2f24, 0x241a12, nightFactor))

  // Exposure: slightly higher at night, slightly lower at noon
  renderer.toneMappingExposure = lerp(1.12, 0.98, dayFactor)

  // Sky + fog colors
  const daySky = 0x87ceeb
  const duskSky = 0x2b2a66
  const nightSky = 0x060712

  // Blend: day -> dusk -> night
  const duskT = clamp01((nightFactor - 0.25) / 0.55)
  const skyCol = lerpColor(daySky, duskSky, duskT)
  skyCol.lerp(new THREE.Color(nightSky), clamp01((nightFactor - 0.65) / 0.35))
  scene.background = skyCol
  scene.fog.color.copy(skyCol)

  // Fog distance at night slightly closer
  scene.fog.near = lerp(18, 26, dayFactor)
  scene.fog.far = lerp(85, 125, dayFactor)

  // Stars
  stars.material.opacity = Math.pow(nightFactor, 1.6) * 0.95

  return { dayFactor, nightFactor, sunHeight }
}

// ---- Controls (pointer lock FPS) ----
const controls = new PointerLockControls(camera, renderer.domElement)
scene.add(controls.object)

const hudHelp = document.querySelector('#help')
renderer.domElement.addEventListener('click', () => controls.lock())
controls.addEventListener('lock', () => {
  hudHelp.textContent =
    'Arrows move • Space jump • Mouse1 hit/break • Mouse2 place/hold-build • 1-8 select • E eat • F sleep (on bed, night) • Q chat • X menu • T tree • L village • P apple • C city • V chess • Shift+V auto chess • B reset chess • M car • A airport • Shift+A plane • H train • Shift+H ride • F5 view • -/= brightness • Zombies burn in daylight • Esc unlock'
})
controls.addEventListener('unlock', () => {
  hudHelp.textContent = 'Click to play • Arrows move • Space jump • Mouse1 break • Mouse2 place • 1-8 select • E eat • F sleep • Q chat • X menu • C city • V chess • M car • A airport • Shift+A plane • H train • Shift+H ride • Esc unlock'
})

// ---- World + chunk meshes ----
migrateLegacySaveIfNeeded()

// Start in region (0,0) unless a save later restores something else.
setWorldGenOffset(0, 0)

const world = new VoxelWorld({ storageKey: editsKeyForSlotRegion(currentSlot, 0, 0) })
world.generate()

/** @type {{x:number,y:number,z:number,t:number}[]} */
let edits = world.loadEdits()

const { texture: atlasTexture, uvFor } = createAtlasTexture({ tileSize: 128 })
atlasTexture.anisotropy = renderer.capabilities.getMaxAnisotropy()

const SELECTABLE_TYPES = [
  BLOCK.Grass,
  BLOCK.Dirt,
  BLOCK.Stone,
  BLOCK.Wood,
  BLOCK.Leaves,
  BLOCK.Sand,
  BLOCK.Brick,
  BLOCK.Rose,
]

const blockIconCache = new Map()
const makeIconFromAtlas = (blockType) => {
  const atlasCanvas = atlasTexture?.image
  if (!atlasCanvas) return null

  let uv
  try {
    uv = uvFor(blockType, 'top')
  } catch {
    return null
  }
  if (!uv || uv.length !== 4) return null

  const u0 = uv[0]
  const v0 = uv[1]
  const u1 = uv[2]
  const v1 = uv[3]
  const uMin = Math.min(u0, u1)
  const vMin = Math.min(v0, v1)
  const uMax = Math.max(u0, u1)
  const vMax = Math.max(v0, v1)

  const sx = Math.floor(uMin * atlasCanvas.width)
  const sy = Math.floor(vMin * atlasCanvas.height)
  const sw = Math.max(1, Math.floor((uMax - uMin) * atlasCanvas.width))
  const sh = Math.max(1, Math.floor((vMax - vMin) * atlasCanvas.height))

  const icon = document.createElement('canvas')
  icon.width = 32
  icon.height = 32
  const ctx = icon.getContext('2d')
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(atlasCanvas, sx, sy, sw, sh, 0, 0, 32, 32)
  return icon.toDataURL('image/png')
}

const getBlockIconDataUrl = (blockType) => {
  if (blockIconCache.has(blockType)) return blockIconCache.get(blockType)

  let url = null
  if (blockType === BLOCK.Rose) {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
        <rect x="1" y="1" width="30" height="30" rx="8" fill="#1b5e20"/>
        <circle cx="16" cy="14" r="8" fill="#c62828"/>
        <circle cx="13" cy="12" r="3" fill="#ff6f60" opacity="0.75"/>
        <rect x="15" y="18" width="2" height="10" rx="1" fill="#2e7d32"/>
      </svg>
    `.trim()
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  } else {
    url = makeIconFromAtlas(blockType)
  }

  blockIconCache.set(blockType, url)
  return url
}

const chunkMaterial = new THREE.MeshStandardMaterial({
  map: atlasTexture,
  vertexColors: true,
  roughness: 0.92,
  metalness: 0.0,
})
chunkMaterial.envMapIntensity = 0.25

const waterMaterial = new THREE.MeshStandardMaterial({
  map: atlasTexture,
  vertexColors: true,
  roughness: 0.12,
  metalness: 0.0,
  transparent: true,
  opacity: 0.72,
  depthWrite: false,
})
waterMaterial.envMapIntensity = 0.18

// ---- Mobs ----
const mobs = new MobSystem({ world, scene })

// ---- Items ----
const items = new ItemSystem({ world, scene })

// ---- Animal Chess (minigame) ----
const chess = new AnimalChess({ scene })

// ---- Plants (roses) ----
const plants = new PlantSystem({ world, scene })

/** @type {Map<string, THREE.Mesh>} */
const chunkMeshes = new Map()

/** @type {Map<string, THREE.Mesh>} */
const chunkWaterMeshes = new Map()

const chunkCounts = {
  x: Math.ceil(WORLD.sizeX / CHUNK.size),
  y: Math.ceil(WORLD.sizeY / CHUNK.size),
  z: Math.ceil(WORLD.sizeZ / CHUNK.size),
}

const rebuildChunk = (cx, cy, cz) => {
  if (cx < 0 || cy < 0 || cz < 0 || cx >= chunkCounts.x || cy >= chunkCounts.y || cz >= chunkCounts.z) return
  const key = chunkKey(cx, cy, cz)
  const { solid: solidGeom, water: waterGeom } = buildChunkGeometries(world, cx, cy, cz, uvFor)

  // Solids
  {
    const hasVerts = solidGeom.getAttribute('position').count > 0
    const existing = chunkMeshes.get(key)
    if (!hasVerts) {
      solidGeom.dispose()
      if (existing) {
        scene.remove(existing)
        existing.geometry.dispose()
        chunkMeshes.delete(key)
      }
    } else if (existing) {
      existing.geometry.dispose()
      existing.geometry = solidGeom
    } else {
      const mesh = new THREE.Mesh(solidGeom, chunkMaterial)
      mesh.castShadow = true
      mesh.receiveShadow = true
      chunkMeshes.set(key, mesh)
      scene.add(mesh)
    }
  }

  // Water
  {
    const hasVerts = waterGeom.getAttribute('position').count > 0
    const existing = chunkWaterMeshes.get(key)
    if (!hasVerts) {
      waterGeom.dispose()
      if (existing) {
        scene.remove(existing)
        existing.geometry.dispose()
        chunkWaterMeshes.delete(key)
      }
    } else if (existing) {
      existing.geometry.dispose()
      existing.geometry = waterGeom
    } else {
      const mesh = new THREE.Mesh(waterGeom, waterMaterial)
      mesh.castShadow = false
      mesh.receiveShadow = false
      mesh.renderOrder = 2
      chunkWaterMeshes.set(key, mesh)
      scene.add(mesh)
    }
  }
}

const rebuildAllChunks = () => {
  for (const mesh of chunkMeshes.values()) {
    scene.remove(mesh)
    mesh.geometry.dispose()
  }
  chunkMeshes.clear()

  for (const mesh of chunkWaterMeshes.values()) {
    scene.remove(mesh)
    mesh.geometry.dispose()
  }
  chunkWaterMeshes.clear()

  for (let cx = 0; cx < chunkCounts.x; cx++) {
    for (let cy = 0; cy < chunkCounts.y; cy++) {
      for (let cz = 0; cz < chunkCounts.z; cz++) {
        rebuildChunk(cx, cy, cz)
      }
    }
  }
}

const touchedChunksForBlock = (x, y, z) => {
  const cx = chunkCoord(x)
  const cy = chunkCoord(y)
  const cz = chunkCoord(z)
  const keys = new Set([chunkKey(cx, cy, cz)])

  const lx = x - cx * CHUNK.size
  const ly = y - cy * CHUNK.size
  const lz = z - cz * CHUNK.size

  if (lx === 0) keys.add(chunkKey(cx - 1, cy, cz))
  if (lx === CHUNK.size - 1) keys.add(chunkKey(cx + 1, cy, cz))
  if (ly === 0) keys.add(chunkKey(cx, cy - 1, cz))
  if (ly === CHUNK.size - 1) keys.add(chunkKey(cx, cy + 1, cz))
  if (lz === 0) keys.add(chunkKey(cx, cy, cz - 1))
  if (lz === CHUNK.size - 1) keys.add(chunkKey(cx, cy, cz + 1))

  return Array.from(keys)
}

// Selection outline
const selection = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02)),
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 })
)
selection.visible = false
scene.add(selection)

// ---- Gameplay state ----
let selectedType = BLOCK.Grass
const raycaster = new THREE.Raycaster()
const center = new THREE.Vector2(0, 0)
/** @type {{ x: number, y: number, z: number, normal: THREE.Vector3 } | null} */
let hovered = null

// Fall damage tracking (survival only)
let fallPeakY = 0

// Tornado interaction: being grabbed + escaping
let tornadoGrabbed = false
let tornadoEscapeHeld = 0
let tornadoEscapeToastT = 0
let tornadoImmunityT = 0

// ---- Village state (spawned via L) ----
const VILLAGE = {
  active: false,
  center: new THREE.Vector3(),
  radius: 22,
}

let villageHadHostiles = false
let villageMonsterAlarmCooldown = 0
let playerWasNearVillageForAlarm = false

const clearVillageState = () => {
  VILLAGE.active = false
  VILLAGE.center.set(0, 0, 0)
  VILLAGE.radius = 22
  villageHadHostiles = false
  villageMonsterAlarmCooldown = 0
  playerWasNearVillageForAlarm = false
}

// ---- Natural disasters (random 60s events) ----
const DISASTER = {
  active: false,
  type: /** @type {null | 'earthquake' | 'meteor' | 'flood' | 'tsunami' | 'tornado'} */ (null),
  remaining: 0,
  // Time until the next disaster (counts down only while playing).
  // Keep this fairly short so the feature is noticeable.
  nextIn: randRange(20, 55),
  fxTimer: 0,
  toastTimer: 0,
  // Camera shake offset applied each frame.
  shake: new THREE.Vector3(),
  shakeTarget: new THREE.Vector3(),
  // Meteor FX
  meteors: /** @type {{ mesh: THREE.Mesh, vel: THREE.Vector3, impactY: number, radius: number }[]} */ ([]),
  meteorSpawnTimer: 0,
  // Water disasters (track placed cells so we can clean up)
  waterPlaced: new Set(),
  // Global water rise (for fast world-covering flood/tsunami)
  waterGlobalActive: false,
  waterLevel: -999,
  waterTarget: -999,
  waterRiseK: 0,
  waterMesh: /** @type {THREE.Mesh | null} */ (null),
  // Tsunami config
  tsunami: /** @type {null | { origin: THREE.Vector3, dir: THREE.Vector3, perp: THREE.Vector3, front: number }} */ (null),
  // Tornado FX
  tornado: /** @type {null | { center: THREE.Vector3, drift: THREE.Vector3, target: THREE.Vector3, retarget: number, speed: number, debris: THREE.Mesh[] }} */ (null),
  tornadoChunks: /** @type {{mesh:THREE.Mesh, vel:THREE.Vector3, ttl:number}[]} */ ([]),
  tornadoSuckTimer: 0,
}

let disasterAlarmTimer = 0
let alarmAudioCtx = null
/** @type {null | { osc: OscillatorNode, lfo: OscillatorNode, lfoGain: GainNode, gain: GainNode }} */
let alarmNodes = null

const stopDisasterAlarmSound = () => {
  if (!alarmNodes) return
  try {
    const ctx = alarmAudioCtx
    if (ctx) {
      const t0 = ctx.currentTime
      alarmNodes.gain.gain.cancelScheduledValues(t0)
      alarmNodes.gain.gain.setValueAtTime(alarmNodes.gain.gain.value, t0)
      alarmNodes.gain.gain.setTargetAtTime(0.0001, t0, 0.015)
      alarmNodes.osc.stop(t0 + 0.08)
      alarmNodes.lfo.stop(t0 + 0.08)
    }
  } catch {
    // ignore
  }
  alarmNodes = null
}

const playDisasterAlarmSound = (ms = 5000) => {
  stopDisasterAlarmSound()
  try {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext
    if (!AudioContextCtor) return
    alarmAudioCtx = alarmAudioCtx || new AudioContextCtor()
    const ctx = alarmAudioCtx
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})

    const gain = ctx.createGain()
    gain.gain.value = 0.0001
    gain.connect(ctx.destination)

    // Main tone
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.value = 520

    // LFO to sweep frequency for a siren feel
    const lfo = ctx.createOscillator()
    lfo.type = 'sine'
    lfo.frequency.value = 1.6
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 320
    lfo.connect(lfoGain)
    lfoGain.connect(osc.frequency)

    osc.connect(gain)

    const now = ctx.currentTime
    // Fast attack so it feels like an alarm
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(0.08, now + 0.04)

    lfo.start(now)
    osc.start(now)

    alarmNodes = { osc, lfo, lfoGain, gain }

    const stopAt = now + Math.max(0.25, Number(ms) || 0) / 1000
    gain.gain.setTargetAtTime(0.0001, stopAt - 0.06, 0.02)
    osc.stop(stopAt)
    lfo.stop(stopAt)
  } catch {
    // ignore (autoplay restrictions, etc)
  }
}

const disasterNiceName = (t) => (
  t === 'earthquake'
    ? 'Earthquake'
    : t === 'meteor'
      ? 'Meteor Shower'
      : t === 'flood'
        ? 'Flood'
        : t === 'tsunami'
          ? 'Tsunami'
          : t === 'tornado'
            ? 'Tornado'
            : 'Disaster'
)

const waterKey = (x, y, z) => `${x},${y},${z}`

const ensureGlobalWaterMesh = () => {
  if (DISASTER.waterMesh) return DISASTER.waterMesh

  const geo = new THREE.PlaneGeometry(WORLD.sizeX * 2.2, WORLD.sizeZ * 2.2, 1, 1)
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1e88e5,
    transparent: true,
    opacity: 0.42,
    roughness: 0.15,
    metalness: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const m = new THREE.Mesh(geo, mat)
  m.rotation.x = -Math.PI / 2
  m.frustumCulled = false
  m.renderOrder = 6
  disasterFxGroup.add(m)
  DISASTER.waterMesh = m
  return m
}

const setGlobalWater = ({ active, targetLevel = -999, riseK = 0 } = {}) => {
  if (!active) {
    DISASTER.waterGlobalActive = false
    DISASTER.waterTarget = -999
    DISASTER.waterRiseK = 0
    DISASTER.waterLevel = -999
    if (DISASTER.waterMesh) {
      disasterFxGroup.remove(DISASTER.waterMesh)
      DISASTER.waterMesh = null
    }
    return
  }

  DISASTER.waterGlobalActive = true
  DISASTER.waterTarget = Number(targetLevel)
  DISASTER.waterRiseK = Number(riseK)
  if (!Number.isFinite(DISASTER.waterLevel) || DISASTER.waterLevel < -500) {
    // Start below ground so it looks like it floods upward.
    DISASTER.waterLevel = -10
  }
  ensureGlobalWaterMesh()
}

const updateGlobalWater = (dt) => {
  if (!DISASTER.waterGlobalActive) return
  const k = 1 - Math.exp(-dt * Math.max(0.001, DISASTER.waterRiseK || 0))
  DISASTER.waterLevel = DISASTER.waterLevel + (DISASTER.waterTarget - DISASTER.waterLevel) * k

  const m = DISASTER.waterMesh || ensureGlobalWaterMesh()
  // Keep centered since the world wraps.
  m.position.set(playerPos.x, DISASTER.waterLevel, playerPos.z)
}

const getDisasterWaterLevel = () => (DISASTER.waterGlobalActive ? DISASTER.waterLevel : null)

const updateTornadoChunks = (dt) => {
  if (!DISASTER.tornadoChunks.length) return
  for (let i = DISASTER.tornadoChunks.length - 1; i >= 0; i--) {
    const c = DISASTER.tornadoChunks[i]
    c.ttl -= dt
    c.vel.y -= 10 * dt
    c.mesh.position.addScaledVector(c.vel, dt)
    c.mesh.rotation.x += dt * 6
    c.mesh.rotation.y += dt * 5
    if (c.ttl <= 0) {
      disasterFxGroup.remove(c.mesh)
      DISASTER.tornadoChunks.splice(i, 1)
    }
  }
}

const cleanupPlacedWater = () => {
  if (!DISASTER.waterPlaced.size) return
  /** @type {{x:number,y:number,z:number,t:number}[]} */
  const out = []
  for (const k of DISASTER.waterPlaced) {
    const [xs, ys, zs] = String(k).split(',')
    const x = Number(xs)
    const y = Number(ys)
    const z = Number(zs)
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue
    if (!inBounds(x, y, z)) continue
    if (world.get(x, y, z) === BLOCK.Water) out.push({ x, y, z, t: 0 })
  }
  DISASTER.waterPlaced.clear()
  if (out.length) applyEdits(out, { fromNetwork: false, rebuild: true })
}

const cleanupTornadoFx = () => {
  const t = DISASTER.tornado
  if (!t) return
  for (const m of t.debris) disasterFxGroup.remove(m)
  DISASTER.tornado = null
}

const cleanupTsunami = () => {
  DISASTER.tsunami = null
}

const triggerDisasterAlarm = (type) => {
  // Visual
  if (disasterAlarmEl) {
    disasterAlarmEl.textContent = `ALARM: ${disasterNiceName(type)}`
    disasterAlarmEl.classList.remove('hidden')
    if (disasterAlarmTimer) window.clearTimeout(disasterAlarmTimer)
    disasterAlarmTimer = window.setTimeout(() => {
      disasterAlarmEl.classList.add('hidden')
      disasterAlarmTimer = 0
    }, 5000)
  }

  // Sound (5 seconds)
  playDisasterAlarmSound(5000)
}

const triggerVillageMonsterAlarm = () => {
  if (disasterAlarmEl) {
    disasterAlarmEl.textContent = 'ALARM: Monsters in the village'
    disasterAlarmEl.classList.remove('hidden')
    if (disasterAlarmTimer) window.clearTimeout(disasterAlarmTimer)
    disasterAlarmTimer = window.setTimeout(() => {
      disasterAlarmEl.classList.add('hidden')
      disasterAlarmTimer = 0
    }, 5000)
  }
  playDisasterAlarmSound(5000)
}

const updateVillageMonsterAlarm = (dt) => {
  if (!gameRunning || !VILLAGE.active) {
    villageHadHostiles = false
    playerWasNearVillageForAlarm = false
    return
  }

  villageMonsterAlarmCooldown = Math.max(0, villageMonsterAlarmCooldown - dt)

  const hostiles = typeof mobs?.countHostilesNear === 'function'
    ? mobs.countHostilesNear(VILLAGE.center, VILLAGE.radius)
    : 0
  const has = hostiles > 0

  const playerNear = playerPos.distanceTo(VILLAGE.center) <= VILLAGE.radius + 40

  // Trigger when monsters arrive OR when the player comes near an already-attacked village.
  if (has && playerNear && villageMonsterAlarmCooldown <= 0 && (!villageHadHostiles || !playerWasNearVillageForAlarm)) {
    triggerVillageMonsterAlarm()
    villageMonsterAlarmCooldown = 5.2
  }

  villageHadHostiles = has
  playerWasNearVillageForAlarm = playerNear
}

const endDisaster = () => {
  if (!DISASTER.active) return

  const lastType = DISASTER.type

  DISASTER.active = false
  DISASTER.type = null
  DISASTER.remaining = 0
  DISASTER.fxTimer = 0
  DISASTER.toastTimer = 0
  DISASTER.meteorSpawnTimer = 0
  DISASTER.shake.set(0, 0, 0)
  DISASTER.shakeTarget.set(0, 0, 0)
  DISASTER.nextIn = randRange(35, 95)

  // Clean up any temporary artifacts.
  if (lastType === 'flood' || lastType === 'tsunami') cleanupPlacedWater()
  if (lastType === 'tsunami') cleanupTsunami()
  if (lastType === 'tornado') {
    cleanupTornadoFx()
    tornadoGrabbed = false
    tornadoEscapeHeld = 0
    tornadoEscapeToastT = 0
  }
  if (lastType === 'flood' || lastType === 'tsunami') setGlobalWater({ active: false })

  showStatusToast('Natural disaster ended', 1800)
}

const startDisaster = (type) => {
  DISASTER.active = true
  DISASTER.type = type
  DISASTER.remaining = 60
  DISASTER.fxTimer = 0
  DISASTER.toastTimer = 0
  DISASTER.meteorSpawnTimer = 0
  DISASTER.tornadoSuckTimer = 0
  DISASTER.shake.set(0, 0, 0)
  DISASTER.shakeTarget.set(0, 0, 0)

  triggerDisasterAlarm(type)

  // Per-type init
  if (type === 'tsunami') {
    // Wave comes from the sea (ocean side) and moves inland (+Z).
    // Keep origin aligned to the player's X so it feels like it targets the coast you're on.
    const dir = new THREE.Vector3(0, 0, 1)
    const perp = new THREE.Vector3(-dir.z, 0, dir.x)
    const ox = wrapFloat(playerPos.x, WORLD.sizeX)
    const oz = Math.max(2, OCEAN_Z_END - 10)
    const origin = new THREE.Vector3(ox, 0, oz)
    DISASTER.tsunami = { origin, dir, perp, front: 0 }
  }
  if (type === 'tornado') {
    // Spawn near the player so you can see it, but it will roam randomly and NOT follow you.
    const sx = clamp(playerPos.x + randRange(-38, 38), 2, WORLD.sizeX - 3)
    const sz = clamp(playerPos.z + randRange(-38, 38), 2, WORLD.sizeZ - 3)
    const cx = worldToCell(sx)
    const cz = worldToCell(sz)
    const ySurf = findSurfaceY(cx, cz, WORLD.sizeY - 2)
    const sy = (ySurf == null ? worldToCell(playerPos.y) : ySurf) + 1.2

    const target = new THREE.Vector3(
      clamp(sx + randRange(-70, 70), 2, WORLD.sizeX - 3),
      sy,
      clamp(sz + randRange(-70, 70), 2, WORLD.sizeZ - 3)
    )

    DISASTER.tornado = {
      center: new THREE.Vector3(sx, sy, sz),
      drift: new THREE.Vector3(randRange(-1, 1), 0, randRange(-1, 1)).normalize().multiplyScalar(0.35),
      target,
      retarget: randRange(2.5, 6.0),
      speed: 8.5,
      debris: [],
    }
  }

  if (type === 'flood') {
    // Cover the world in a few seconds.
    setGlobalWater({ active: true, targetLevel: WORLD.sizeY - 2, riseK: 2.2 })
  }
  if (type === 'tsunami') {
    // Visual water plane rises to just above sea level (the actual wave is block-based).
    setGlobalWater({ active: true, targetLevel: WATER_LEVEL + 3.5, riseK: 5.0 })
  }

  showStatusToast(`Natural disaster: ${disasterNiceName(type)} (60s)`, 2800)
}

const pickDisasterType = () => {
  const r = Math.random()
  // Mix of “visual” and “world-editing” disasters.
  if (r < 0.22) return 'earthquake'
  if (r < 0.42) return 'meteor'
  if (r < 0.62) return 'tornado'
  if (r < 0.80) return 'flood'
  return 'tsunami'
}

const findSurfaceY = (x, z, yStart) => {
  const yy0 = clamp(Math.floor(yStart), 2, WORLD.sizeY - 3)
  for (let y = yy0; y >= 2; y--) {
    if (!inBounds(x, y, z)) continue
    if (isSolid(x, y, z) && !isSolid(x, y + 1, z)) return y
  }
  return null
}

const placeWaterEdits = (editsOut) => {
  if (!editsOut?.length) return
  if (DISASTER.waterPlaced.size > 7000) return
  // Dedup edits within this batch and avoid overriding solids.
  const dedup = new Map()
  for (const e of editsOut) {
    if (!e) continue
    const { x, y, z } = e
    if (!inBounds(x, y, z)) continue
    if (world.get(x, y, z) !== 0) continue
    const k = waterKey(x, y, z)
    dedup.set(k, { x, y, z, t: BLOCK.Water })
  }
  const out = Array.from(dedup.values())
  if (!out.length) return
  for (const e of out) DISASTER.waterPlaced.add(waterKey(e.x, e.y, e.z))
  applyEdits(out, { fromNetwork: false, rebuild: true })
}

const spawnMeteorFx = (x, z) => {
  // Find impact Y by scanning down for first solid block.
  const cx = clamp(worldToCell(x), 1, WORLD.sizeX - 2)
  const cz = clamp(worldToCell(z), 1, WORLD.sizeZ - 2)
  let hitY = 1
  for (let y = WORLD.sizeY - 2; y >= 1; y--) {
    if (isSolid(cx, y, cz)) {
      hitY = y + 1
      break
    }
  }

  // Spawn meteor above the world so it looks like it falls from the sky.
  const startY = WORLD.sizeY - 2
  const geo = spawnMeteorFx._geo || (spawnMeteorFx._geo = new THREE.SphereGeometry(0.22, 10, 10))
  const mat = spawnMeteorFx._mat || (spawnMeteorFx._mat = new THREE.MeshStandardMaterial({
    color: 0xff7a18,
    emissive: 0xff3b00,
    emissiveIntensity: 1.35,
    roughness: 0.35,
    metalness: 0.05,
  }))
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(cx + 0.5, startY, cz + 0.5)
  mesh.castShadow = false
  mesh.receiveShadow = false
  disasterFxGroup.add(mesh)

  const vel = new THREE.Vector3(randRange(-2.0, 2.0), -randRange(22, 34), randRange(-2.0, 2.0))
  const radius = randRange(3.2, 5.2)
  DISASTER.meteors.push({ mesh, vel, impactY: hitY + 0.1, radius })
}

const updateMeteors = (dt) => {
  if (!DISASTER.meteors.length) return
  for (let i = DISASTER.meteors.length - 1; i >= 0; i--) {
    const m = DISASTER.meteors[i]
    m.mesh.position.addScaledVector(m.vel, dt)
    m.mesh.rotation.x += dt * 6
    m.mesh.rotation.y += dt * 4

    if (m.mesh.position.y <= m.impactY) {
      // Impact crater (uses the same edit pipeline as creepers).
      carveCreeperCrater(m.mesh.position, m.radius)

      // Quick flash.
      const flash = new THREE.PointLight(0xffb36a, 6.5, 26, 2)
      flash.position.copy(m.mesh.position)
      disasterFxGroup.add(flash)
      // Fade flash out.
      if (!updateMeteors._flashes) updateMeteors._flashes = []
      updateMeteors._flashes.push({ light: flash, ttl: 0.35 })

      disasterFxGroup.remove(m.mesh)
      // geometry/material are shared; do not dispose.
      DISASTER.meteors.splice(i, 1)
    }
  }

  const flashes = updateMeteors._flashes
  if (flashes?.length) {
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i]
      f.ttl -= dt
      f.light.intensity = Math.max(0, f.light.intensity * 0.82)
      if (f.ttl <= 0) {
        disasterFxGroup.remove(f.light)
        flashes.splice(i, 1)
      }
    }
  }
}

const quakeMakeFissure = () => {
  // Small random crack near the player. Keep it light to avoid wrecking worlds.
  const baseX = worldToCell(playerPos.x)
  const baseY = worldToCell(playerPos.y)
  const baseZ = worldToCell(playerPos.z)
  const startX = clamp(baseX + Math.floor(randRange(-8, 9)), 2, WORLD.sizeX - 3)
  const startZ = clamp(baseZ + Math.floor(randRange(-8, 9)), 2, WORLD.sizeZ - 3)
  const len = Math.floor(randRange(4, 9))
  const dir = Math.random() < 0.5 ? { x: 1, z: 0 } : { x: 0, z: 1 }

  /** @type {{x:number,y:number,z:number,t:number}[]} */
  const out = []
  for (let i = 0; i < len; i++) {
    const x = startX + dir.x * i
    const z = startZ + dir.z * i

    // Find surface around player's approximate height (scan down a bit).
    let yHit = null
    for (let y = clamp(baseY + 18, 1, WORLD.sizeY - 2); y >= clamp(baseY - 18, 1, WORLD.sizeY - 2); y--) {
      if (!inBounds(x, y, z)) continue
      if (isSolid(x, y, z) && !isSolid(x, y + 1, z)) {
        yHit = y
        break
      }
    }
    if (yHit == null) continue

    // Pop 1-2 blocks to create a little crack.
    out.push({ x, y: yHit, z, t: 0 })
    if (Math.random() < 0.35) out.push({ x, y: yHit - 1, z, t: 0 })
  }
  if (out.length) applyEdits(out, { fromNetwork: false, rebuild: true })
}

const updateNaturalDisasters = (dt) => {
  // Always update existing meteor particles so impacts finish.
  updateMeteors(dt)
  updateTornadoChunks(dt)
  updateGlobalWater(dt)

  if (!gameRunning || playerDead) return

  if (!DISASTER.active) {
    DISASTER.nextIn -= dt
    if (DISASTER.nextIn <= 0) startDisaster(pickDisasterType())
    return
  }

  DISASTER.remaining -= dt
  if (DISASTER.remaining <= 0) {
    endDisaster()
    return
  }

  // Periodic “still happening” toast.
  DISASTER.toastTimer -= dt
  if (DISASTER.toastTimer <= 0) {
    DISASTER.toastTimer = 6.0
    showStatusToast(`${disasterNiceName(DISASTER.type)}: ${Math.ceil(DISASTER.remaining)}s`, 1400)
  }

  if (DISASTER.type === 'earthquake') {
    // Camera shake
    const strength = 0.06 + 0.08 * (0.5 + 0.5 * Math.sin(performance.now() * 0.02))
    DISASTER.shakeTarget.set(
      randRange(-strength, strength),
      randRange(-strength * 0.55, strength * 0.55),
      randRange(-strength, strength)
    )
    const k = 1 - Math.exp(-dt * 22)
    DISASTER.shake.lerp(DISASTER.shakeTarget, k)

    // Occasional small fissures near player
    DISASTER.fxTimer -= dt
    if (DISASTER.fxTimer <= 0) {
      DISASTER.fxTimer = randRange(1.2, 2.4)
      if (controls.isLocked) quakeMakeFissure()
    }

    // No meteor spawns during quake.
    DISASTER.meteorSpawnTimer = 0
  } else if (DISASTER.type === 'meteor') {
    // No shake during meteor shower.
    const k = 1 - Math.exp(-dt * 18)
    DISASTER.shake.lerp(DISASTER.shakeTarget.set(0, 0, 0), k)

    DISASTER.meteorSpawnTimer -= dt
    if (DISASTER.meteorSpawnTimer <= 0) {
      DISASTER.meteorSpawnTimer = randRange(1.3, 2.6)
      const ox = randRange(-18, 18)
      const oz = randRange(-18, 18)
      spawnMeteorFx(playerPos.x + ox, playerPos.z + oz)
    }
  } else if (DISASTER.type === 'flood') {
    // Global water rise covers the world in a few seconds.
    const k = 1 - Math.exp(-dt * 14)
    DISASTER.shake.lerp(DISASTER.shakeTarget.set(0, 0, 0), k)
  } else if (DISASTER.type === 'tsunami') {
    // Tsunami wave: move a water front inland and place temporary water blocks.
    const k = 1 - Math.exp(-dt * 14)
    DISASTER.shake.lerp(DISASTER.shakeTarget.set(0, 0, 0), k)

    const t = DISASTER.tsunami
    if (!t) return

    // Advance front continuously; place water in short bursts.
    const waveSpeed = 10.5 // blocks/sec
    t.front += waveSpeed * dt

    DISASTER.fxTimer -= dt
    if (DISASTER.fxTimer <= 0) {
      DISASTER.fxTimer = 0.18

      const halfWidth = 18
      const thickness = 7
      const waveHeight = 5

      /** @type {{x:number,y:number,z:number,t:number}[]} */
      const out = []

      for (let p = -halfWidth; p <= halfWidth; p += 2) {
        for (let back = 0; back < thickness; back++) {
          const d = t.front - back
          const fx = t.origin.x + t.dir.x * d + t.perp.x * p
          const fz = t.origin.z + t.dir.z * d + t.perp.z * p
          const x = wrapInt(Math.round(fx), WORLD.sizeX)
          const z = wrapInt(Math.round(fz), WORLD.sizeZ)

          const ySurf = findSurfaceY(x, z, WORLD.sizeY - 2)
          if (ySurf == null) continue

          const y0 = ySurf + 1
          const y1 = Math.min(WORLD.sizeY - 2, y0 + waveHeight)
          for (let y = y0; y <= y1; y++) {
            // PlaceWaterEdits will ignore non-air; we still prefilter a bit.
            if (world.get(x, y, z) === 0) out.push({ x, y, z, t: BLOCK.Water })
          }
        }
      }

      placeWaterEdits(out)
    }
  } else if (DISASTER.type === 'tornado') {
    // Wind column that shoves the player and spawns swirling debris.
    const t = DISASTER.tornado
    if (!t) return

    // Roam randomly: pick targets and move toward them. Does NOT follow player.
    t.retarget -= dt
    const dxT = t.target.x - t.center.x
    const dzT = t.target.z - t.center.z
    const dT = Math.hypot(dxT, dzT)
    if (t.retarget <= 0 || dT < 5.0) {
      t.retarget = randRange(2.5, 6.0)
      const nx = clamp(t.center.x + randRange(-85, 85), 2, WORLD.sizeX - 3)
      const nz = clamp(t.center.z + randRange(-85, 85), 2, WORLD.sizeZ - 3)
      const ccx = worldToCell(nx)
      const ccz = worldToCell(nz)
      const ySurf = findSurfaceY(ccx, ccz, WORLD.sizeY - 2)
      t.target.set(nx, (ySurf == null ? worldToCell(playerPos.y) : ySurf) + 1.2, nz)
    }

    // Move toward target (XZ) + small drift.
    {
      const dx = t.target.x - t.center.x
      const dz = t.target.z - t.center.z
      const dist = Math.hypot(dx, dz)
      if (dist > 1e-3) {
        t.center.x += (dx / dist) * t.speed * dt
        t.center.z += (dz / dist) * t.speed * dt
      }
      t.center.addScaledVector(t.drift, dt)
      t.center.x = wrapFloat(t.center.x, WORLD.sizeX)
      t.center.z = wrapFloat(t.center.z, WORLD.sizeZ)
      // Keep Y near terrain at current position.
      const cx = clamp(worldToCell(t.center.x), 2, WORLD.sizeX - 3)
      const cz = clamp(worldToCell(t.center.z), 2, WORLD.sizeZ - 3)
      const ySurf = findSurfaceY(cx, cz, WORLD.sizeY - 2)
      if (ySurf != null) t.center.y += ((ySurf + 1.2) - t.center.y) * (1 - Math.exp(-dt * 3.5))
    }

    // Moderate shake
    const strength = 0.03
    DISASTER.shakeTarget.set(randRange(-strength, strength), randRange(-strength, strength) * 0.45, randRange(-strength, strength))
    const kk = 1 - Math.exp(-dt * 18)
    DISASTER.shake.lerp(DISASTER.shakeTarget, kk)

    // Create debris meshes once.
    if (!t.debris.length) {
      const geo = new THREE.BoxGeometry(0.12, 0.12, 0.12)
      const mat = new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 1.0, metalness: 0.0 })
      for (let i = 0; i < 60; i++) {
        const m = new THREE.Mesh(geo, mat)
        m.castShadow = false
        m.receiveShadow = false
        m.userData = { a: Math.random() * Math.PI * 2, r: randRange(0.8, 6.5), h: randRange(0.5, 9.5), s: randRange(3.5, 8.0) }
        disasterFxGroup.add(m)
        t.debris.push(m)
      }
    }

    // Update debris swirl
    for (const m of t.debris) {
      const ud = m.userData || {}
      ud.a = (ud.a ?? 0) + dt * (ud.s ?? 5)
      const rr = ud.r ?? 3
      const hh = ud.h ?? 4
      m.position.set(
        t.center.x + Math.cos(ud.a) * rr,
        t.center.y + hh + Math.sin(ud.a * 0.7) * 0.35,
        t.center.z + Math.sin(ud.a) * rr
      )
      m.rotation.y += dt * 6
    }

    // Suck up everything on the way: pull mobs/items and rip blocks upward.
    const pullR = 12
    const pullR2 = pullR * pullR

    // Items
    if (items?.items?.length) {
      for (const it of items.items) {
        const dx = it.pos.x - t.center.x
        const dz = it.pos.z - t.center.z
        const d2 = dx * dx + dz * dz
        if (d2 > pullR2) continue
        const dist = Math.sqrt(Math.max(1e-6, d2))
        const pull = 1 - dist / pullR
        const tangX = -dz / dist
        const tangZ = dx / dist
        it.vel.x += (tangX * 16 * pull - dx * 1.8 * pull) * dt
        it.vel.z += (tangZ * 16 * pull - dz * 1.8 * pull) * dt
        it.vel.y += 16.0 * pull * dt
      }
    }

    // Mobs
    if (mobs?.mobs?.length) {
      for (const mm of mobs.mobs) {
        const dx = mm.pos.x - t.center.x
        const dz = mm.pos.z - t.center.z
        const d2 = dx * dx + dz * dz
        if (d2 > pullR2) continue
        const dist = Math.sqrt(Math.max(1e-6, d2))
        const pull = 1 - dist / pullR
        const tangX = -dz / dist
        const tangZ = dx / dist
        mm.vel.x += (tangX * 14 * pull - dx * 1.4 * pull) * dt
        mm.vel.z += (tangZ * 14 * pull - dz * 1.4 * pull) * dt
        mm.vel.y += 14.0 * pull * dt
      }
    }

    // Rip blocks up along the tornado path.
    DISASTER.tornadoSuckTimer -= dt
    if (DISASTER.tornadoSuckTimer <= 0) {
      DISASTER.tornadoSuckTimer = 0.18
      const cx = clamp(worldToCell(t.center.x), 3, WORLD.sizeX - 4)
      const cz = clamp(worldToCell(t.center.z), 3, WORLD.sizeZ - 4)
      const yStart = WORLD.sizeY - 2

      /** @type {{x:number,y:number,z:number,t:number}[]} */
      const out = []

      const radius = 6
      const samples = 26
      const chunkGeo = updateNaturalDisasters._chunkGeo || (updateNaturalDisasters._chunkGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18))
      const chunkMat = updateNaturalDisasters._chunkMat || (updateNaturalDisasters._chunkMat = new THREE.MeshStandardMaterial({ color: 0x7a7a7a, roughness: 0.95 }))

      for (let i = 0; i < samples; i++) {
        const a = Math.random() * Math.PI * 2
        const r = Math.sqrt(Math.random()) * radius
        const x = clamp(cx + Math.round(Math.cos(a) * r), 2, WORLD.sizeX - 3)
        const z = clamp(cz + Math.round(Math.sin(a) * r), 2, WORLD.sizeZ - 3)
        const ySurf = findSurfaceY(x, z, yStart)
        if (ySurf == null) continue

        const pullUp = 1 + Math.floor(Math.random() * 3)
        for (let k = 0; k < pullUp; k++) {
          const y = ySurf - k
          if (!inBounds(x, y, z)) continue
          const t0 = world.get(x, y, z)
          if (t0 === 0) continue
          out.push({ x, y, z, t: 0 })

          const mesh = new THREE.Mesh(chunkGeo, chunkMat)
          mesh.castShadow = false
          mesh.receiveShadow = false
          mesh.position.set(x + 0.5, y + 0.5, z + 0.5)
          disasterFxGroup.add(mesh)
          const vel = new THREE.Vector3(
            randRange(-2.5, 2.5),
            randRange(10, 18),
            randRange(-2.5, 2.5)
          )
          DISASTER.tornadoChunks.push({ mesh, vel, ttl: randRange(0.7, 1.2) })
        }
      }

      if (out.length) applyEdits(out, { fromNetwork: false, rebuild: true })
    }

    // Apply wind force to player when close.
    if (controls.isLocked) {
      const dx = playerPos.x - t.center.x
      const dz = playerPos.z - t.center.z
      const dist = Math.hypot(dx, dz)

      const affectR = 10.5
      const grabR = 2.5

      // Touching the tornado grabs you (unless recently escaped).
      if (!tornadoGrabbed && tornadoImmunityT <= 0 && dist <= grabR) {
        tornadoGrabbed = true
        tornadoEscapeHeld = 0
        tornadoEscapeToastT = 0
        showStatusToast('Tornado! Get to the top and hold 1 for 10s to escape', 2200)
      }

      // If grabbed, you rise with the tornado.
      const active = tornadoGrabbed ? Math.max(affectR, 14.0) : affectR
      if (dist < active) {
        const pull = (1 - dist / active)
        const tangX = -dz / (dist + 1e-3)
        const tangZ = dx / (dist + 1e-3)

        const swirl = tornadoGrabbed ? 26 : 18
        const inward = tornadoGrabbed ? 4.5 : 1.8
        const lift = tornadoGrabbed ? 22.0 : 10.5

        player.velocity.x += (tangX * swirl * pull - dx * inward * pull) * dt
        player.velocity.z += (tangZ * swirl * pull - dz * inward * pull) * dt
        player.velocity.y += lift * pull * dt
      }

      // Escape: near the TOP of the tornado, hold 1 for 10 seconds.
      if (tornadoGrabbed) {
        const atTop = playerPos.y >= t.center.y + 8.0
        if (input.escape1Held && atTop) tornadoEscapeHeld += dt
        else tornadoEscapeHeld = Math.max(0, tornadoEscapeHeld - dt * 0.75)

        tornadoEscapeToastT -= dt
        if (tornadoEscapeToastT <= 0) {
          tornadoEscapeToastT = 1.0
          if (!atTop) showStatusToast('Go to the top of the tornado to escape', 900)
          else showStatusToast(`Escaping tornado: ${Math.floor(tornadoEscapeHeld)}/10s (hold 1)`, 900)
        }

        if (tornadoEscapeHeld >= 10) {
          tornadoGrabbed = false
          tornadoEscapeHeld = 0
          tornadoEscapeToastT = 0
          tornadoImmunityT = 12.0

          // Kick the player away from the tornado.
          const od = Math.max(1e-3, dist)
          const ox = dx / od
          const oz = dz / od
          player.velocity.x += ox * 18
          player.velocity.z += oz * 18
          player.velocity.y = Math.max(player.velocity.y, 10)
          showStatusToast('You escaped the tornado!', 2200)
        }
      }

      // If player somehow gets far, release grab.
      if (tornadoGrabbed && dist > 22) {
        tornadoGrabbed = false
        tornadoEscapeHeld = 0
        tornadoEscapeToastT = 0
      }
    }
  }
}

const isBlock = (x, y, z) => world.get(x, y, z) !== 0
const isSolid = (x, y, z) => isCollidableType(world.get(x, y, z))
const isWater = (x, y, z) => world.get(x, y, z) === BLOCK.Water

const carveCreeperCrater = (pos, baseRadius = 3.4) => {
  if (!pos) return
  const px = Number(pos.x)
  const py = Number(pos.y)
  const pz = Number(pos.z)
  if (![px, py, pz].every((n) => Number.isFinite(n))) return

  // Make it noticeably deeper than wide.
  const radiusXZ = Math.max(3.2, baseRadius * 1.25)
  const radiusUp = Math.max(1.8, baseRadius * 0.75)
  const radiusDown = Math.max(5.0, baseRadius * 1.85)

  const cx = worldToCell(px)
  const cy = worldToCell(py)
  const cz = worldToCell(pz)

  const rx = Math.ceil(radiusXZ)
  const ryDown = Math.ceil(radiusDown)
  const ryUp = Math.ceil(radiusUp)

  /** @type {{x:number,y:number,z:number,t:number}[]} */
  const out = []

  for (let x = cx - rx; x <= cx + rx; x++) {
    for (let z = cz - rx; z <= cz + rx; z++) {
      for (let y = cy - ryDown; y <= cy + ryUp; y++) {
        if (!inBounds(x, y, z)) continue

        const t0 = world.get(x, y, z)
        if (t0 === 0) continue

        const dx = (x + 0.5) - px
        const dz = (z + 0.5) - pz
        const dy = (y + 0.5) - py

        const ry = dy < 0 ? radiusDown : radiusUp
        const nx = dx / radiusXZ
        const ny = dy / ry
        const nz = dz / radiusXZ
        const d2 = nx * nx + ny * ny + nz * nz

        // Jagged edge: slightly randomize the boundary.
        const jitter = 0.08 + Math.random() * 0.12
        if (d2 <= 1 + jitter) {
          out.push({ x, y, z, t: 0 })
        }
      }
    }
  }

  // Extra depth: punch a narrower shaft down the middle.
  const shaftR = 1.4
  const shaftDepth = Math.max(4, Math.floor(radiusDown * 0.85))
  const srx = Math.ceil(shaftR)
  for (let y = cy - 1; y >= cy - shaftDepth; y--) {
    for (let x = cx - srx; x <= cx + srx; x++) {
      for (let z = cz - srx; z <= cz + srx; z++) {
        if (!inBounds(x, y, z)) continue
        const t0 = world.get(x, y, z)
        if (t0 === 0) continue
        const dx = (x + 0.5) - px
        const dz = (z + 0.5) - pz
        if (dx * dx + dz * dz <= shaftR * shaftR) out.push({ x, y, z, t: 0 })
      }
    }
  }

  if (out.length) applyEdits(out, { fromNetwork: false, rebuild: true })
}

const aabbTouchesWater = (kpx, py, pz) => {
  const lvl = getDisasterWaterLevel()
  if (lvl != null && Number.isFinite(lvl)) {
    if (py + 0.05 < lvl) return true
  }
  const px = kpx
  const minX = px - player.radius
  const maxX = px + player.radius
  const minY = py
  const maxY = py + player.height
  const minZ = pz - player.radius
  const maxZ = pz + player.radius

  const x0 = worldToCell(minX)
  const x1 = worldToCell(maxX)
  const y0 = worldToCell(minY)
  const y1 = worldToCell(maxY)
  const z0 = worldToCell(minZ)
  const z1 = worldToCell(maxZ)

  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        if (isWater(x, y, z)) return true
      }
    }
  }
  return false
}

const wrapFloat = (v, size) => {
  let n = v
  while (n < 0) n += size
  while (n >= size) n -= size
  return n
}

const wrapInt = (v, size) => {
  const n = Math.trunc(v)
  return ((n % size) + size) % size
}

const shiftEditsWrap = (dx, dz) => {
  if (!Number.isInteger(dx) || !Number.isInteger(dz)) return
  if (dx === 0 && dz === 0) return
  const sX = WORLD.sizeX
  const sZ = WORLD.sizeZ

  // Dedup by final position so we don't accumulate duplicates.
  const m = new Map()
  for (const e of edits) {
    if (!e || typeof e !== 'object') continue
    const x = wrapInt(e.x + dx, sX)
    const z = wrapInt(e.z + dz, sZ)
    const y = e.y
    const t = e.t
    m.set(`${x},${y},${z}`, { x, y, z, t })
  }
  edits = Array.from(m.values())
}

const regenerateBaseForCurrentMods = () => {
  edits = []
  if (WORLD_MODS.wantToGoToSpace) {
    // Void base + deterministic space base.
    world.blocks.clear()
    try {
      buildSpaceBase()
    } catch {
      // ignore
    }
  } else if (WORLD_MODS.oneBlockChallenge) {
    // Void base: the world is composed only of edits.
    world.blocks.clear()
  } else if (WORLD_MODS.parkourCourseChallenge) {
    // Void base + deterministic parkour platforms.
    world.blocks.clear()
    try {
      buildParkourCourseBase()
    } catch {
      // ignore
    }
  } else {
    world.generate()
  }
  edits = world.loadEdits()
}

const regionModeEnabled = () => !MP.connected && !WORLD_MODS.oneBlockChallenge && !WORLD_MODS.parkourCourseChallenge && !WORLD_MODS.wantToGoToSpace

const switchWorldRegionBy = (dx, dz) => {
  if (!Number.isInteger(dx) || !Number.isInteger(dz)) return false
  if (dx === 0 && dz === 0) return false
  if (!gameRunning || playerDead) return false
  if (MP.connected) return false
  if (WORLD_MODS.oneBlockChallenge) return false
  if (WORLD_MODS.wantToGoToSpace) return false
  if (activeCar || activePlane || activeRocket || activeTrain || seatedTransport) return false

  // Save current region position + edits.
  try {
    const rk = regionKey(WORLD_REGION.x, WORLD_REGION.z)
    REGION_POS[rk] = { x: Number(playerPos.x.toFixed(3)), y: Number(playerPos.y.toFixed(3)), z: Number(playerPos.z.toFixed(3)) }
  } catch {
    // ignore
  }
  try {
    world.saveEdits(edits)
  } catch {
    // ignore
  }

  // Wrap position into the next region (opposite direction of region delta).
  playerPos.x -= dx * WORLD.sizeX
  playerPos.z -= dz * WORLD.sizeZ

  // Move region.
  WORLD_REGION = { x: WORLD_REGION.x + dx, z: WORLD_REGION.z + dz }
  setWorldGenOffset(WORLD_REGION.x * WORLD.sizeX, WORLD_REGION.z * WORLD.sizeZ)
  world.setStorageKey(editsKeyForSlotRegion(currentSlot, WORLD_REGION.x, WORLD_REGION.z))

  // Regenerate + load region edits.
  regenerateBaseForCurrentMods()
  plants.scanWorld()
  rebuildAllChunks()
  mobs.clear()
  items.clear()
  clearCars()
  clearPlanes()
  clearRockets()
  clearTrains()
  clearVillageState()

  // Restore last known position for this region if we have one.
  try {
    const nk = regionKey(WORLD_REGION.x, WORLD_REGION.z)
    const rp = REGION_POS?.[nk]
    if (rp && [rp.x, rp.y, rp.z].every((n) => Number.isFinite(Number(n)))) {
      playerPos.set(Number(rp.x), Number(rp.y), Number(rp.z))
    } else {
      // Otherwise place on the surface at the current X/Z.
      while (playerPos.x < 0) playerPos.x += WORLD.sizeX
      while (playerPos.x >= WORLD.sizeX) playerPos.x -= WORLD.sizeX
      while (playerPos.z < 0) playerPos.z += WORLD.sizeZ
      while (playerPos.z >= WORLD.sizeZ) playerPos.z -= WORLD.sizeZ

      const cx = clamp(worldToCell(playerPos.x), 0, WORLD.sizeX - 1)
      const cz = clamp(worldToCell(playerPos.z), 0, WORLD.sizeZ - 1)
      const h = heightAt(cx, cz)
      playerPos.y = Math.min(WORLD.sizeY - 4, Math.max(2, h + 2))
    }
  } catch {
    // ignore
  }

  player.velocity.set(0, 0, 0)
  player.onGround = true
  saveGameState(true)
  return true
}

const switchWorldRegionByTrain = (dx, dz, train) => {
  if (!Number.isInteger(dx) || !Number.isInteger(dz)) return false
  if (dx === 0 && dz === 0) return false
  if (!gameRunning || playerDead) return false
  if (!regionModeEnabled()) return false
  if (!train || train.falling) return false

  // Save current region position + edits.
  try {
    const rk = regionKey(WORLD_REGION.x, WORLD_REGION.z)
    REGION_POS[rk] = { x: Number(playerPos.x.toFixed(3)), y: Number(playerPos.y.toFixed(3)), z: Number(playerPos.z.toFixed(3)) }
  } catch {
    // ignore
  }
  try {
    world.saveEdits(edits)
  } catch {
    // ignore
  }

  // Preserve only this train (others are removed to avoid stale region mismatch).
  try {
    for (let i = trains.length - 1; i >= 0; i--) {
      const t = trains[i]
      if (!t || t === train) continue
      try {
        trainGroup.remove(t.mesh)
      } catch {
        // ignore
      }
      trains.splice(i, 1)
    }
  } catch {
    // ignore
  }

  // Wrap positions into the next region (opposite direction of region delta).
  playerPos.x -= dx * WORLD.sizeX
  playerPos.z -= dz * WORLD.sizeZ
  train.pos.x -= dx * WORLD.sizeX
  train.pos.z -= dz * WORLD.sizeZ
  if (Number.isFinite(Number(train.u))) train.u -= dx * WORLD.sizeX

  // Move region.
  WORLD_REGION = { x: WORLD_REGION.x + dx, z: WORLD_REGION.z + dz }
  setWorldGenOffset(WORLD_REGION.x * WORLD.sizeX, WORLD_REGION.z * WORLD.sizeZ)
  world.setStorageKey(editsKeyForSlotRegion(currentSlot, WORLD_REGION.x, WORLD_REGION.z))

  // Regenerate + load region edits.
  regenerateBaseForCurrentMods()
  plants.scanWorld()
  rebuildAllChunks()
  mobs.clear()
  items.clear()
  clearCars()
  clearPlanes()
  clearVillageState()

  // Rebuild tracks in the new region without spawning a duplicate train.
  try {
    const baseZ = Number.isFinite(Number(train.track?.z)) ? train.track.z : clamp(worldToCell(train.pos.z), 2, WORLD.sizeZ - 3)
    const track = spawnTrainAndTracks({ spawnTrain: false, baseCell: { x: clamp(worldToCell(train.pos.x), 0, WORLD.sizeX - 1), y: clamp(worldToCell(train.pos.y), 2, WORLD.sizeY - 3), z: baseZ } })
    if (track) {
      train.track = track
      train.pos.z = track.z + 0.5
      train.pos.y = track.y
      train.u = train.pos.x - (track.x0 + 0.5)
    }
  } catch {
    // ignore
  }

  // Sync mesh now that the region changed.
  try {
    train.mesh.position.set(train.pos.x, train.pos.y, train.pos.z)
    train.mesh.rotation.y = train.yaw
  } catch {
    // ignore
  }

  player.velocity.set(0, 0, 0)
  player.onGround = true
  saveGameState(true)
  return true
}

const maybeSwitchRegionWithTrain = (train) => {
  if (!regionModeEnabled()) return
  if (!train || train.falling) return

  const x = train.pos.x
  const z = train.pos.z
  const sx = WORLD.sizeX
  const sz = WORLD.sizeZ
  let dx = 0
  let dz = 0
  const margin = 0.75
  if (x < -margin) dx = -1
  else if (x >= sx + margin) dx = 1
  if (z < -margin) dz = -1
  else if (z >= sz + margin) dz = 1
  if (dx !== 0 || dz !== 0) switchWorldRegionByTrain(dx, dz, train)
}

const maybeSwitchRegionWithPlayer = () => {
  if (MP.connected) return
  if (WORLD_MODS.oneBlockChallenge) return
  if (WORLD_MODS.parkourCourseChallenge) return
  if (WORLD_MODS.wantToGoToSpace) return
  if (activeCar || activePlane || activeRocket || activeTrain || seatedTransport) return

  // If the player walks out of bounds, load a new region.
  const x = playerPos.x
  const z = playerPos.z
  const sx = WORLD.sizeX
  const sz = WORLD.sizeZ
  let dx = 0
  let dz = 0
  const margin = 0.75
  if (x < -margin) dx = -1
  else if (x >= sx + margin) dx = 1
  if (z < -margin) dz = -1
  else if (z >= sz + margin) dz = 1
  if (dx !== 0 || dz !== 0) switchWorldRegionBy(dx, dz)
}

const maybeShiftWorldWithPlayer = () => {
  // Keep the player away from the world edge by shifting the whole world
  // (player, blocks, mobs/items/chess) together.
  const margin = 10
  const step = CHUNK.size
  let dx = 0
  let dz = 0

  if (playerPos.x < margin) dx = step
  else if (playerPos.x > WORLD.sizeX - margin) dx = -step

  if (playerPos.z < margin) dz = step
  else if (playerPos.z > WORLD.sizeZ - margin) dz = -step

  if (dx === 0 && dz === 0) return false

  // Shift player
  playerPos.x = wrapFloat(playerPos.x + dx, WORLD.sizeX)
  playerPos.z = wrapFloat(playerPos.z + dz, WORLD.sizeZ)

  // Shift voxel world + edit list
  world.shiftWrap(dx, dz)
  shiftEditsWrap(dx, dz)

  // Shift dynamic objects
  mobs.shiftWrap(dx, dz)
  items.shiftWrap(dx, dz)
  chess.shiftWrap(dx, dz)
  shiftCarsWrap(dx, dz)
  shiftPlanesWrap(dx, dz)
  shiftRocketsWrap(dx, dz)
  shiftTrainsWrap(dx, dz)

  // Rebuild visuals that are baked into geometry / cached objects
  plants.scanWorld()
  rebuildAllChunks()

  hovered = null
  selection.visible = false

  return true
}

const player = {
  radius: 0.35,
  height: 1.7,
  velocity: new THREE.Vector3(0, 0, 0),
  onGround: false,
}

const eyeHeight = 1.62
const playerPos = new THREE.Vector3(0, 0, 0) // feet position
let thirdPerson = true

const playerStats = {
  hp: 20,
  maxHp: 20,
  hitCooldown: 0,
  apples: 0,
  eatCooldown: 0,
  // Survival hunger/food: 20 food, drains over time; at 0 you take damage.
  food: 20,
  maxFood: 20,
  foodTimer: 0,
  foodMoveTimer: 0,
  starveTimer: 0,
  // Survival breath bubbles (underwater): 10 bubbles, 1 pops per second.
  breath: 10,
  maxBreath: 10,
  breathTimer: 0,
  drownTick: 0,
}

let gameMode = 'survival' // 'survival' | 'creative'

const setGameMode = (mode) => {
  const m = String(mode ?? '').toLowerCase()
  gameMode = m === 'creative' ? 'creative' : 'survival'

  if (gameMode === 'creative') {
    playerStats.hp = playerStats.maxHp
    // Keep this finite so it survives JSON/localStorage.
    playerStats.apples = Math.max(playerStats.apples, 9999)
    playerStats.eatCooldown = 0
    playerStats.food = playerStats.maxFood
    playerStats.foodTimer = 0
    playerStats.foodMoveTimer = 0
    playerStats.starveTimer = 0
  }

  if (eatBtn) eatBtn.style.display = gameMode === 'creative' ? 'none' : ''
}

const APPLE_HEAL = 4
// Hunger UI has 10 slots. With maxFood=20, each slot is 2 food.
// User request: 1 apple = 4 hunger bars (slots).
const APPLE_HUNGER_BARS = 4

const canEatApple = () =>
  !playerDead &&
  gameMode !== 'creative' &&
  playerStats.apples > 0 &&
  (playerStats.hp < playerStats.maxHp || playerStats.food < playerStats.maxFood) &&
  playerStats.eatCooldown <= 0

const tryEatApple = () => {
  if (!canEatApple()) return false

  playerStats.apples -= 1
  playerStats.hp = Math.min(playerStats.maxHp, playerStats.hp + APPLE_HEAL)
  // Apples also refill hunger.
  const perBar = Math.max(1, Math.floor(playerStats.maxFood / 10))
  const foodGain = APPLE_HUNGER_BARS * perBar
  playerStats.food = Math.min(playerStats.maxFood, playerStats.food + foodGain)
  playerStats.starveTimer = 0
  playerStats.eatCooldown = 0.55
  saveGameState(true)
  return true
}

const updateFood = (dt) => {
  if (!gameRunning || playerDead) return
  if (gameMode === 'creative') {
    playerStats.food = playerStats.maxFood
    playerStats.foodTimer = 0
    playerStats.foodMoveTimer = 0
    playerStats.starveTimer = 0
    return
  }

  // Passive drain + extra drain while moving.
  // (Simple and predictable: not meant to be hardcore.)
  const moving = !!(input.forward || input.backward || input.left || input.right || input.jump)
  playerStats.foodTimer += dt
  if (moving) playerStats.foodMoveTimer += dt

  // Passive: 1 food every 25 seconds
  while (playerStats.foodTimer >= 25.0) {
    playerStats.foodTimer -= 25.0
    if (playerStats.food > 0) playerStats.food -= 1
  }

  // Moving: extra 1 food every 7 seconds
  while (playerStats.foodMoveTimer >= 7.0) {
    playerStats.foodMoveTimer -= 7.0
    if (playerStats.food > 0) playerStats.food -= 1
  }

  playerStats.food = Math.max(0, Math.floor(playerStats.food))

  // Starvation damage when food hits 0.
  if (playerStats.food <= 0) {
    playerStats.starveTimer += dt
    while (playerStats.starveTimer >= 2.0) {
      playerStats.starveTimer -= 2.0
      // 1 HP per 2 seconds
      playerStats.hp = Math.max(0, playerStats.hp - 1)
      playerStats.hitCooldown = Math.max(playerStats.hitCooldown, 0.35)
      if (playerStats.hp <= 0) {
        die({ reason: 'starve' })
        return
      }
    }
  } else {
    playerStats.starveTimer = 0
  }
}

const isHeadUnderwater = () => {
  const headY = playerPos.y + eyeHeight
  const lvl = getDisasterWaterLevel()
  if (lvl != null && Number.isFinite(lvl) && headY < lvl - 0.05) return true
  const cx = worldToCell(playerPos.x)
  const cy = worldToCell(headY)
  const cz = worldToCell(playerPos.z)
  if (!inBounds(cx, cy, cz)) return false
  return world.get(cx, cy, cz) === BLOCK.Water
}

const updateBreath = (dt) => {
  if (!gameRunning || playerDead) return
  if (gameMode === 'creative') {
    playerStats.breath = playerStats.maxBreath
    playerStats.breathTimer = 0
    playerStats.drownTick = 0
    return
  }

  if (isHeadUnderwater()) {
    playerStats.breathTimer += dt
    while (playerStats.breathTimer >= 1.0) {
      playerStats.breathTimer -= 1.0
      if (playerStats.breath > 0) {
        playerStats.breath -= 1
      } else {
        // drowning: 2 HP per second
        playerStats.hp = Math.max(0, playerStats.hp - 2)
        playerStats.hitCooldown = Math.max(playerStats.hitCooldown, 0.35)
        if (playerStats.hp <= 0) die({ reason: 'drown' })
      }
    }
  } else {
    // Recover breath when not underwater.
    playerStats.breath = playerStats.maxBreath
    playerStats.breathTimer = 0
    playerStats.drownTick = 0
  }
}

const updateUnderwaterTint = () => {
  if (!underwaterTintEl) return
  if (!gameRunning || playerDead || !isHeadUnderwater()) {
    underwaterTintEl.classList.add('hidden')
    return
  }

  // Stronger blue when the player looks upward.
  // In three.js, camera.rotation.x is pitch; looking up is typically negative.
  const pitchUp = clamp01((-camera.rotation.x - 0.06) / (Math.PI / 2 - 0.06))
  const opacity = 0.22 + 0.48 * pitchUp
  underwaterTintEl.style.opacity = String(opacity)
  underwaterTintEl.classList.remove('hidden')
}

// Visible character (Steve-like blocky model)
const playerVisual = (() => {
  const group = new THREE.Group()

  const mats = {
    skin: new THREE.MeshStandardMaterial({ color: 0xd9b38c, roughness: 0.9, metalness: 0.0 }),
    hair: new THREE.MeshStandardMaterial({ color: 0x2b1b12, roughness: 0.95, metalness: 0.0 }),
    shirt: new THREE.MeshStandardMaterial({ color: 0x2f7ad8, roughness: 0.92, metalness: 0.0 }),
    pants: new THREE.MeshStandardMaterial({ color: 0x2b3c9d, roughness: 0.92, metalness: 0.0 }),
    shoes: new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.98, metalness: 0.0 }),
    eyeWhite: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.0,
      emissive: 0x080808,
      emissiveIntensity: 0.35,
    }),
    pupil: new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.9, metalness: 0.0 }),
  }
  for (const m of Object.values(mats)) m.envMapIntensity = 0.25

  group.userData.mats = mats

  const box = (w, h, d, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    mesh.castShadow = true
    mesh.receiveShadow = false
    return mesh
  }

  // Fit to our player.height (1.7)
  const headS = 0.45
  const bodyW = 0.45
  const bodyH = 0.65
  const bodyD = 0.22
  const armW = 0.16
  const armH = 0.57
  const armD = 0.16
  const legW = 0.18
  const legH = 0.57
  const legD = 0.18

  const halfH = player.height / 2
  const neckGap = 0.03

  const headCenterY = halfH - headS / 2
  const headBottomY = headCenterY - headS / 2
  const bodyCenterY = headBottomY - neckGap - bodyH / 2
  const bodyBottomY = bodyCenterY - bodyH / 2

  const shoulderY = bodyCenterY + bodyH / 2 - 0.04
  const hipY = bodyBottomY + 0.02

  // Head
  const head = box(headS, headS, headS, mats.skin)
  head.position.set(0, headCenterY, 0)
  group.add(head)

  // Eyes (Minecraft-style, on the -Z face)
  {
    const eyeW = headS * 0.14
    const eyeH = headS * 0.11
    const eyeD = 0.02
    const pupilW = eyeW * 0.45
    const pupilH = eyeH * 0.75
    const pupilD = eyeD + 0.003

    const eyeX = headS * 0.16
    const eyeY = headS * 0.06
    const eyeZ = -headS / 2 - eyeD / 2 - 0.001

    const leftEye = box(eyeW, eyeH, eyeD, mats.eyeWhite)
    leftEye.position.set(-eyeX, eyeY, eyeZ)
    const leftPupil = box(pupilW, pupilH, pupilD, mats.pupil)
    leftPupil.position.set(eyeW * 0.12, 0, 0.002)
    leftEye.add(leftPupil)

    const rightEye = box(eyeW, eyeH, eyeD, mats.eyeWhite)
    rightEye.position.set(eyeX, eyeY, eyeZ)
    const rightPupil = box(pupilW, pupilH, pupilD, mats.pupil)
    rightPupil.position.set(eyeW * 0.12, 0, 0.002)
    rightEye.add(rightPupil)

    head.add(leftEye)
    head.add(rightEye)
  }

  // Hair cap (simple top/upper wrap)
  const hair = box(headS * 1.01, headS * 0.58, headS * 1.01, mats.hair)
  hair.position.set(0, headCenterY + headS * 0.21, 0)
  group.add(hair)

  // Body
  const body = box(bodyW, bodyH, bodyD, mats.shirt)
  body.position.set(0, bodyCenterY, 0)
  group.add(body)

  // Arm pivots (rotate at shoulder)
  const armOffsetX = bodyW / 2 + armW / 2 + 0.02
  const leftArmPivot = new THREE.Group()
  leftArmPivot.position.set(-armOffsetX, shoulderY, 0)
  const leftArm = box(armW, armH, armD, mats.shirt)
  leftArm.position.set(0, -armH / 2, 0)
  leftArmPivot.add(leftArm)
  group.add(leftArmPivot)

  const rightArmPivot = new THREE.Group()
  rightArmPivot.position.set(armOffsetX, shoulderY, 0)
  const rightArm = box(armW, armH, armD, mats.shirt)
  rightArm.position.set(0, -armH / 2, 0)
  rightArmPivot.add(rightArm)
  group.add(rightArmPivot)

  // Leg pivots (rotate at hip)
  const legOffsetX = 0.11
  const leftLegPivot = new THREE.Group()
  leftLegPivot.position.set(-legOffsetX, hipY, 0)
  const leftLeg = box(legW, legH, legD, mats.pants)
  leftLeg.position.set(0, -legH / 2, 0)
  leftLegPivot.add(leftLeg)
  group.add(leftLegPivot)

  const rightLegPivot = new THREE.Group()
  rightLegPivot.position.set(legOffsetX, hipY, 0)
  const rightLeg = box(legW, legH, legD, mats.pants)
  rightLeg.position.set(0, -legH / 2, 0)
  rightLegPivot.add(rightLeg)
  group.add(rightLegPivot)

  // Shoes (slightly darker feet)
  const shoeH = 0.08
  const leftShoe = box(legW * 1.02, shoeH, legD * 1.02, mats.shoes)
  leftShoe.position.set(0, -legH + shoeH / 2, 0)
  leftLegPivot.add(leftShoe)
  const rightShoe = box(legW * 1.02, shoeH, legD * 1.02, mats.shoes)
  rightShoe.position.set(0, -legH + shoeH / 2, 0)
  rightLegPivot.add(rightShoe)

  group.userData.parts = {
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
  }

  scene.add(group)
  return group
})()

// Put player somewhere safe
const spawn = () => {
  if (WORLD_MODS.parkourCourseChallenge) {
    const sx = clamp(Math.floor(WORLD.sizeX * 0.5), 2, WORLD.sizeX - 3)
    const sz = PARKOUR.startZ
    const sy = PARKOUR.baseY
    playerPos.set(sx + 0.5, sy + 2.2, sz + 0.5)
  } else if (WORLD_MODS.oneBlockChallenge && WORLD_MODS.oneBlockCore) {
    const core = WORLD_MODS.oneBlockCore
    playerPos.set(core.x + 0.5, core.y + 2.2, core.z + 0.5)
  } else if (WORLD_MODS.wantToGoToSpace) {
    const sx = Math.floor(WORLD.sizeX * 0.5)
    const sz = Math.floor(WORLD.sizeZ * 0.5)
    playerPos.set(sx + 0.5, SPACE.baseY + 2.2, sz + 0.5)
  } else {
    const sx = Math.floor(WORLD.sizeX * 0.5)
    const sz = Math.floor(WORLD.sizeZ * 0.5)
    let sy = heightAt(sx, sz) + 2
    // If the spawn column is flooded (sea level), step upward.
    for (let i = 0; i < 12; i++) {
      if (world.get(sx, worldToCell(sy), sz) !== BLOCK.Water) break
      sy += 1
    }
    playerPos.set(sx, sy, sz)
  }

  // Always respawn on foot.
  activeCar = null

  player.velocity.set(0, 0, 0)
  player.onGround = false
  fallPeakY = playerPos.y

  playerStats.hp = playerStats.maxHp
  playerStats.hitCooldown = 0
  playerStats.food = playerStats.maxFood
  playerStats.foodTimer = 0
  playerStats.foodMoveTimer = 0
  playerStats.starveTimer = 0

  // Respawn fully heals injuries.
  try {
    healLeg()
    AMBULANCE.active = false
    AMBULANCE.phase = 'idle'
    AMBULANCE.car = null
    AMBULANCE.dest = null
    AMBULANCE.bed = null
    AMBULANCE.recoverUntilMs = 0
  } catch {
    // ignore
  }

  hideDeathScreen()
  clearDeathFx()
  clearDeathGibs()
  try {
    if (playerVisual) playerVisual.visible = true
  } catch {
    // ignore
  }
}

const die = (info = null) => {
  if (gameMode === 'creative') return
  if (playerDead) return
  lastDeathInfo = info
  playerStats.hp = 0
  playerStats.hitCooldown = 0

  if (WORLD_MODS.hardcoreMode) {
    WORLD_MODS.hardcoreDead = true
    try {
      hardcoreStopRecording()
    } catch {
      // ignore
    }
    saveGameState(true)
  }

  try {
    if (playerVisual) playerVisual.visible = false
  } catch {
    // ignore
  }

  try {
    spawnDeathGibs()
  } catch {
    // ignore
  }

  // High-fall death: show a simple blood leak effect.
  try {
    if (info?.reason === 'fall' && Number(info?.fallDist ?? 0) >= 13) {
      spawnBloodLeakFx()
    }
  } catch {
    // ignore
  }

  showDeathScreen()
}

respawnBtn?.addEventListener('click', () => {
  if (!playerDead) return
  if (WORLD_MODS.hardcoreMode) {
    showHardcoreHistory()
    return
  }
  if (WORLD_MODS.parkourCourseChallenge) parkourResetRun(true)
  spawn()
  saveGameState(true)
  // Pointer lock must be user-gesture driven: the click counts.
  try {
    controls.lock()
  } catch {
    // ignore
  }
})

deathHomeBtn?.addEventListener('click', () => {
  showMenu()
})

const aabbCollides = (px, py, pz) => {
  const minX = px - player.radius
  const maxX = px + player.radius
  const minY = py
  const maxY = py + player.height
  const minZ = pz - player.radius
  const maxZ = pz + player.radius

  const x0 = worldToCell(minX)
  const x1 = worldToCell(maxX)
  const y0 = worldToCell(minY)
  const y1 = worldToCell(maxY)
  const z0 = worldToCell(minZ)
  const z1 = worldToCell(maxZ)

  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        if (isSolid(x, y, z)) return true
      }
    }
  }
  return false
}

let lastStateSaveMs = 0
let serverSaveTimer = null

const getGameStateSnapshot = () => {
  // Keep the current region position fresh so returning restores correctly.
  try {
    const rk = regionKey(WORLD_REGION.x, WORLD_REGION.z)
    REGION_POS[rk] = {
      x: Number(playerPos.x.toFixed(3)),
      y: Number(playerPos.y.toFixed(3)),
      z: Number(playerPos.z.toFixed(3)),
    }
  } catch {
    // ignore
  }

  return {
    v: 1,
    t: Date.now(),
    mode: gameMode,
    difficulty,
    region: { x: WORLD_REGION.x, z: WORLD_REGION.z },
    regionPos: REGION_POS,
    mods: {
      endlessNight: WORLD_MODS.endlessNight,
      scariestWorld: WORLD_MODS.scariestWorld,
      parkourCourseChallenge: WORLD_MODS.parkourCourseChallenge,
      parkourScore: WORLD_MODS.parkourScore,
      parkourLastIndex: WORLD_MODS.parkourLastIndex,
      oneBlockChallenge: WORLD_MODS.oneBlockChallenge,
      wantToGoToSpace: WORLD_MODS.wantToGoToSpace,
      hardcoreMode: WORLD_MODS.hardcoreMode,
      hardcoreDead: WORLD_MODS.hardcoreDead,
      oneBlockInv: WORLD_MODS.oneBlockInv,
      oneBlockCore: WORLD_MODS.oneBlockCore,
    },
    player: {
      x: Number(playerPos.x.toFixed(3)),
      y: Number(playerPos.y.toFixed(3)),
      z: Number(playerPos.z.toFixed(3)),
    },
    thirdPerson,
    selectedType,
    dayTime: DAY.time,
    stats: {
      hp: playerStats.hp,
      apples: playerStats.apples,
      food: playerStats.food,
    },
    chess: chess.getSaveState(),
    appearance,
  }
}

const pushServerSave = async () => {
  if (!authToken) return
  try {
    const res = await apiFetch(`/api/save?slot=${encodeURIComponent(currentSlot)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot: currentSlot, edits, state: getGameStateSnapshot() }),
    })
    if (res.status === 401) {
      clearAuthStored()
      setAuthMessage('Session expired. Log in again to sync.', { error: true })
      showAuth()
    }
  } catch {
    // offline / server down: localStorage still keeps progress
  }
}

const scheduleServerSave = () => {
  if (serverSaveTimer) window.clearTimeout(serverSaveTimer)
  serverSaveTimer = window.setTimeout(() => {
    serverSaveTimer = null
    pushServerSave()
  }, 900)
}

const saveGameState = (force = false) => {
  const now = performance.now()
  if (!force && now - lastStateSaveMs < 1500) return
  lastStateSaveMs = now

  const state = getGameStateSnapshot()

  try {
    localStorage.setItem(stateKeyForSlot(currentSlot), JSON.stringify(state))
  } catch {
    // ignore quota errors
  }

  scheduleServerSave()
}

const loadGameState = (slot = currentSlot) => {
  const raw = localStorage.getItem(stateKeyForSlot(slot))
  if (!raw) return false

  let data
  try {
    data = JSON.parse(raw)
  } catch {
    return false
  }
  if (!data || typeof data !== 'object') return false

  // Region restore (older saves won't have this)
  try {
    if (data.regionPos && typeof data.regionPos === 'object') {
      REGION_POS = {}
      for (const [k, v] of Object.entries(data.regionPos)) {
        if (!v || typeof v !== 'object') continue
        const x = Number(v.x)
        const y = Number(v.y)
        const z = Number(v.z)
        if (![x, y, z].every((n) => Number.isFinite(n))) continue
        REGION_POS[String(k)] = { x, y, z }
      }
    }
  } catch {
    // ignore
  }

  try {
    const r = data.region
    if (r && typeof r === 'object') {
      const rx = Math.trunc(Number(r.x) || 0)
      const rz = Math.trunc(Number(r.z) || 0)
      WORLD_REGION = { x: rx, z: rz }
      setWorldGenOffset(rx * WORLD.sizeX, rz * WORLD.sizeZ)
      world.setStorageKey(editsKeyForSlotRegion(currentSlot, rx, rz))
    }
  } catch {
    // ignore
  }

  // Game mode (older saves won't have this)
  setGameMode(typeof data.mode === 'string' ? data.mode : 'survival')
  setDifficulty(typeof data.difficulty === 'string' ? data.difficulty : 'normal')

  // Mods (older saves won't have this)
  const mods = data.mods && typeof data.mods === 'object' ? data.mods : null
  setEndlessNight(!!(mods && mods.endlessNight))
  setScariestWorld(!!(mods && mods.scariestWorld))

  const hcOn = !!(mods && mods.hardcoreMode)
  setHardcoreMode(hcOn)
  WORLD_MODS.hardcoreDead = !!(mods && mods.hardcoreDead)

  const pkOn = !!(mods && mods.parkourCourseChallenge)
  setParkourCourseChallenge(pkOn)
  if (pkOn) {
    WORLD_MODS.parkourScore = Math.max(0, Math.floor(Number(mods?.parkourScore) || 0))
    WORLD_MODS.parkourLastIndex = Math.max(0, Math.floor(Number(mods?.parkourLastIndex) || 0))
    try {
      mobs.clear()
    } catch {
      // ignore
    }
  }

  const obOn = !!(mods && mods.oneBlockChallenge)
  setOneBlockChallenge(obOn)
  if (obOn) {
    // Restore inventory
    const inv = mods.oneBlockInv
    WORLD_MODS.oneBlockInv = {}
    if (inv && typeof inv === 'object') {
      for (const [k, v] of Object.entries(inv)) {
        const n = Math.max(0, Math.floor(Number(v)))
        if (!Number.isFinite(n) || n <= 0) continue
        WORLD_MODS.oneBlockInv[String(k)] = n
      }
    }

    // Restore core
    const core = mods.oneBlockCore
    if (core && typeof core === 'object') {
      const x = Math.trunc(Number(core.x))
      const y = Math.trunc(Number(core.y))
      const z = Math.trunc(Number(core.z))
      if ([x, y, z].every((n) => Number.isInteger(n))) WORLD_MODS.oneBlockCore = { x, y, z }
    }
  }

  // Space mod should win (exclusive).
  const spaceOn = !!(mods && mods.wantToGoToSpace)
  setWantToGoToSpace(spaceOn)
  if (spaceOn) {
    try {
      mobs.clear()
    } catch {
      // ignore
    }
  }

  const p = data.player
  if (!p || typeof p !== 'object') return false
  const x = Number(p.x)
  const y = Number(p.y)
  const z = Number(p.z)
  if (![x, y, z].every((n) => Number.isFinite(n))) return false

  // Only restore position if it's not obviously invalid and not inside blocks.
  playerPos.set(x, y, z)
  if (playerPos.y < -30 || aabbCollides(playerPos.x, playerPos.y, playerPos.z)) {
    spawn()
  }

  if (typeof data.thirdPerson === 'boolean') thirdPerson = data.thirdPerson
  if (Number.isFinite(Number(data.selectedType)) && SELECTABLE_TYPES.includes(Number(data.selectedType))) {
    selectedType = Number(data.selectedType)
  }

  if (Number.isFinite(Number(data.dayTime))) {
    DAY.time = ((Number(data.dayTime) % 1) + 1) % 1
  }

  // Ensure the time stays locked for Endless Night.
  if (WORLD_MODS.endlessNight) DAY.time = 0.0
  if (WORLD_MODS.wantToGoToSpace) DAY.time = 0.0

  const s = data.stats
  if (s && typeof s === 'object') {
    if (Number.isFinite(Number(s.hp))) playerStats.hp = Math.max(0, Math.min(playerStats.maxHp, Math.floor(Number(s.hp))))
    if (Number.isFinite(Number(s.apples))) playerStats.apples = Math.max(0, Math.floor(Number(s.apples)))
    if (Number.isFinite(Number(s.food))) playerStats.food = Math.max(0, Math.min(playerStats.maxFood, Math.floor(Number(s.food))))
  }

  if (gameMode === 'creative') {
    playerStats.hp = playerStats.maxHp
    playerStats.apples = Math.max(playerStats.apples, 9999)
    playerStats.eatCooldown = 0
    playerStats.food = playerStats.maxFood
    playerStats.foodTimer = 0
    playerStats.foodMoveTimer = 0
    playerStats.starveTimer = 0
  }

  if (difficulty === 'peaceful' && typeof mobs?.despawnKinds === 'function') {
    mobs.despawnKinds(['zombie', 'skeleton', 'spider', 'creeper'])
  }

  if (data.chess && typeof data.chess === 'object') {
    chess.applySaveState(data.chess)
  }

  if (data.appearance && typeof data.appearance === 'object') {
    appearance = {
      shirt: Number.isFinite(Number(data.appearance.shirt)) ? Number(data.appearance.shirt) : appearance.shirt,
      pants: Number.isFinite(Number(data.appearance.pants)) ? Number(data.appearance.pants) : appearance.pants,
      hair: Number.isFinite(Number(data.appearance.hair)) ? Number(data.appearance.hair) : appearance.hair,
      skin: Number.isFinite(Number(data.appearance.skin)) ? Number(data.appearance.skin) : appearance.skin,
    }
    saveAppearance()
    applyAppearanceToPlayer()
  }

  return true
}

window.addEventListener('beforeunload', () => saveGameState(true))
window.addEventListener('pagehide', () => saveGameState(true))

const applyServerSave = (payload, slot = currentSlot) => {
  if (!payload || typeof payload !== 'object') return false
  if (!Array.isArray(payload.edits) || !payload.state || typeof payload.state !== 'object') return false

  setActiveSlot(slot)

  // Server saves can represent any region; restore region before generating/applying edits.
  // This keeps per-region local saves from being overwritten into the wrong key.
  try {
    const st = payload.state

    if (st.regionPos && typeof st.regionPos === 'object') {
      REGION_POS = {}
      for (const [k, v] of Object.entries(st.regionPos)) {
        if (!v || typeof v !== 'object') continue
        const x = Number(v.x)
        const y = Number(v.y)
        const z = Number(v.z)
        if (![x, y, z].every((n) => Number.isFinite(n))) continue
        REGION_POS[String(k)] = { x, y, z }
      }
    }

    const r = st.region
    const rx = r && typeof r === 'object' ? Math.trunc(Number(r.x) || 0) : 0
    const rz = r && typeof r === 'object' ? Math.trunc(Number(r.z) || 0) : 0
    WORLD_REGION = { x: rx, z: rz }
    setWorldGenOffset(rx * WORLD.sizeX, rz * WORLD.sizeZ)
    world.setStorageKey(editsKeyForSlotRegion(currentSlot, rx, rz))
  } catch {
    // ignore
  }

  // Reset to base terrain, then apply edits
  edits = []
  const isOneBlock = !!(payload.state?.mods && payload.state.mods.oneBlockChallenge)
  const isParkour = !!(payload.state?.mods && payload.state.mods.parkourCourseChallenge)
  const isSpace = !!(payload.state?.mods && payload.state.mods.wantToGoToSpace)
  if (isSpace) {
    world.blocks.clear()
    try {
      buildSpaceBase()
    } catch {
      // ignore
    }
  } else if (isOneBlock) {
    // Void base: the world is composed only of edits.
    world.blocks.clear()
  } else if (isParkour) {
    world.blocks.clear()
    try {
      buildParkourCourseBase()
    } catch {
      // ignore
    }
  } else {
    world.generate()
  }

  for (const e of payload.edits) {
    if (!e || typeof e !== 'object') continue
    const x = e.x
    const y = e.y
    const z = e.z
    const t = e.t
    if (![x, y, z].every((n) => Number.isInteger(n))) continue
    if (!Number.isInteger(t)) continue
    world.set(x, y, z, t)
    world.applyEdit(edits, x, y, z, t)
  }

  // Update local fallback
  try {
    world.saveEdits(edits)
    localStorage.setItem(stateKeyForSlot(currentSlot), JSON.stringify(payload.state))
  } catch {
    // ignore
  }

  plants.scanWorld()
  rebuildAllChunks()
  try {
    mobs.clear()
  } catch {
    // ignore
  }
  try {
    items.clear()
  } catch {
    // ignore
  }
  clearCars()
  clearPlanes()
  clearRockets()
  clearTrains()
  clearVillageState()
  loadGameState(currentSlot)
  renderCollection()
  return true
}

const loadServerSave = async (slot = currentSlot) => {
  if (!authToken) return false
  try {
    const s = normalizeSlot(slot)
    const res = await apiFetch(`/api/save?slot=${encodeURIComponent(s)}`)
    if (res.status === 401) {
      clearAuthStored()
      setAuthMessage('Log in to load your server save.', { error: true })
      showAuth()
      return false
    }
    if (res.status === 404) return false
    if (!res.ok) return false
    const payload = await res.json()
    return applyServerSave(payload, s)
  } catch {
    return false
  }
}

const input = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  jump: false,
  down: false,
  placeHeld: false,
  escape1Held: false,
}

let placeCooldown = 0

const renderCollection = () => {
  collectionEl.innerHTML = ''
  for (let i = 0; i < SELECTABLE_TYPES.length; i++) {
    const t = SELECTABLE_TYPES[i]
    const row = document.createElement('div')
    row.className = `collection-item ${t === selectedType ? 'selected' : ''}`

    const icon = document.createElement('div')
    icon.className = 'collection-icon'
    const url = getBlockIconDataUrl(t)
    if (url) icon.style.backgroundImage = `url(${url})`

    const label = document.createElement('div')
    label.className = 'collection-label'
    label.textContent = BLOCK_NAMES[t] ?? `Block ${t}`

    const key = document.createElement('div')
    key.className = 'collection-key'
    key.textContent = String(i + 1)

    row.appendChild(icon)
    row.appendChild(label)
    row.appendChild(key)
    collectionEl.appendChild(row)
  }
}

const setStatus = () => {
  const base = `Block: ${BLOCK_NAMES[selectedType]}  |  Pos: ${playerPos.x.toFixed(1)}, ${playerPos.y.toFixed(1)}, ${playerPos.z.toFixed(1)}  |  View: ${thirdPerson ? '3rd' : '1st'}`
  const mp = MP.connected ? `  |  MP: ON (${MP.peers.size + 1})  |  Room: ${MP.room}` : ''
  const ob = WORLD_MODS.oneBlockChallenge ? `  |  Inv: ${obGetCount(selectedType)}` : ''
  const pk = WORLD_MODS.parkourCourseChallenge
    ? `  |  Parkour: ${parkourDifficultyForIndex(WORLD_MODS.parkourLastIndex)}  |  Score: ${Math.max(0, Math.floor(Number(WORLD_MODS.parkourScore) || 0))}`
    : ''
  const chessLine = chess.getStatusLine()
  const toast = (() => {
    const now = performance.now()
    if (statusToastUntilMs > now && statusToastMsg) return `  |  ${statusToastMsg}`
    return ''
  })()
  statusEl.textContent = chessLine ? `${base}${mp}${ob}${pk}  |  ${chessLine}${toast}` : `${base}${mp}${ob}${pk}${toast}`
}

let statusToastMsg = ''
let statusToastUntilMs = 0
const showStatusToast = (msg, ms = 2000) => {
  statusToastMsg = String(msg ?? '')
  statusToastUntilMs = performance.now() + Math.max(250, Number(ms) || 0)
}

// ---- Scary World: jumpscare ----
let scareAudioCtx = null
let jumpscareHideTimer = 0
let jumpscareCooldownUntilMs = 0

const playJumpscareSound = () => {
  try {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext
    if (!AudioContextCtor) return
    scareAudioCtx = scareAudioCtx || new AudioContextCtor()
    const ctx = scareAudioCtx
    const t0 = ctx.currentTime

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.setTargetAtTime(0.55, t0, 0.006)
    gain.gain.setTargetAtTime(0.0001, t0 + 0.12, 0.03)

    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(520, t0)
    osc.frequency.exponentialRampToValueAtTime(140, t0 + 0.12)

    const lfo = ctx.createOscillator()
    lfo.type = 'square'
    lfo.frequency.setValueAtTime(42, t0)
    const lfoGain = ctx.createGain()
    lfoGain.gain.setValueAtTime(120, t0)
    lfo.connect(lfoGain)
    lfoGain.connect(osc.frequency)

    osc.connect(gain)
    gain.connect(ctx.destination)

    lfo.start(t0)
    osc.start(t0)
    lfo.stop(t0 + 0.18)
    osc.stop(t0 + 0.18)
  } catch {
    // ignore
  }
}

const triggerJumpscare = (kind = 'scary') => {
  if (!WORLD_MODS.scariestWorld) return
  const now = performance.now()
  if (now < jumpscareCooldownUntilMs) return
  jumpscareCooldownUntilMs = now + 650

  try {
    if (jumpscareHideTimer) window.clearTimeout(jumpscareHideTimer)
    jumpscareEl?.classList.remove('hidden')
    // Hide again quickly.
    jumpscareHideTimer = window.setTimeout(() => {
      jumpscareHideTimer = 0
      try {
        jumpscareEl?.classList.add('hidden')
      } catch {
        // ignore
      }
    }, kind === 'touch' ? 520 : 420)
  } catch {
    // ignore
  }

  playJumpscareSound()
}

// ---- Transport prompt + seating ----
/** @type {null|{type:'plane'|'train',step:'role'|'dest',role:null|'passenger'|'pilot'}} */
let transportPromptState = null

/** @type {null|{type:'plane'|'train'|'rocket',role:'passenger'|'pilot',vehicle:any,dest:null|{x:number,z:number},seat:{forward:number,right:number,up:number}}} */
let seatedTransport = null

const closeTransportPrompt = () => {
  transportPromptState = null
  try {
    transportPromptEl?.classList.add('hidden')
  } catch {
    // ignore
  }
}

const renderTransportPrompt = () => {
  if (!transportPromptState) {
    closeTransportPrompt()
    return
  }

  const t = transportPromptState.type
  const title = t === 'plane' ? 'Airport / Plane' : 'Train'
  const hint = 'A = Airport (Plane) • H = Train'
  const body =
    transportPromptState.step === 'role'
      ? 'Do you want to be Passenger or Pilot?'
      : 'Where do you want to go?'

  if (transportPromptTitleEl) transportPromptTitleEl.textContent = title
  if (transportPromptHintEl) transportPromptHintEl.textContent = hint
  if (transportPromptBodyEl) transportPromptBodyEl.textContent = body

  const inDest = transportPromptState.step === 'dest'
  try {
    if (transportPromptDestWrapEl) transportPromptDestWrapEl.classList.toggle('hidden', !inDest)
    if (transportPromptBtnsRoleEl) transportPromptBtnsRoleEl.classList.toggle('hidden', inDest)
    if (transportPromptBtnsGoEl) transportPromptBtnsGoEl.classList.toggle('hidden', !inDest)
  } catch {
    // ignore
  }

  if (inDest && transportPromptDestInputEl) {
    transportPromptDestInputEl.value = ''
    transportPromptDestInputEl.placeholder = t === 'plane'
      ? 'Where do you want to go? (x,z)'
      : 'Where do you want to go? (global x or x,z)'
    try {
      transportPromptDestInputEl.focus()
    } catch {
      // ignore
    }
  }
}

const openTransportPrompt = (type) => {
  if (!gameRunning || playerDead) return
  transportPromptState = { type, step: 'role', role: null }
  try {
    transportPromptEl?.classList.remove('hidden')
  } catch {
    // ignore
  }
  renderTransportPrompt()

  // Unlock mouse so the player can click the prompt.
  try {
    controls.unlock()
  } catch {
    // ignore
  }
}

const parseXZ = (s) => {
  const raw = String(s ?? '').trim()
  if (!raw) return null
  const parts = raw.split(/\s*,\s*|\s+/).filter(Boolean)
  if (parts.length === 0) return null
  const x = Number(parts[0])
  const z = parts.length >= 2 ? Number(parts[1]) : NaN
  if (!Number.isFinite(x)) return null
  if (parts.length >= 2 && !Number.isFinite(z)) return null
  return { x, z: Number.isFinite(z) ? z : null }
}

const exitPassengerSeat = () => {
  if (!seatedTransport || seatedTransport.role !== 'passenger') return
  const s = seatedTransport
  seatedTransport = null
  try {
    if (playerVisual) playerVisual.visible = true
  } catch {
    // ignore
  }

  if (s.type === 'plane') {
    const p = s.vehicle
    if (p) {
      const right = new THREE.Vector3(Math.cos(p.yaw + Math.PI / 2), 0, Math.sin(p.yaw + Math.PI / 2))
      playerPos.x = wrapFloat(p.pos.x + right.x * 2.0, WORLD.sizeX)
      playerPos.z = wrapFloat(p.pos.z + right.z * 2.0, WORLD.sizeZ)
      playerPos.y = p.pos.y
    }
  } else if (s.type === 'train') {
    const t = s.vehicle
    if (t) {
      const right = new THREE.Vector3(Math.cos(t.yaw + Math.PI / 2), 0, Math.sin(t.yaw + Math.PI / 2))
      if (regionModeEnabled()) {
        playerPos.x = t.pos.x + right.x * 1.8
        playerPos.z = t.pos.z + right.z * 1.8
      } else {
        playerPos.x = wrapFloat(t.pos.x + right.x * 1.8, WORLD.sizeX)
        playerPos.z = wrapFloat(t.pos.z + right.z * 1.8, WORLD.sizeZ)
      }
      playerPos.y = t.pos.y
    }
  }

  player.velocity.set(0, 0, 0)
  player.onGround = true
}

const seatOffsetsFor = (type, role) => {
  // Forward/right are in vehicle space.
  if (type === 'rocket') {
    return { forward: 0.0, right: 0.0, up: 1.55 }
  }
  if (type === 'plane') {
    if (role === 'pilot') return { forward: 0.85, right: 0.0, up: 0.15 }
    return { forward: -0.90, right: 0.0, up: 0.15 }
  }
  // Train mesh faces +X at yaw=0
  if (role === 'pilot') return { forward: 1.15, right: 0.0, up: 0.15 }
  return { forward: -3.20, right: 0.0, up: 0.15 }
}

const applySeatToPlayer = (type, pos, yaw, seat) => {
  if (!seat) {
    playerPos.set(pos.x, pos.y, pos.z)
    return
  }
  const f = new THREE.Vector3()
  const r = new THREE.Vector3(Math.cos(yaw + Math.PI / 2), 0, Math.sin(yaw + Math.PI / 2))
  if (type === 'plane' || type === 'rocket') {
    // Plane movement uses forward (-sin(yaw), -cos(yaw))
    f.set(-Math.sin(yaw), 0, -Math.cos(yaw))
  } else {
    // Train mesh forward is +X at yaw=0
    f.set(Math.cos(yaw), 0, Math.sin(yaw))
  }

  if (type === 'train' && regionModeEnabled()) {
    playerPos.x = pos.x + f.x * seat.forward + r.x * seat.right
    playerPos.z = pos.z + f.z * seat.forward + r.z * seat.right
  } else {
    playerPos.x = wrapFloat(pos.x + f.x * seat.forward + r.x * seat.right, WORLD.sizeX)
    playerPos.z = wrapFloat(pos.z + f.z * seat.forward + r.z * seat.right, WORLD.sizeZ)
  }
  playerPos.y = pos.y + seat.up
}

const wrapDelta = (v, size) => {
  let n = ((v % size) + size) % size
  if (n > size / 2) n -= size
  return n
}

const updatePassengerAutopilot = (dt) => {
  if (!seatedTransport || seatedTransport.role !== 'passenger') return
  if (!seatedTransport.dest) return

  if (seatedTransport.type === 'plane') {
    const p = seatedTransport.vehicle
    if (!p) return

    const dx0 = seatedTransport.dest.x - p.pos.x
    const dz0 = seatedTransport.dest.z - p.pos.z
    const dx = wrapDelta(dx0, WORLD.sizeX)
    const dz = wrapDelta(dz0, WORLD.sizeZ)
    const d = Math.hypot(dx, dz)
    if (d < 1.6) {
      seatedTransport.dest = null
      p.speed = 0
      return
    }

    const desiredYaw = Math.atan2(-dx, -dz)
    let dyaw = desiredYaw - p.yaw
    while (dyaw < -Math.PI) dyaw += Math.PI * 2
    while (dyaw > Math.PI) dyaw -= Math.PI * 2
    p.yaw += dyaw * Math.min(1, 1.6 * dt)

    p.speed = 14.0

    const fx = -Math.sin(p.yaw)
    const fz = -Math.cos(p.yaw)
    p.pos.x = wrapFloat(p.pos.x + fx * p.speed * dt, WORLD.sizeX)
    p.pos.z = wrapFloat(p.pos.z + fz * p.speed * dt, WORLD.sizeZ)
    p.pos.y = Math.max(p.pos.y, 6.0)

    p.mesh.position.set(p.pos.x, p.pos.y, p.pos.z)
    p.mesh.rotation.y = p.yaw
    p.mesh.rotation.z = 0
  } else if (seatedTransport.type === 'train') {
    const t = seatedTransport.vehicle
    if (!t || t.falling) return

    // Destination is treated as a GLOBAL world X (can be far beyond the current region).
    const destGX = Number(seatedTransport.dest.x)
    if (!Number.isFinite(destGX)) return
    const trainGX = t.pos.x + WORLD_REGION.x * WORLD.sizeX
    const dx = destGX - trainGX
    if (Math.abs(dx) < 0.9) {
      seatedTransport.dest = null
      t.speed = 0
      return
    }

    const dir = dx >= 0 ? 1 : -1
    t.speed = dir * 8.0

    if (regionModeEnabled()) t.u += t.speed * dt
    else t.u = wrapFloat(t.u + t.speed * dt, WORLD.sizeX)

    if (regionModeEnabled()) {
      t.pos.x = t.track.x0 + 0.5 + t.u
      t.pos.z = t.track.z + 0.5
    } else {
      t.pos.x = wrapFloat(t.track.x0 + 0.5 + t.u, WORLD.sizeX)
      t.pos.z = wrapFloat(t.track.z + 0.5, WORLD.sizeZ)
    }
    t.pos.y = t.track.y
    t.yaw = t.speed >= 0 ? 0 : Math.PI
    t.mesh.position.set(t.pos.x, t.pos.y, t.pos.z)
    t.mesh.rotation.y = t.yaw
  }
}

const enterPlaneAsPilot = (p) => {
  if (!p) return
  if (activeCar) exitCar()
  if (activeTrain) exitTrain()
  if (activePlane) exitPlane()

  seatedTransport = { type: 'plane', role: 'pilot', vehicle: p, dest: null, seat: seatOffsetsFor('plane', 'pilot') }
  activePlane = p
  player.velocity.set(0, 0, 0)
  player.onGround = true
  applySeatToPlayer('plane', p.pos, p.yaw, seatedTransport.seat)
  try {
    if (playerVisual) playerVisual.visible = false
  } catch {
    // ignore
  }
  showStatusToast(`Pilot: ${p.name} (Shift+A to exit)`, 2200)
}

const enterPlaneAsPassenger = (p, dest) => {
  if (!p) return
  if (activeCar) exitCar()
  if (activeTrain) exitTrain()
  if (activePlane) exitPlane()

  seatedTransport = { type: 'plane', role: 'passenger', vehicle: p, dest, seat: seatOffsetsFor('plane', 'passenger') }
  player.velocity.set(0, 0, 0)
  player.onGround = true
  applySeatToPlayer('plane', p.pos, p.yaw, seatedTransport.seat)
  try {
    if (playerVisual) playerVisual.visible = false
  } catch {
    // ignore
  }
  showStatusToast('Passenger (Shift+A to exit)', 2200)
}

const enterTrainAsPilot = (t) => {
  if (!t) return
  if (activeCar) exitCar()
  if (activePlane) exitPlane()
  if (activeTrain) exitTrain()

  seatedTransport = { type: 'train', role: 'pilot', vehicle: t, dest: null, seat: seatOffsetsFor('train', 'pilot') }
  activeTrain = t
  player.velocity.set(0, 0, 0)
  player.onGround = true
  applySeatToPlayer('train', t.pos, t.yaw, seatedTransport.seat)
  try {
    if (playerVisual) playerVisual.visible = false
  } catch {
    // ignore
  }
  showStatusToast('Pilot train (Shift+H to exit)', 2200)
}

const enterTrainAsPassenger = (t, dest) => {
  if (!t) return
  if (activeCar) exitCar()
  if (activePlane) exitPlane()
  if (activeTrain) exitTrain()

  seatedTransport = { type: 'train', role: 'passenger', vehicle: t, dest, seat: seatOffsetsFor('train', 'passenger') }
  player.velocity.set(0, 0, 0)
  player.onGround = true
  applySeatToPlayer('train', t.pos, t.yaw, seatedTransport.seat)
  try {
    if (playerVisual) playerVisual.visible = false
  } catch {
    // ignore
  }
  showStatusToast('Passenger (Shift+H to exit)', 2200)
}

transportPromptPassengerBtn?.addEventListener('click', () => {
  if (!transportPromptState) return
  transportPromptState.role = 'passenger'
  transportPromptState.step = 'dest'
  renderTransportPrompt()
})

transportPromptPilotBtn?.addEventListener('click', () => {
  if (!transportPromptState) return
  transportPromptState.role = 'pilot'

  const type = transportPromptState.type
  closeTransportPrompt()
  // Clicking the button counts as a user gesture for re-locking.
  try {
    controls.lock()
  } catch {
    // ignore
  }

  if (type === 'plane') {
    spawnAirport()
    const p = findNearestPlane(playerPos, 25.0)
    if (p) enterPlaneAsPilot(p)
  } else {
    spawnTrainAndTracks()
    const t = findNearestTrain(playerPos, 25.0)
    if (t) enterTrainAsPilot(t)
  }
})

transportPromptGoBtn?.addEventListener('click', () => {
  if (!transportPromptState) return
  if (transportPromptState.role !== 'passenger') return
  const type = transportPromptState.type
  const v = parseXZ(transportPromptDestInputEl?.value)
  if (!v) {
    showStatusToast('Type a destination like: 50, 120', 1800)
    return
  }

  const dest =
    type === 'train'
      ? {
          // Global destination (can be outside 0..WORLD.sizeX)
          x: Number(v.x),
          z: v.z == null ? (playerPos.z + WORLD_REGION.z * WORLD.sizeZ) : Number(v.z),
        }
      : {
          // Local destination (wrapped within the current world)
          x: v.x,
          z: (v.z == null ? playerPos.z : v.z),
        }
  closeTransportPrompt()
  try {
    controls.lock()
  } catch {
    // ignore
  }

  if (type === 'plane') {
    spawnAirport()
    const p = findNearestPlane(playerPos, 25.0)
    if (p) enterPlaneAsPassenger(p, dest)
  } else {
    spawnTrainAndTracks()
    const t = findNearestTrain(playerPos, 25.0)
    if (t) enterTrainAsPassenger(t, dest)
  }
})

const renderHealth = () => {
  if (gameMode === 'creative') {
    healthEl.textContent = 'CREATIVE  |  Fly: Space / Shift  |  Mobs: can\'t hurt you'
    return
  }
  const full = Math.floor(playerStats.hp / 2)
  const half = playerStats.hp % 2
  const total = Math.floor(playerStats.maxHp / 2)
  const hearts = []
  for (let i = 0; i < total; i++) {
    if (i < full) hearts.push('™¥')
    else if (i === full && half) hearts.push('™¡')
    else hearts.push('·')
  }
  const hpText = `HP ${playerStats.hp}/${playerStats.maxHp}`
  const heartsText = hearts.join(' ')
  const applesText = `Apples: ${playerStats.apples}`
  const foodText = (() => {
    const max = Math.max(1, Math.floor(playerStats.maxFood))
    const cur = Math.max(0, Math.min(max, Math.floor(playerStats.food)))
    const slots = 10
    const perSlot = max / slots
    const f = []
    for (let i = 0; i < slots; i++) {
      const threshold = (i + 1) * perSlot
      f.push(cur >= threshold ? '– ' : '–¡')
    }
    return `  |  Food: <span class="hpFood">${f.join(' ')}</span>`
  })()
  const bubblesText = (() => {
    const show = isHeadUnderwater() || playerStats.breath < playerStats.maxBreath
    if (!show) return ''
    const filled = Math.max(0, Math.min(playerStats.maxBreath, playerStats.breath))
    const total = Math.max(1, Math.min(20, playerStats.maxBreath))
    const b = []
    for (let i = 0; i < total; i++) b.push(i < filled ? '—' : '—‹')
    return `  |  Breath: <span class="hpBreath">${b.join(' ')}</span>`
  })()
  healthEl.innerHTML = `${hpText}  <span class="hpHearts">${heartsText}</span>   |   ${applesText}${foodText}${bubblesText}`

  // Eat button
  if (eatBtn) {
    const ok = canEatApple()
    eatBtn.disabled = !ok
    eatBtn.textContent = playerStats.apples > 0 ? `Eat Apple (E)  +${APPLE_HEAL}HP  +${APPLE_HUNGER_BARS} Hunger` : 'No apples'
    eatBtn.title = ok
      ? `Eat an apple: +${APPLE_HEAL} HP and +${APPLE_HUNGER_BARS} hunger bars`
      : playerStats.apples <= 0
        ? 'Pick up apples first (press P to spawn one)'
        : (playerStats.hp >= playerStats.maxHp && playerStats.food >= playerStats.maxFood)
          ? 'HP and hunger are already full'
          : 'Eating…'
  }
}

let saveTimer = null
const scheduleSave = () => {
  if (saveTimer) window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    world.saveEdits(edits)
    saveGameState(true)
    saveTimer = null
  }, 250)
}

window.addEventListener('keydown', (e) => {
  // Transport prompt captures keyboard input while open.
  if (transportPromptState) {
    if (e.code === 'Escape') {
      e.preventDefault()
      closeTransportPrompt()
    } else if (e.code === 'Enter' && transportPromptState.step === 'dest') {
      e.preventDefault()
      transportPromptGoBtn?.click()
    }
    return
  }

  // Phone captures keyboard input while open.
  if (phoneOpen()) {
    if (e.code === 'Escape' || e.code === 'KeyW') {
      e.preventDefault()
      closePhone()
    }
    return
  }

  // Chat captures keyboard input while open.
  if (chatOpen) {
    const t = e.target
    const tag = (t && t.tagName) ? String(t.tagName).toUpperCase() : ''
    const inTextInput = tag === 'INPUT' || tag === 'TEXTAREA' || !!t?.isContentEditable

    if (e.code === 'KeyO' && !inTextInput) {
      e.preventDefault()
      toggleCommandPanel()
      return
    }

    if (e.code === "Escape" || (e.code === "KeyQ" && !inTextInput)) {
      e.preventDefault()
      if (commandOpen) closeCommandPanel()
      closeChat()
    }
    return
  }

  switch (e.code) {
    case 'ArrowUp':
      input.forward = true
      break
    case 'ArrowDown':
      input.backward = true
      break
    case 'ArrowLeft':
      input.left = true
      break
    case 'ArrowRight':
      input.right = true
      break
    case 'Space':
      input.jump = true
      break
    case 'ShiftLeft':
    case 'ShiftRight':
      input.down = true
      break
    case 'Digit1':
      // Normal: select block slot 1. While grabbed by a tornado: use as escape key.
      if (tornadoGrabbed) {
        input.escape1Held = true
      } else {
        selectedType = BLOCK.Grass
        renderCollection()
      }
      break
    case 'Digit2':
      selectedType = BLOCK.Dirt
      renderCollection()
      break
    case 'Digit3':
      selectedType = BLOCK.Stone
      renderCollection()
      break
    case 'Digit4':
      selectedType = BLOCK.Wood
      renderCollection()
      break
    case 'Digit5':
      selectedType = BLOCK.Leaves
      renderCollection()
      break
    case 'Digit6':
      selectedType = BLOCK.Sand
      renderCollection()
      break
    case 'Digit7':
      selectedType = BLOCK.Brick
      renderCollection()
      break
    case 'Digit8':
      selectedType = BLOCK.Rose
      renderCollection()
      break
    case 'KeyW':
      // Injury phone: call ambulance (hospital)
      if (INJURY.brokenLeg && !AMBULANCE.active && gameRunning && !playerDead) {
        openPhone()
      }
      break
    case 'KeyR':
      if (WORLD_MODS.wantToGoToSpace) {
        toggleRocketControl()
        break
      }

      // Reset world and clear saves
      localStorage.removeItem(editsKeyForSlot(currentSlot))
      localStorage.removeItem(stateKeyForSlot(currentSlot))
      edits = []
      world.generate()
      rebuildAllChunks()
      plants.scanWorld()
      mobs.clear()
      clearCars()
      clearPlanes()
      clearRockets()
      clearTrains()
      clearVillageState()
      mobs.seed(playerPos, { animals: true, zombies: false })
      spawn()
      renderCollection()
      scheduleServerSave()
      break
    case 'KeyM':
      // Enter/exit a nearby car (city)
      toggleCarDrive()
      break
    case 'KeyA':
      // Airport / plane
      if (e.shiftKey) {
        // Buddy talk: only when there's no plane nearby (so plane shortcut still works).
        try {
          const hasPlane = !!activePlane || !!findNearestPlane(playerPos, 7.2)
          if (AI_BUDDY.active && !hasPlane && !(seatedTransport && seatedTransport.type === 'plane')) {
            openAiPanel()
            break
          }
        } catch {
          // ignore
        }
        if (seatedTransport && seatedTransport.type === 'plane' && seatedTransport.role === 'passenger') {
          exitPassengerSeat()
        } else {
          togglePlaneControl()
        }
      } else {
        openTransportPrompt('plane')
      }
      break
    case 'KeyH':
      // Train / tracks
      if (e.shiftKey) {
        if (seatedTransport && seatedTransport.type === 'train' && seatedTransport.role === 'passenger') {
          exitPassengerSeat()
        } else {
          toggleTrainRide()
        }
      } else {
        openTransportPrompt('train')
      }
      break
    case 'KeyP':
      // spawn an apple near the player
      items.spawnApple(playerPos)
      break
    case 'KeyE':
      // Eat an apple to heal
      tryEatApple()
      break
    case 'KeyF':
      // Sleep (only at night, only on a bed)
      if (controls.isLocked && gameRunning && hovered) {
        const t = world.get(hovered.x, hovered.y, hovered.z)
        if (t === BLOCK.Bed) {
          const dx = (hovered.x + 0.5) - playerPos.x
          const dy = (hovered.y + 0.5) - (playerPos.y + eyeHeight)
          const dz = (hovered.z + 0.5) - playerPos.z
          const dist2 = dx * dx + dy * dy + dz * dz
          if (dist2 <= 5.0 * 5.0) {
            const sunAngle = DAY.time * Math.PI * 2 - Math.PI / 2
            const sunHeight = Math.sin(sunAngle)
            const isNight = sunHeight < -0.15
            if (isNight) {
              // If a villager is sleeping here, you must wake them up first.
              try {
                const bedPos = new THREE.Vector3(hovered.x + 0.5, hovered.y + 0.5, hovered.z + 0.5)
                const vill = typeof mobs?.findNearest === 'function' ? mobs.findNearest('villager', bedPos, 1.65) : null
                if (vill) {
                  const playerToVill = new THREE.Vector3().subVectors(vill.pos, playerPos)
                  playerToVill.y = 0
                  const pd = playerToVill.length()
                  if (pd > 1.25) {
                    showStatusToast('Touch the villager to wake them up', 2200)
                    break
                  }
                  if (typeof mobs?.wakeVillagersNear === 'function') {
                    mobs.wakeVillagersNear(bedPos, 2.0)
                  }
                }
              } catch {
                // ignore
              }

              // Morning is around sunrise (DAY.time ~ 0.25). Pick slightly after.
              DAY.time = 0.27
              updateDayNight(0)
              saveGameState(true)
            }
          }
        }
      }
      break
    case 'KeyX':
      // Exit world back to the main menu
      if (gameRunning) showMenu()
      break
    case 'KeyQ':
      // Open chat
      if (controls.isLocked && gameRunning && !playerDead) {
        e.preventDefault()
        openChat()
      }
      break
    case 'KeyO':
      // Open command panel (above chat)
      if (controls.isLocked && gameRunning && !playerDead) {
        e.preventDefault()
        toggleCommandPanel()
      }
      break
    case 'KeyT':
      // spawn a tree (where you're looking, or near you)
      spawnTree()
      break
    case 'KeyL':
      // spawn a small village near the player (or where you're looking)
      spawnVillage()
      break
    case 'KeyC':
      // Spawn a city near the player (or where you're looking)
      spawnCity()
      break
    case 'KeyV':
      // Toggle Animal Chess board near player. Hold Shift for auto-play.
      if (e.shiftKey) {
        chess.autoPlay = !chess.autoPlay
        chess.markDirty()
        if (chess.consumeDirty()) saveGameState(true)
      } else {
        chess.toggleNear(playerPos)
        if (chess.consumeDirty()) saveGameState(true)
      }
      break
    case 'KeyB':
      // Reset chess game (if active)
      if (chess.active) {
        chess.reset()
        if (chess.consumeDirty()) saveGameState(true)
      }
      break
    case 'KeyN':
      // Debug: force a natural disaster now (press again to end)
      // Always allow cancelling an active disaster (even if the menu is open).
      if (DISASTER.active) {
        endDisaster()
        showStatusToast('Disaster cancelled', 1400)
        break
      }

      // Only allow starting a disaster while actively playing.
      if (gameRunning && !playerDead) {
        // Modifiers let you force a specific type quickly:
        // Shift = tornado, Alt = tsunami, Ctrl = flood, otherwise random.
        const forced = e.shiftKey
          ? 'tornado'
          : e.altKey
            ? 'tsunami'
            : (e.ctrlKey || e.metaKey)
              ? 'flood'
              : null
        startDisaster(forced ?? pickDisasterType())
      }
      break
    case 'Minus':
    case 'NumpadSubtract':
    case 'BracketLeft':
      SETTINGS.brightness = Math.max(0.6, SETTINGS.brightness - 0.05)
      localStorage.setItem('brightness', String(SETTINGS.brightness))
      updateBrightnessUI()
      break
    case 'Equal':
    case 'NumpadAdd':
    case 'BracketRight':
      SETTINGS.brightness = Math.min(1.6, SETTINGS.brightness + 0.05)
      localStorage.setItem('brightness', String(SETTINGS.brightness))
      updateBrightnessUI()
      break
    case 'F5':
      thirdPerson = !thirdPerson
      break
    default:
      break
  }
})

const spawnTree = () => {
  const base = (() => {
    if (hovered) return { x: hovered.x, y: hovered.y + 1, z: hovered.z }
    return { x: worldToCell(playerPos.x), y: worldToCell(playerPos.y), z: worldToCell(playerPos.z) }
  })()

  const trunkH = 4 + Math.floor(Math.random() * 3) // 4..6
  const leafR = 2

  /** @type {Set<string>} */
  const touched = new Set()

  const place = (x, y, z, t) => {
    if (!inBounds(x, y, z)) return
    // Don't overwrite solid blocks except leaves (allows nicer blending)
    const existing = world.get(x, y, z)
    if (t !== BLOCK.Leaves && existing && existing !== BLOCK.Rose) return

    world.set(x, y, z, t)
    world.applyEdit(edits, x, y, z, t)
    plants.onBlockSet(x, y, z, t)
    for (const ck of touchedChunksForBlock(x, y, z)) touched.add(ck)
    if (MP.connected) mpBulk.push({ x, y, z, t })
  }

  // Trunk
  for (let i = 0; i < trunkH; i++) place(base.x, base.y + i, base.z, BLOCK.Wood)

  // Leaves canopy (rough sphere)
  const topY = base.y + trunkH - 1
  for (let dx = -leafR; dx <= leafR; dx++) {
    for (let dy = -leafR; dy <= leafR; dy++) {
      for (let dz = -leafR; dz <= leafR; dz++) {
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 > leafR * leafR + 0.6) continue
        // Small randomness so it isn't perfectly round
        if (Math.random() < 0.12) continue

        const x = base.x + dx
        const y = topY + dy + 1
        const z = base.z + dz
        if (!inBounds(x, y, z)) continue
        if (world.get(x, y, z) && world.get(x, y, z) !== BLOCK.Leaves && world.get(x, y, z) !== BLOCK.Rose) continue
        place(x, y, z, BLOCK.Leaves)
      }
    }
  }

  // Rebuild affected chunks once
  for (const ck of touched) {
    const [cx, cy, cz] = ck.split(',').map((n) => Number(n))
    rebuildChunk(cx, cy, cz)
  }
  if (MP.connected && mpBulk.length) mpQueueEdits(mpBulk)
  scheduleSave()
}

const spawnVillage = () => {
  const center = (() => {
    if (hovered) return { x: hovered.x, z: hovered.z }
    return { x: worldToCell(playerPos.x), z: worldToCell(playerPos.z) }
  })()

  const clampInt = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(n)))
  const margin = 20
  const cx = clampInt(center.x, margin, WORLD.sizeX - margin - 1)
  const cz = clampInt(center.z, margin, WORLD.sizeZ - margin - 1)

  const topSolidYAt = (x, z) => {
    for (let y = WORLD.sizeY - 2; y >= 0; y--) {
      if (isCollidableType(world.get(x, y, z))) return y
    }
    return 0
  }

  const baseY = Math.min(WORLD.sizeY - 10, topSolidYAt(cx, cz) + 1)

  // Track village location for “monster alarm” logic.
  VILLAGE.active = true
  VILLAGE.center.set(cx + 0.5, baseY, cz + 0.5)
  VILLAGE.radius = 22
  villageHadHostiles = false

  /** @type {Set<string>} */
  const touched = new Set()
  /** @type {{x:number,y:number,z:number,t:number}[]} */
  const mpBulk = []
  const setBlock = (x, y, z, t) => {
    if (!inBounds(x, y, z)) return
    world.set(x, y, z, t)
    world.applyEdit(edits, x, y, z, t)
    plants.onBlockSet(x, y, z, t)
    for (const ck of touchedChunksForBlock(x, y, z)) touched.add(ck)
    if (MP.connected) mpBulk.push({ x, y, z, t })
  }

  // Level a patch of land (small and cheap)
  const radius = 16
  for (let x = cx - radius; x <= cx + radius; x++) {
    for (let z = cz - radius; z <= cz + radius; z++) {
      if (!inBounds(x, 0, z)) continue
      const ground = topSolidYAt(x, z)

      // Fill up to baseY-1
      for (let y = ground + 1; y <= baseY - 1; y++) setBlock(x, y, z, BLOCK.Dirt)

      // Clear above baseY-1
      const clearTop = Math.min(WORLD.sizeY - 2, Math.max(ground + 6, baseY + 6))
      for (let y = baseY; y <= clearTop; y++) setBlock(x, y, z, 0)

      // Surface grass
      setBlock(x, baseY - 1, z, BLOCK.Grass)
    }
  }

  // Paths (a simple cross)
  const pathHalf = 14
  const pathW = 2
  for (let dx = -pathHalf; dx <= pathHalf; dx++) {
    for (let w = -pathW; w <= pathW; w++) {
      setBlock(cx + dx, baseY - 1, cz + w, BLOCK.Stone)
      setBlock(cx + dx, baseY, cz + w, 0)
    }
  }
  for (let dz = -pathHalf; dz <= pathHalf; dz++) {
    for (let w = -pathW; w <= pathW; w++) {
      setBlock(cx + w, baseY - 1, cz + dz, BLOCK.Stone)
      setBlock(cx + w, baseY, cz + dz, 0)
    }
  }

  // Center well (stone ring)
  for (let x = cx - 2; x <= cx + 2; x++) {
    for (let z = cz - 2; z <= cz + 2; z++) {
      const edge = x === cx - 2 || x === cx + 2 || z === cz - 2 || z === cz + 2
      if (edge) {
        setBlock(x, baseY, z, BLOCK.Stone)
        setBlock(x, baseY + 1, z, BLOCK.Stone)
      } else {
        setBlock(x, baseY, z, 0)
        setBlock(x, baseY + 1, z, 0)
      }
    }
  }

  const buildHouse = (ox, oz, w, d) => {
    const x0 = ox - Math.floor(w / 2)
    const x1 = x0 + w - 1
    const z0 = oz - Math.floor(d / 2)
    const z1 = z0 + d - 1

    // Floor
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) setBlock(x, baseY - 1, z, BLOCK.Wood)

    // Clear interior
    for (let x = x0 + 1; x <= x1 - 1; x++) {
      for (let z = z0 + 1; z <= z1 - 1; z++) {
        for (let y = baseY; y <= baseY + 2; y++) setBlock(x, y, z, 0)
      }
    }

    // Walls
    for (let y = baseY; y <= baseY + 2; y++) {
      for (let x = x0; x <= x1; x++) {
        setBlock(x, y, z0, BLOCK.Brick)
        setBlock(x, y, z1, BLOCK.Brick)
      }
      for (let z = z0; z <= z1; z++) {
        setBlock(x0, y, z, BLOCK.Brick)
        setBlock(x1, y, z, BLOCK.Brick)
      }
    }

    // Door faces toward the center
    const towardX = cx - ox
    const towardZ = cz - oz
    const doorX = Math.floor((x0 + x1) / 2)
    const doorZ = Math.floor((z0 + z1) / 2)
    /** @type {'x0'|'x1'|'z0'|'z1'} */
    let doorSide = 'z0'
    if (Math.abs(towardX) > Math.abs(towardZ)) {
      const z = towardX > 0 ? z0 : z1
      doorSide = z === z0 ? 'z0' : 'z1'
      setBlock(doorX, baseY, z, 0)
      setBlock(doorX, baseY + 1, z, 0)
      setBlock(doorX, baseY - 1, z + (z === z0 ? 1 : -1), BLOCK.Stone)
    } else {
      const x = towardZ > 0 ? x0 : x1
      doorSide = x === x0 ? 'x0' : 'x1'
      setBlock(x, baseY, doorZ, 0)
      setBlock(x, baseY + 1, doorZ, 0)
      setBlock(x + (x === x0 ? 1 : -1), baseY - 1, doorZ, BLOCK.Stone)
    }

    // Windows
    const wy = baseY + 1
    setBlock(x0, wy, doorZ - 1, 0)
    setBlock(x0, wy, doorZ + 1, 0)
    setBlock(x1, wy, doorZ - 1, 0)
    setBlock(x1, wy, doorZ + 1, 0)

    // Bed (2 blocks) on the opposite side from the door
    // Place it against the far wall so it doesn't block the doorway.
    const bedY = baseY
    const iMinX = x0 + 1
    const iMaxX = x1 - 1
    const iMinZ = z0 + 1
    const iMaxZ = z1 - 1

    if (iMaxX - iMinX >= 2 && iMaxZ - iMinZ >= 2) {
      if (doorSide === 'z0' || doorSide === 'z1') {
        const bedZ = doorSide === 'z0' ? iMaxZ : iMinZ
        const bedX0 = Math.min(iMaxX - 1, iMinX + 1)
        setBlock(bedX0, bedY, bedZ, BLOCK.Bed)
        setBlock(bedX0 + 1, bedY, bedZ, BLOCK.Bed)
      } else {
        const bedX = doorSide === 'x0' ? iMaxX : iMinX
        const bedZ0 = Math.min(iMaxZ - 1, iMinZ + 1)
        setBlock(bedX, bedY, bedZ0, BLOCK.Bed)
        setBlock(bedX, bedY, bedZ0 + 1, BLOCK.Bed)
      }
    }

    // Roof (simple stepped pyramid)
    const roofBaseY = baseY + 3
    const layers = 3
    for (let i = 0; i < layers; i++) {
      const rx0 = x0 - i
      const rx1 = x1 + i
      const rz0 = z0 - i
      const rz1 = z1 + i
      const y = roofBaseY + i
      for (let x = rx0; x <= rx1; x++) {
        setBlock(x, y, rz0, BLOCK.Wood)
        setBlock(x, y, rz1, BLOCK.Wood)
      }
      for (let z = rz0; z <= rz1; z++) {
        setBlock(rx0, y, z, BLOCK.Wood)
        setBlock(rx1, y, z, BLOCK.Wood)
      }
    }
  }

  const buildFarm = (ox, oz, w, d) => {
    const x0 = ox - Math.floor(w / 2)
    const x1 = x0 + w - 1
    const z0 = oz - Math.floor(d / 2)
    const z1 = z0 + d - 1

    // Ground + clear space
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        setBlock(x, baseY - 1, z, BLOCK.Dirt)
        setBlock(x, baseY, z, 0)
        setBlock(x, baseY + 1, z, 0)
      }
    }

    // Fence perimeter (1-block high wood)
    for (let x = x0; x <= x1; x++) {
      setBlock(x, baseY, z0, BLOCK.Wood)
      setBlock(x, baseY, z1, BLOCK.Wood)
    }
    for (let z = z0; z <= z1; z++) {
      setBlock(x0, baseY, z, BLOCK.Wood)
      setBlock(x1, baseY, z, BLOCK.Wood)
    }

    // Gate opening facing the village center (north side, toward decreasing z)
    const gateX = Math.floor((x0 + x1) / 2)
    setBlock(gateX, baseY, z0, 0)
    setBlock(gateX + 1, baseY, z0, 0)

    // Irrigation trench (sand) down the middle
    const trenchX = Math.floor((x0 + x1) / 2)
    for (let z = z0 + 1; z <= z1 - 1; z++) {
      setBlock(trenchX, baseY - 1, z, BLOCK.Sand)
      setBlock(trenchX, baseY, z, 0)
    }

    // Crop rows (roses as crops)
    for (let x = x0 + 1; x <= x1 - 1; x++) {
      for (let z = z0 + 1; z <= z1 - 1; z++) {
        if (x === trenchX) continue
        if ((x + z) % 2 !== 0) continue
        if (Math.random() < 0.72) setBlock(x, baseY, z, BLOCK.Rose)
      }
    }

    // Short path from the gate to the main road
    for (let z = z0 - 1; z >= z0 - 4; z--) {
      setBlock(gateX, baseY - 1, z, BLOCK.Stone)
      setBlock(gateX + 1, baseY - 1, z, BLOCK.Stone)
      setBlock(gateX, baseY, z, 0)
      setBlock(gateX + 1, baseY, z, 0)
    }
  }

  // Houses around the center
  buildHouse(cx - 10, cz - 9, 7, 7)
  buildHouse(cx + 10, cz - 9, 7, 7)
  buildHouse(cx - 10, cz + 9, 7, 7)
  buildHouse(cx + 10, cz + 9, 7, 7)

  // Farm plot on the south side of the village
  buildFarm(cx, cz + 16, 13, 9)

  // Some decorative roses near the paths
  for (let i = 0; i < 18; i++) {
    const x = cx + Math.floor((Math.random() - 0.5) * 28)
    const z = cz + Math.floor((Math.random() - 0.5) * 28)
    if (!inBounds(x, baseY, z)) continue
    if (world.get(x, baseY, z)) continue
    if (!isCollidableType(world.get(x, baseY - 1, z))) continue
    if (Math.random() < 0.45) setBlock(x, baseY, z, BLOCK.Rose)
  }

  // Spawn villagers
  for (let i = 0; i < 6; i++) {
    mobs.spawn('villager', new THREE.Vector3(cx, baseY, cz), { radius: 12 })
  }

  // Rebuild affected chunks once
  for (const ck of touched) {
    const [ccx, ccy, ccz] = ck.split(',').map((n) => Number(n))
    rebuildChunk(ccx, ccy, ccz)
  }

  if (MP.connected && mpBulk.length) mpQueueEdits(mpBulk)
  scheduleSave()
}

const spawnCity = () => {
  const center = (() => {
    if (hovered) return { x: hovered.x, z: hovered.z }
    return { x: worldToCell(playerPos.x), z: worldToCell(playerPos.z) }
  })()

  const clampInt = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(n)))
  const margin = 34
  const cx = clampInt(center.x, margin, WORLD.sizeX - margin - 1)
  const cz = clampInt(center.z, margin, WORLD.sizeZ - margin - 1)

  const topSolidYAt = (x, z) => {
    for (let y = WORLD.sizeY - 2; y >= 0; y--) {
      if (isCollidableType(world.get(x, y, z))) return y
    }
    return 0
  }

  const baseY = Math.min(WORLD.sizeY - 16, topSolidYAt(cx, cz) + 1)

  /** @type {Set<string>} */
  const touched = new Set()
  /** @type {{x:number,y:number,z:number,t:number}[]} */
  const mpBulk = []
  const setBlock = (x, y, z, t) => {
    if (!inBounds(x, y, z)) return
    world.set(x, y, z, t)
    world.applyEdit(edits, x, y, z, t)
    plants.onBlockSet(x, y, z, t)
    for (const ck of touchedChunksForBlock(x, y, z)) touched.add(ck)
    if (MP.connected) mpBulk.push({ x, y, z, t })
  }

  // Flatten a larger area than a village.
  const radius = 28
  for (let x = cx - radius; x <= cx + radius; x++) {
    for (let z = cz - radius; z <= cz + radius; z++) {
      if (!inBounds(x, 0, z)) continue
      const ground = topSolidYAt(x, z)

      // Fill up to baseY-1
      for (let y = ground + 1; y <= baseY - 1; y++) setBlock(x, y, z, BLOCK.Dirt)

      // Clear above baseY-1
      const clearTop = Math.min(WORLD.sizeY - 2, Math.max(ground + 10, baseY + 12))
      for (let y = baseY; y <= clearTop; y++) setBlock(x, y, z, 0)

      // Surface grass
      setBlock(x, baseY - 1, z, BLOCK.Grass)
    }
  }

  // Simple road grid
  const roadW = 2
  const roadHalf = 26
  const pave = (x, z) => {
    setBlock(x, baseY - 1, z, BLOCK.Stone)
    setBlock(x, baseY, z, 0)
  }

  // Main cross roads
  for (let dx = -roadHalf; dx <= roadHalf; dx++) {
    for (let w = -roadW; w <= roadW; w++) pave(cx + dx, cz + w)
  }
  for (let dz = -roadHalf; dz <= roadHalf; dz++) {
    for (let w = -roadW; w <= roadW; w++) pave(cx + w, cz + dz)
  }

  // Secondary streets
  for (const off of [-16, -8, 8, 16]) {
    for (let dx = -roadHalf; dx <= roadHalf; dx++) {
      for (let w = -1; w <= 1; w++) pave(cx + dx, cz + off + w)
    }
    for (let dz = -roadHalf; dz <= roadHalf; dz++) {
      for (let w = -1; w <= 1; w++) pave(cx + off + w, cz + dz)
    }
  }

  // A few cars on the main roads
  {
    // All cars now live inside the SUPER CAR building.
  }

  const buildBuilding = (ox, oz, w, d, floors = 2) => {
    const x0 = ox - Math.floor(w / 2)
    const x1 = x0 + w - 1
    const z0 = oz - Math.floor(d / 2)
    const z1 = z0 + d - 1
    const height = Math.max(1, Math.floor(floors)) * 3

    // Floor
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) setBlock(x, baseY - 1, z, BLOCK.Wood)

    // Clear interior
    for (let x = x0 + 1; x <= x1 - 1; x++) {
      for (let z = z0 + 1; z <= z1 - 1; z++) {
        for (let y = baseY; y <= baseY + height - 1; y++) setBlock(x, y, z, 0)
      }
    }

    // Walls
    for (let y = baseY; y <= baseY + height - 1; y++) {
      for (let x = x0; x <= x1; x++) {
        setBlock(x, y, z0, BLOCK.White)
        setBlock(x, y, z1, BLOCK.White)
      }
      for (let z = z0; z <= z1; z++) {
        setBlock(x0, y, z, BLOCK.White)
        setBlock(x1, y, z, BLOCK.White)
      }
    }

    // Door faces toward the center
    const towardX = cx - ox
    const towardZ = cz - oz
    const doorX = Math.floor((x0 + x1) / 2)
    const doorZ = Math.floor((z0 + z1) / 2)
    if (Math.abs(towardX) > Math.abs(towardZ)) {
      const z = towardX > 0 ? z0 : z1
      setBlock(doorX, baseY, z, 0)
      setBlock(doorX, baseY + 1, z, 0)
    } else {
      const x = towardZ > 0 ? x0 : x1
      setBlock(x, baseY, doorZ, 0)
      setBlock(x, baseY + 1, doorZ, 0)
    }

    // Windows: simple cutouts on each floor
    for (let f = 0; f < Math.max(1, Math.floor(floors)); f++) {
      const wy0 = baseY + f * 3 + 1
      const wy1 = Math.min(baseY + height - 2, wy0 + 1)
      for (let y = wy0; y <= wy1; y++) {
        // front/back
        for (let x = x0 + 2; x <= x1 - 2; x += 3) {
          setBlock(x, y, z0, 0)
          setBlock(x, y, z1, 0)
        }
        // left/right
        for (let z = z0 + 2; z <= z1 - 2; z += 3) {
          setBlock(x0, y, z, 0)
          setBlock(x1, y, z, 0)
        }
      }
    }

    // Roof
    const roofY = baseY + height
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      for (let z = z0 - 1; z <= z1 + 1; z++) {
        setBlock(x, roofY, z, BLOCK.White)
      }
    }

    // Simple bed (so it feels inhabited)
    const bedX = clampInt(ox, x0 + 1, x1 - 2)
    const bedZ = clampInt(oz, z0 + 1, z1 - 1)
    setBlock(bedX, baseY, bedZ, BLOCK.Bed)
    setBlock(bedX + 1, baseY, bedZ, BLOCK.Bed)
  }

  const buildShowroom = (ox, oz) => {
    const w = 17
    const d = 11
    const x0 = ox - Math.floor(w / 2)
    const x1 = x0 + w - 1
    const z0 = oz - Math.floor(d / 2)
    const z1 = z0 + d - 1
    const height = 9

    const FONT_3X5 = {
      A: ['111', '101', '111', '101', '101'],
      C: ['111', '100', '100', '100', '111'],
      H: ['101', '101', '111', '101', '101'],
      L: ['100', '100', '100', '100', '111'],
      M: ['101', '111', '111', '101', '101'],
      O: ['111', '101', '101', '101', '111'],
      R: ['110', '101', '110', '101', '101'],
      S: ['111', '100', '111', '001', '111'],
      E: ['111', '100', '110', '100', '111'],
      P: ['111', '101', '111', '100', '100'],
      U: ['101', '101', '101', '101', '111'],
      W: ['101', '101', '111', '111', '101'],
      X: ['101', '101', '010', '101', '101'],
      Y: ['101', '101', '010', '010', '010'],
      ' ': ['000', '000', '000', '000', '000'],
    }

    const drawTextOnWall = (text, frontIsX, frontCoord, varStart, yTop) => {
      const t = String(text || '').toUpperCase()
      let cursor = varStart
      for (const ch of t) {
        const glyph = FONT_3X5[ch] || FONT_3X5[' ']
        for (let row = 0; row < 5; row++) {
          const y = yTop - row
          const bits = glyph[row]
          for (let col = 0; col < 3; col++) {
            if (bits[col] !== '1') continue
            if (frontIsX) {
              setBlock(cursor + col, y, frontCoord, BLOCK.Stone)
            } else {
              setBlock(frontCoord, y, cursor + col, BLOCK.Stone)
            }
          }
        }
        cursor += 3 // compact letters so sign fits
      }
    }

    // Floor
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) setBlock(x, baseY - 1, z, BLOCK.Wood)

    // Clear interior
    for (let x = x0 + 1; x <= x1 - 1; x++) {
      for (let z = z0 + 1; z <= z1 - 1; z++) {
        for (let y = baseY; y <= baseY + height - 1; y++) setBlock(x, y, z, 0)
      }
    }

    // Walls
    for (let y = baseY; y <= baseY + height - 1; y++) {
      for (let x = x0; x <= x1; x++) {
        setBlock(x, y, z0, BLOCK.White)
        setBlock(x, y, z1, BLOCK.White)
      }
      for (let z = z0; z <= z1; z++) {
        setBlock(x0, y, z, BLOCK.White)
        setBlock(x1, y, z, BLOCK.White)
      }
    }

    // Door + big showroom front window faces toward the center
    const towardX = cx - ox
    const towardZ = cz - oz
    const isFacingX = Math.abs(towardX) > Math.abs(towardZ)
    const doorX = Math.floor((x0 + x1) / 2)
    const doorZ = Math.floor((z0 + z1) / 2)
    if (isFacingX) {
      const z = towardX > 0 ? z0 : z1
      // Large opening
      for (let x = doorX - 3; x <= doorX + 3; x++) {
        for (let y = baseY; y <= baseY + 3; y++) setBlock(x, y, z, 0)
      }

      // Sign above the opening
      const line1 = 'SUPER'
      const line2 = 'CAR'
      const line1W = line1.length * 3
      const line2W = line2.length * 3
      const startX1 = clampInt(doorX - Math.floor(line1W / 2), x0 + 1, x1 - line1W)
      const startX2 = clampInt(doorX - Math.floor(line2W / 2), x0 + 1, x1 - line2W)
      drawTextOnWall(line1, true, z, startX1, baseY + height - 1)
      drawTextOnWall(line2, true, z, startX2, baseY + height - 7)
    } else {
      const x = towardZ > 0 ? x0 : x1
      for (let z = doorZ - 3; z <= doorZ + 3; z++) {
        for (let y = baseY; y <= baseY + 3; y++) setBlock(x, y, z, 0)
      }

      const line1 = 'SUPER'
      const line2 = 'CAR'
      const line1W = line1.length * 3
      const line2W = line2.length * 3
      const startZ1 = clampInt(doorZ - Math.floor(line1W / 2), z0 + 1, z1 - line1W)
      const startZ2 = clampInt(doorZ - Math.floor(line2W / 2), z0 + 1, z1 - line2W)
      drawTextOnWall(line1, false, x, startZ1, baseY + height - 1)
      drawTextOnWall(line2, false, x, startZ2, baseY + height - 7)
    }

    // Side windows
    for (let y = baseY + 1; y <= baseY + 3; y++) {
      for (let x = x0 + 2; x <= x1 - 2; x += 3) {
        setBlock(x, y, z0, 0)
        setBlock(x, y, z1, 0)
      }
      for (let z = z0 + 2; z <= z1 - 2; z += 3) {
        setBlock(x0, y, z, 0)
        setBlock(x1, y, z, 0)
      }
    }

    // Roof
    const roofY = baseY + height
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      for (let z = z0 - 1; z <= z1 + 1; z++) {
        setBlock(x, roofY, z, BLOCK.White)
      }
    }

    // Simple display pads
    const padY = baseY - 1
    for (let x = ox - 3; x <= ox - 1; x++) for (let z = oz - 2; z <= oz + 2; z++) setBlock(x, padY, z, BLOCK.Stone)
    for (let x = ox + 1; x <= ox + 3; x++) for (let z = oz - 2; z <= oz + 2; z++) setBlock(x, padY, z, BLOCK.Stone)
  }

  // Place a luxury showroom in one block.
  const showroom = { ox: cx + 20, oz: cz - 20 }
  buildShowroom(showroom.ox, showroom.oz)

  // All city cars: inside the SUPER CAR building (drivable with M).
  {
    const luxurySchemes = /** @type {const} */ (['red', 'yellow', 'blue', 'black', 'white'])
    const pickScheme = () => luxurySchemes[Math.floor(Math.random() * luxurySchemes.length)]

    const spots = [
      { dx: -4, dz: -2, variant: 'sport', yaw: Math.PI / 2 },
      { dx: 0, dz: -2, variant: 'hyper', yaw: Math.PI / 2 },
      { dx: 4, dz: -2, variant: 'sport', yaw: Math.PI / 2 },
      { dx: -4, dz: 2, variant: 'hyper', yaw: Math.PI / 2 },
      { dx: 0, dz: 2, variant: 'sport', yaw: Math.PI / 2 },
      { dx: 4, dz: 2, variant: 'hyper', yaw: Math.PI / 2 },
    ]

    for (const s of spots) {
      spawnCarWorld(showroom.ox + s.dx, baseY, showroom.oz + s.dz, s.yaw, { variant: s.variant, scheme: pickScheme() })
    }
  }

  // Buildings in blocks between roads
  const slots = [-20, -12, -4, 4, 12, 20]
  for (const dx of slots) {
    for (const dz of slots) {
      // Skip near the central cross so it stays open
      if (Math.abs(dx) <= 5 || Math.abs(dz) <= 5) continue
      // Reserve the showroom slot
      if (cx + dx === showroom.ox && cz + dz === showroom.oz) continue
      const ox = cx + dx
      const oz = cz + dz
      const floors = Math.random() < 0.35 ? 3 : 2
      buildBuilding(ox, oz, 9, 9, floors)
    }
  }

  // Make it participate in village alarms (bigger radius)
  VILLAGE.active = true
  VILLAGE.center.set(cx + 0.5, baseY, cz + 0.5)
  VILLAGE.radius = 34
  villageHadHostiles = false
  playerWasNearVillageForAlarm = false

  // Spawn more villagers
  for (let i = 0; i < 14; i++) {
    mobs.spawn('villager', new THREE.Vector3(cx, baseY, cz), { radius: 22 })
  }

  // Rebuild affected chunks once
  for (const ck of touched) {
    const [ccx, ccy, ccz] = ck.split(',').map((n) => Number(n))
    rebuildChunk(ccx, ccy, ccz)
  }

  if (MP.connected && mpBulk.length) mpQueueEdits(mpBulk)
  scheduleSave()
  showStatusToast('City built', 2200)
}

window.addEventListener('keyup', (e) => {
  switch (e.code) {
    case 'ArrowUp':
      input.forward = false
      break
    case 'ArrowDown':
      input.backward = false
      break
    case 'ArrowLeft':
      input.left = false
      break
    case 'ArrowRight':
      input.right = false
      break
    case 'Space':
      input.jump = false
      break
    case 'ShiftLeft':
    case 'ShiftRight':
      input.down = false
      break
    case 'Digit1':
      input.escape1Held = false
      break
    default:
      break
  }
})

window.addEventListener('contextmenu', (e) => e.preventDefault())

const tryPlaceHovered = () => {
  if (!hovered) return false
  const nx = hovered.x + hovered.normal.x
  const ny = hovered.y + hovered.normal.y
  const nz = hovered.z + hovered.normal.z
  if (!inBounds(nx, ny, nz) || isBlock(nx, ny, nz)) return false

  // Roses must be planted on solid ground.
  if (selectedType === BLOCK.Rose && !isCollidableType(world.get(nx, ny - 1, nz))) return false

  const p = playerPos
  // Disallow placing a block where the player currently overlaps it.
  const overlaps =
    p.x - player.radius <= nx + 0.5 &&
    p.x + player.radius >= nx - 0.5 &&
    p.y <= ny + 0.5 &&
    p.y + player.height >= ny - 0.5 &&
    p.z - player.radius <= nz + 0.5 &&
    p.z + player.radius >= nz - 0.5
  if (overlaps) return false

  // One Block Challenge: placing costs inventory.
  if (WORLD_MODS.oneBlockChallenge) {
    const ok = obConsume(selectedType, 1)
    if (!ok) {
      showStatusToast('No blocks in inventory', 1400)
      return false
    }
    saveGameState()
  }

  applyEdits([{ x: nx, y: ny, z: nz, t: selectedType }], { fromNetwork: false, rebuild: true })
  return true
}

window.addEventListener('mousedown', (e) => {
  if (!controls.isLocked) return
  // Note: left click can hit mobs; left click also breaks blocks if no mob is hit.

  // If chess is active, let clicks interact with the chessboard first.
  raycaster.setFromCamera(center, camera)
  if (chess.handleClick(raycaster)) return

  if (e.button === 0) {
    // Try to hit a mob first
    const hitMob = mobs.raycastHit(raycaster, 4.5)
    if (hitMob) {
      mobs.damage(hitMob, 3)
      return
    }

    // Otherwise break block
    if (!hovered) return

    // One Block Challenge: breaking adds the block to inventory.
    if (WORLD_MODS.oneBlockChallenge) {
      const bt = world.get(hovered.x, hovered.y, hovered.z)
      if (bt && bt !== BLOCK.Water) {
        obAdd(bt, 1)
        showStatusToast(`+1 ${BLOCK_NAMES[bt] ?? 'Block'}`, 1200)
        saveGameState()
      }

      // If this is the core block, regenerate it immediately so the world stays "one block".
      // If core coords are missing (e.g., an older save), treat the currently broken block as the core.
      let core = WORLD_MODS.oneBlockCore
      if (!core) {
        WORLD_MODS.oneBlockCore = { x: hovered.x, y: hovered.y, z: hovered.z }
        core = WORLD_MODS.oneBlockCore
        saveGameState(true)
      }

      if (core && hovered.x === core.x && hovered.y === core.y && hovered.z === core.z) {
        const pool = [BLOCK.Grass, BLOCK.Dirt, BLOCK.Stone, BLOCK.Wood, BLOCK.Sand, BLOCK.Brick, BLOCK.White, BLOCK.Leaves]
        const nt = pool[Math.floor(Math.random() * pool.length)]
        applyEdits([{ x: core.x, y: core.y, z: core.z, t: nt }], { fromNetwork: false, rebuild: true })
        return
      }
    }
    applyEdits([{ x: hovered.x, y: hovered.y, z: hovered.z, t: 0 }], { fromNetwork: false, rebuild: true })
  } else if (e.button === 2) {
    // place (tap or hold)
    input.placeHeld = true
    if (placeCooldown <= 0) {
      if (tryPlaceHovered()) placeCooldown = 0.12
    }
  }
})

window.addEventListener('mouseup', (e) => {
  if (e.button === 2) input.placeHeld = false
})

// ---- Animate ----
const clock = new THREE.Clock()

const updateSelection = () => {
  hovered = null
  selection.visible = false

  const meshes = Array.from(chunkMeshes.values()).concat(Array.from(chunkWaterMeshes.values()))
  const pickables = meshes.concat(plants.getPickables())
  if (pickables.length === 0) return
  raycaster.setFromCamera(center, camera)
  const hits = raycaster.intersectObjects(pickables, true)
  if (hits.length === 0) return
  const hit = hits[0]

  const faceNormalLocal = hit.face?.normal
  if (!faceNormalLocal) return
  const normal = faceNormalLocal
    .clone()
    .transformDirection(hit.object.matrixWorld)
    .round()

  // If a plant was hit, it already knows its block cell.
  let o = hit.object
  while (o && !o.userData?.plantBlock) o = o.parent
  if (o?.userData?.plantBlock) {
    const { x, y, z } = o.userData.plantBlock
    if (!isBlock(x, y, z)) return
    selection.position.set(x, y, z)
    selection.visible = true
    hovered = { x, y, z, normal }
    return
  }

  // Determine which voxel cell was hit
  const inside = hit.point.clone().addScaledVector(normal, -0.01)
  const x = worldToCell(inside.x)
  const y = worldToCell(inside.y)
  const z = worldToCell(inside.z)
  if (!isBlock(x, y, z)) return

  selection.position.set(x, y, z)
  selection.visible = true
  hovered = { x, y, z, normal }
}

const tick = () => {
  const dt = Math.min(0.05, clock.getDelta())

  // Visual effects that should continue even while dead.
  updateDeathFx(dt)
  updateDeathGibs(dt)

  const { nightFactor, dayFactor, sunHeight } = updateDayNight(dt)
  const isNight = sunHeight < -0.15

  playerStats.hitCooldown = Math.max(0, playerStats.hitCooldown - dt)
  playerStats.eatCooldown = Math.max(0, playerStats.eatCooldown - dt)

  if (!gameRunning) {
    setStatus()
    renderHealth()
    updateChessTracker()
    composer.render()
    requestAnimationFrame(tick)
    return
  }

  if (playerDead) {
    setStatus()
    renderHealth()
    updateChessTracker()
    composer.render()
    requestAnimationFrame(tick)
    return
  }

  // Scariest World mod runtime (sky monster + night stalker)
  updateScaryWorld(dt, isNight)

  if (controls.isLocked) {
    // movement
    if (AMBULANCE.active && AMBULANCE.car && (AMBULANCE.dest || AMBULANCE.phase === 'recover')) {
      const c = AMBULANCE.car

      if (AMBULANCE.phase === 'toHospital' && AMBULANCE.dest) {
        const dx0 = AMBULANCE.dest.x - c.pos.x
        const dz0 = AMBULANCE.dest.z - c.pos.z
        const dx = wrapDelta(dx0, WORLD.sizeX)
        const dz = wrapDelta(dz0, WORLD.sizeZ)
        const d = Math.hypot(dx, dz)

        const desiredYaw = Math.atan2(-dx, -dz)
        let dyaw = desiredYaw - c.yaw
        while (dyaw < -Math.PI) dyaw += Math.PI * 2
        while (dyaw > Math.PI) dyaw -= Math.PI * 2
        c.yaw += dyaw * Math.min(1, 2.2 * dt)

        const speed = 10.5
        const fx = -Math.sin(c.yaw)
        const fz = -Math.cos(c.yaw)
        c.pos.x = wrapFloat(c.pos.x + fx * speed * dt, WORLD.sizeX)
        c.pos.z = wrapFloat(c.pos.z + fz * speed * dt, WORLD.sizeZ)
        try {
          if (AMBULANCE.dest) c.pos.y = c.pos.y + (AMBULANCE.dest.y - c.pos.y) * 3.0 * dt
        } catch {
          // ignore
        }

        c.mesh.position.set(c.pos.x, c.pos.y, c.pos.z)
        c.mesh.rotation.y = c.yaw

        // Keep player seated inside the ambulance.
        applySeatToPlayer('plane', c.pos, c.yaw, { forward: -0.10, right: 0.0, up: 0.35 })
        player.velocity.set(0, 0, 0)
        player.onGround = true
        try {
          if (playerVisual) playerVisual.visible = false
        } catch {
          // ignore
        }

        if (d < 1.9) {
          AMBULANCE.phase = 'recover'
          AMBULANCE.dest = null
        }
      }

      if (AMBULANCE.phase === 'recover') {
        if (!AMBULANCE.recoverUntilMs && AMBULANCE.bed) {
          AMBULANCE.recoverUntilMs = performance.now() + 60_000
          showStatusToast('Recovering at hospital... (1 minute)', 2400)
        }

        if (AMBULANCE.bed) {
          // Lay on bed (simplified): keep position fixed.
          playerPos.set(AMBULANCE.bed.x + 0.5, AMBULANCE.bed.y + 1.2, AMBULANCE.bed.z + 0.5)
          player.velocity.set(0, 0, 0)
          player.onGround = true
          clearMovementInput()
          try {
            if (playerVisual) playerVisual.visible = false
          } catch {
            // ignore
          }
        }

        if (AMBULANCE.recoverUntilMs && performance.now() >= AMBULANCE.recoverUntilMs) {
          playerStats.hp = playerStats.maxHp
          playerStats.hitCooldown = 0
          healLeg()
          AMBULANCE.active = false
          AMBULANCE.phase = 'idle'
          AMBULANCE.car = null
          AMBULANCE.dest = null
          AMBULANCE.bed = null
          AMBULANCE.recoverUntilMs = 0
          try {
            if (playerVisual) playerVisual.visible = true
          } catch {
            // ignore
          }
          showStatusToast('Recovered! Your leg is healed.', 2200)
        }
      }
    } else if (activePlane) {
      const p = activePlane

      const steer = (Number(input.right) - Number(input.left))
      const throttle = (Number(input.forward) - Number(input.backward))
      const climb = (Number(input.jump) - Number(input.down))

      p.yaw += steer * 1.4 * dt

      // Speed (simple throttle + drag)
      p.speed += throttle * 10.0 * dt
      p.speed -= p.speed * 0.55 * dt
      p.speed = Math.max(0, Math.min(18.0, p.speed))

      // Forward direction (three.js forward is -Z when yaw=0)
      const fx = -Math.sin(p.yaw)
      const fz = -Math.cos(p.yaw)

      p.pos.x = wrapFloat(p.pos.x + fx * p.speed * dt, WORLD.sizeX)
      p.pos.z = wrapFloat(p.pos.z + fz * p.speed * dt, WORLD.sizeZ)

      // Altitude
      p.pos.y += climb * 7.5 * dt
      p.pos.y = Math.max(2.0, Math.min(WORLD.sizeY - 3, p.pos.y))

      p.mesh.position.set(p.pos.x, p.pos.y, p.pos.z)
      p.mesh.rotation.y = p.yaw
      p.mesh.rotation.z = -steer * 0.22

      // Player follows the plane (seat-aware)
      const seat = seatedTransport && seatedTransport.type === 'plane' && seatedTransport.vehicle === p ? seatedTransport.seat : null
      applySeatToPlayer('plane', p.pos, p.yaw, seat)
      player.velocity.set(0, 0, 0)
      player.onGround = true
    } else if (activeRocket) {
      const r = activeRocket

      const steer = (Number(input.right) - Number(input.left))
      const throttleIn = (Number(input.forward) - Number(input.backward))
      const climb = (Number(input.jump) - Number(input.down))

      r.yaw += steer * 1.2 * dt

      // Throttle 0..1
      r.throttle = clamp01(r.throttle + throttleIn * 0.75 * dt)

      // Horizontal velocity along forward (space is mostly drift, but keep it controllable)
      r.vel.x -= r.vel.x * 0.35 * dt
      r.vel.z -= r.vel.z * 0.35 * dt

      const fx = -Math.sin(r.yaw)
      const fz = -Math.cos(r.yaw)
      const accel = 22.0
      r.vel.x += fx * r.throttle * accel * dt
      r.vel.z += fz * r.throttle * accel * dt

      // Clamp horizontal speed
      const sp = Math.hypot(r.vel.x, r.vel.z)
      const maxSpeed = 22.0
      if (sp > maxSpeed) {
        const s = maxSpeed / sp
        r.vel.x *= s
        r.vel.z *= s
      }

      r.pos.x = wrapFloat(r.pos.x + r.vel.x * dt, WORLD.sizeX)
      r.pos.z = wrapFloat(r.pos.z + r.vel.z * dt, WORLD.sizeZ)

      // Vertical movement (Space/Shift), with a little lift from throttle.
      const lift = r.throttle * 6.5
      r.vy += climb * 14.0 * dt
      r.vy -= r.vy * 0.8 * dt
      r.pos.y += (r.vy + lift) * dt
      r.pos.y = Math.max(2.0, Math.min(WORLD.sizeY - 3, r.pos.y))

      r.mesh.position.set(r.pos.x, r.pos.y, r.pos.z)
      r.mesh.rotation.y = r.yaw
      r.mesh.rotation.z = -steer * 0.12

      // Flame visual
      try {
        if (r.flame) {
          const k = clamp01(r.throttle + Math.abs(climb) * 0.45)
          r.flame.visible = k > 0.03
          r.flame.scale.setScalar(0.4 + k * 1.25)
        }
      } catch {
        // ignore
      }

      // Player follows the rocket (seat-aware)
      const seat = seatedTransport && seatedTransport.type === 'rocket' && seatedTransport.vehicle === r ? seatedTransport.seat : null
      applySeatToPlayer('rocket', r.pos, r.yaw, seat)
      player.velocity.set(0, 0, 0)
      player.onGround = true
    } else if (activeTrain) {
      const t = activeTrain

      if (!t.falling) {
        // Train: throttle on arrows up/down, no steering (tracks are straight).
        const throttle = (Number(input.forward) - Number(input.backward))
        t.speed += throttle * 8.0 * dt
        t.speed -= t.speed * 0.7 * dt
        t.speed = Math.max(-10.0, Math.min(10.0, t.speed))

        if (regionModeEnabled()) {
          t.u += t.speed * dt
          t.pos.x = t.track.x0 + 0.5 + t.u
          t.pos.z = t.track.z + 0.5
        } else {
          t.u = wrapFloat(t.u + t.speed * dt, WORLD.sizeX)
          t.pos.x = wrapFloat(t.track.x0 + 0.5 + t.u, WORLD.sizeX)
          t.pos.z = wrapFloat(t.track.z + 0.5, WORLD.sizeZ)
        }
        t.pos.y = t.track.y

        t.yaw = t.speed >= 0 ? 0 : Math.PI
        t.mesh.position.set(t.pos.x, t.pos.y, t.pos.z)
        t.mesh.rotation.y = t.yaw
      }

      // Player follows the train (including while falling) (seat-aware)
      const seat = seatedTransport && seatedTransport.type === 'train' && seatedTransport.vehicle === t ? seatedTransport.seat : null
      applySeatToPlayer('train', t.pos, t.yaw, seat)
      player.velocity.set(0, 0, 0)
      player.onGround = true
    } else if (seatedTransport && seatedTransport.role === 'passenger') {
      // Passenger mode: autopilot to destination, and keep the player seated.
      updatePassengerAutopilot(dt)
      const v = seatedTransport.vehicle
      if (!v) {
        seatedTransport = null
        try {
          if (playerVisual) playerVisual.visible = true
        } catch {
          // ignore
        }
      } else {
        const yaw = seatedTransport.type === 'plane' ? v.yaw : v.yaw
        applySeatToPlayer(seatedTransport.type, v.pos, yaw, seatedTransport.seat)
        player.velocity.set(0, 0, 0)
        player.onGround = true
      }
    } else if (activeCar) {
      const c = activeCar

      // Steering (left/right) and throttle (up/down)
      const steer = (Number(input.right) - Number(input.left))
      const throttle = (Number(input.forward) - Number(input.backward))

      c.yaw += steer * 2.2 * dt

      // Damping
      c.vel.x -= c.vel.x * 5.0 * dt
      c.vel.z -= c.vel.z * 5.0 * dt

      // Forward direction (three.js forward is -Z when yaw=0)
      const fx = -Math.sin(c.yaw)
      const fz = -Math.cos(c.yaw)

      const carAccel = 24.0
      c.vel.x += fx * throttle * carAccel * dt
      c.vel.z += fz * throttle * carAccel * dt

      // Clamp speed
      const maxSpeed = 10.5
      const sp = Math.hypot(c.vel.x, c.vel.z)
      if (sp > maxSpeed) {
        const s = maxSpeed / sp
        c.vel.x *= s
        c.vel.z *= s
      }

      // Collide using the same AABB as the player for simplicity
      const py = c.pos.y
      let nx = c.pos.x + c.vel.x * dt
      let nz = c.pos.z + c.vel.z * dt

      // X
      if (!aabbCollides(nx, py, c.pos.z)) {
        c.pos.x = wrapFloat(nx, WORLD.sizeX)
      } else {
        c.vel.x = 0
      }

      // Z
      if (!aabbCollides(c.pos.x, py, nz)) {
        c.pos.z = wrapFloat(nz, WORLD.sizeZ)
      } else {
        c.vel.z = 0
      }

      c.mesh.position.set(c.pos.x, c.pos.y, c.pos.z)
      c.mesh.rotation.y = c.yaw

      // Player follows the car
      playerPos.set(c.pos.x, c.pos.y, c.pos.z)
      player.velocity.set(0, 0, 0)
      player.onGround = true
    } else {
      const inWater = aabbTouchesWater(playerPos.x, playerPos.y, playerPos.z)

      if (playerDead) {
        setStatus()
        renderHealth()
        updateChessTracker()
        composer.render()
        requestAnimationFrame(tick)
        return
      }

      const wasOnGround = player.onGround

      const legMul = brokenLegSpeedMul()
      const baseDamping = inWater ? 14.0 : 9.0
      const baseAccel = inWater ? 14.0 : 35.0
      const damping = baseDamping + (INJURY.brokenLeg ? (1 - legMul) * 8.0 : 0.0)
      const accel = baseAccel * legMul
      const gravity = gameMode === 'creative' ? 0.0 : inWater ? 10.0 : 28.0

      player.velocity.x -= player.velocity.x * damping * dt
      player.velocity.z -= player.velocity.z * damping * dt
      if (gameMode !== 'creative') {
        // Drag in water makes vertical movement feel heavier.
        if (inWater) {
          player.velocity.y -= player.velocity.y * 2.2 * dt
          // Swim up a bit while holding Space.
          if (input.jump) player.velocity.y += 16.0 * dt
        }

        player.velocity.y -= gravity * dt
      } else {
        // Fly: Space up, Shift down
        const flySpeed = 9.5
        const targetVy = (Number(input.jump) - Number(input.down)) * flySpeed
        player.velocity.y += (targetVy - player.velocity.y) * 14.0 * dt
      }

      const dir = new THREE.Vector3(
        Number(input.right) - Number(input.left),
        0,
        Number(input.backward) - Number(input.forward)
      )
      if (dir.lengthSq() > 0) dir.normalize()

      // Apply camera yaw to input direction
      const yaw = new THREE.Euler(0, camera.rotation.y, 0, 'YXZ')
      dir.applyEuler(yaw)

      player.velocity.x += dir.x * accel * dt
      player.velocity.z += dir.z * accel * dt

      // Broken leg: clamp and eventually force a stop.
      if (INJURY.brokenLeg) {
        const maxWalk = (inWater ? 2.8 : 6.2) * Math.max(0, legMul)
        const sp = Math.hypot(player.velocity.x, player.velocity.z)
        if (sp > Math.max(0.01, maxWalk)) {
          const s = Math.max(0.01, maxWalk) / sp
          player.velocity.x *= s
          player.velocity.z *= s
        }
        if (legMul <= 0.01) {
          player.velocity.x = 0
          player.velocity.z = 0
          clearMovementInput()
        }
      }

      const px = playerPos.x
      const py = playerPos.y
      const pz = playerPos.z

      // Axis-separated collision resolution
      let nx = px + player.velocity.x * dt
      let ny = py + player.velocity.y * dt
      let nz = pz + player.velocity.z * dt

      // X
      if (!aabbCollides(nx, py, pz)) {
        playerPos.x = nx
      } else {
        player.velocity.x = 0
      }

      // Z
      if (!aabbCollides(playerPos.x, py, nz)) {
        playerPos.z = nz
      } else {
        player.velocity.z = 0
      }

      // Y
      player.onGround = false
      if (!aabbCollides(playerPos.x, ny, playerPos.z)) {
        playerPos.y = ny
      } else {
        if (player.velocity.y < 0) player.onGround = true
        player.velocity.y = 0
      }

      if (INJURY.brokenLeg) {
        const dx = wrapDelta(playerPos.x - INJURY.lastX, WORLD.sizeX)
        const dz = wrapDelta(playerPos.z - INJURY.lastZ, WORLD.sizeZ)
        const dist = Math.hypot(dx, dz)
        if (dist > 0.0001) INJURY.distanceMoved += dist
        INJURY.lastX = playerPos.x
        INJURY.lastZ = playerPos.z
      }

      // Parkour scoring: count successful jumps when landing on the next platform.
      if (WORLD_MODS.parkourCourseChallenge && player.onGround && !wasOnGround) {
        try {
          parkourTryScoreLanding()
        } catch {
          // ignore
        }
      }

      // Fall damage when landing from 4+ blocks (survival only, no water).
      // Scales with fall distance so very high falls can kill instantly.
      // Track peak Y while airborne, then compare on landing.
      if (gameMode !== 'creative') {
        const inWaterNow = aabbTouchesWater(playerPos.x, playerPos.y, playerPos.z)
        if (!player.onGround) {
          if (wasOnGround) {
            fallPeakY = playerPos.y
          } else {
            fallPeakY = Math.max(fallPeakY, playerPos.y)
          }
        } else if (!wasOnGround && !inWaterNow) {
          const fallDist = fallPeakY - playerPos.y
          if (fallDist >= 4) {
            // HP is stored in half-hearts (20 = 10 hearts).
            // Map 4 blocks -> 2 HP damage (1 heart), then +2 HP per extra block.
            const dmg = Math.max(2, Math.floor((fallDist - 3) * 2))
            playerStats.hp = Math.max(0, playerStats.hp - dmg)
            playerStats.hitCooldown = Math.max(playerStats.hitCooldown, 0.35)
            if (playerStats.hp <= 0) {
              die({ reason: 'fall', fallDist })
            } else {
              if (fallDist >= 7) breakLeg()
            }
          }
        }
      }

      if (gameMode !== 'creative' && player.onGround && input.jump) {
        player.velocity.y = 10.5
        player.onGround = false
      }
    }

    // No world-edge barrier: allow walking past the generated world bounds.
    // If you fall into the void, respawn.
    if (playerPos.y < -30) die({ reason: 'void' })

    // Region swapping: when you walk into the void past the world edge, load a new region.
    // Walking back restores the previous region and your last saved X/Y/Z there.
    if (MP.connected) {
      maybeRequestWorldShift()
    } else if (activeTrain) {
      maybeSwitchRegionWithTrain(activeTrain)
    } else if (seatedTransport && seatedTransport.type === 'train') {
      maybeSwitchRegionWithTrain(seatedTransport.vehicle)
    } else {
      maybeSwitchRegionWithPlayer()
    }

    // Autosave while playing
    if (!tick._stateTimer) tick._stateTimer = 0
    tick._stateTimer += dt
    if (tick._stateTimer >= 2.5) {
      tick._stateTimer = 0
      saveGameState()
    }
  }

  // AI buddy: update after player movement.
  try {
    updateAiBuddy(dt)
  } catch {
    // ignore
  }

  // Natural disasters (random; 60 seconds each)
  updateNaturalDisasters(dt)

  // Train derailments: if rails are destroyed (e.g. meteors/tornado), trains fall and explode.
  updateTrains(dt)

  // Survival underwater bubbles / drowning
  updateBreath(dt)

  // Survival food/hunger
  updateFood(dt)

  // Tornado escape cooldown
  tornadoImmunityT = Math.max(0, tornadoImmunityT - dt)
  if (!DISASTER.active || DISASTER.type !== 'tornado') {
    tornadoGrabbed = false
    tornadoEscapeHeld = 0
    tornadoEscapeToastT = 0
  }

  // Mobs update
  if (!WORLD_MODS.parkourCourseChallenge) {
    mobs.update(dt, playerPos, {
      dealDamageToPlayer: (dmg) => {
        if (gameMode === 'creative') return
        if (playerStats.hitCooldown > 0) return
        playerStats.hp = Math.max(0, playerStats.hp - dmg)
        playerStats.hitCooldown = 0.35
        if (playerStats.hp <= 0) {
          die({ reason: 'mob' })
        }
      },
      onExplosion: (ev) => {
        if (!ev || typeof ev !== 'object') return
        if (ev.kind === 'creeper') {
          carveCreeperCrater(ev.pos, ev.radius)
        }
      },
      isNight,
    })

    // Daylight burning for monsters
    mobs.applyDaylight(dt, sunHeight)
  }

  // Items update + pickup
  items.update(dt)
  const picked = items.pickupNear(playerPos, 1.0)
  if (picked > 0) playerStats.apples += picked

  // Animal chess update (autoplay)
  chess.update(dt)
  if (chess.consumeDirty()) saveGameState(true)

  // Multiplayer: send our position at a modest rate.
  if (MP.connected) {
    const now = performance.now()
    if (now - MP.lastPosSentAt > 80) {
      MP.lastPosSentAt = now
      mpSend({
        type: 'pos',
        pos: {
          x: Number(playerPos.x.toFixed(3)),
          y: Number(playerPos.y.toFixed(3)),
          z: Number(playerPos.z.toFixed(3)),
          yaw: Number(camera.rotation.y.toFixed(4)),
        },
      })
    }
  }

  // Night spawning: keep some extra monsters around (no monsters in morning/day)
  if (controls.isLocked && !WORLD_MODS.parkourCourseChallenge) {
    // Peaceful difficulty: no hostiles (keep animals/villagers).
    if (difficulty === 'peaceful') {
      mobs.despawnKinds(['zombie', 'skeleton', 'spider', 'creeper'])
    } else {
    if (!tick._spawnTimer) tick._spawnTimer = 0
    tick._spawnTimer += dt
    const desiredMonsters = Math.floor(lerp(2, 12, clamp01((nightFactor - 0.25) / 0.75)))

    // Only spawn when it's clearly night (prevents spawns during dawn/morning)
    const isNight = sunHeight < -0.15
    if (!isNight) tick._spawnTimer = 0

    if (isNight && tick._spawnTimer > 2.0) {
      tick._spawnTimer = 0
      const zombies = mobs.count('zombie')
      const skeletons = mobs.count('skeleton')
      const spiders = mobs.count('spider')
      const creepers = mobs.count('creeper')
      const current = zombies + skeletons + spiders + creepers
      if (current < desiredMonsters) {
        // Ensure creepers actually show up by reserving some of the cap.
        const desiredCreepers = Math.min(4, Math.max(1, Math.floor(desiredMonsters * 0.22)))
        const kind = creepers < desiredCreepers
          ? 'creeper'
          : (() => {
              const r = Math.random()
              return r < 0.46 ? 'zombie' : r < 0.74 ? 'skeleton' : 'spider'
            })()
        mobs.spawn(kind, playerPos)
      }
    }

    // Day cleanup: despawn far monsters so mornings feel safer
    if (!isNight) {
      mobs.despawnKindFarFrom('zombie', playerPos, 28, 2)
      mobs.despawnKindFarFrom('skeleton', playerPos, 28, 2)
      mobs.despawnKindFarFrom('spider', playerPos, 28, 2)
      mobs.despawnKindFarFrom('creeper', playerPos, 28, 2)
    }
    }
  }

  // Village alarm: warn when hostiles enter the village
  updateVillageMonsterAlarm(dt)

  // Camera + character placement
  const head = new THREE.Vector3(playerPos.x, playerPos.y + eyeHeight, playerPos.z)
  camera.position.copy(head)

  if (thirdPerson) {
    const back = new THREE.Vector3()
    camera.getWorldDirection(back)
    // Move camera back and slightly up
    camera.position.addScaledVector(back, -4.5)
    camera.position.y += 1.4
  }

  // Apply any camera shake (earthquakes)
  if (DISASTER.active && DISASTER.type === 'earthquake') camera.position.add(DISASTER.shake)

  playerVisual.position.set(playerPos.x, playerPos.y + player.height / 2, playerPos.z)
  playerVisual.visible = thirdPerson

  // Steve animation (3rd person)
  if (thirdPerson && playerVisual.userData?.parts) {
    // face the camera yaw
    playerVisual.rotation.y = camera.rotation.y

    const parts = playerVisual.userData.parts
    const speed = Math.min(1.25, Math.hypot(player.velocity.x, player.velocity.z) / 6)
    if (!tick._walkTime) tick._walkTime = 0
    tick._walkTime += dt * (0.8 + speed * 7.0)
    const swing = Math.sin(tick._walkTime) * 0.95 * speed

    parts.leftArmPivot.rotation.x = swing
    parts.rightArmPivot.rotation.x = -swing
    parts.leftLegPivot.rotation.x = -swing
    parts.rightLegPivot.rotation.x = swing

    // subtle bob
    playerVisual.position.y += Math.abs(Math.sin(tick._walkTime)) * 0.02 * speed
  }

  updateSelection()

  // Hold right-click to build blocks continuously
  placeCooldown = Math.max(0, placeCooldown - dt)
  if (controls.isLocked && input.placeHeld && placeCooldown <= 0) {
    if (tryPlaceHovered()) placeCooldown = 0.12
  }

  setStatus()
  renderHealth()
  updateChessTracker()
  updateUnderwaterTint()
  composer.render()
  requestAnimationFrame(tick)
}

const normalizeAngle = (a) => {
  let n = a
  while (n <= -Math.PI) n += Math.PI * 2
  while (n > Math.PI) n -= Math.PI * 2
  return n
}

// In-world beacon beam that marks the chess board location.
const chessBeacon = (() => {
  const height = 90
  const geo = new THREE.CylinderGeometry(0.18, 0.18, height, 12, 1, true)
  const mat = new THREE.MeshBasicMaterial({
    color: 0x7df9ff,
    transparent: true,
    opacity: 0.22,
  depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.renderOrder = 999
  mesh.position.set(0, height / 2, 0)
  scene.add(mesh)

  // soft glow at the base
  const glow = new THREE.PointLight(0x7df9ff, 0.0, 18, 2)
  glow.position.set(0, 2.5, 0)
  mesh.add(glow)

  return { mesh, mat, glow, height }
})()

const getChessBoardCenter = () => {
  if (!chess?.active) return null

  const size = chess.squareSize ?? 1
  const ox = chess.boardOrigin?.x ?? 0
  const oy = chess.boardY ?? 0
  const oz = chess.boardOrigin?.z ?? 0
  const gx = chess.group?.position?.x ?? 0
  const gz = chess.group?.position?.z ?? 0

  // boardOrigin is a1 center; add 3.5 squares to reach center.
  return new THREE.Vector3(ox + 3.5 * size + gx, oy, oz + 3.5 * size + gz)
}

const updateChessTracker = () => {
  const target = getChessBoardCenter()
  if (!target) {
    trackerEl.innerHTML = ''
    trackerEl.classList.remove('visible')

    chessBeacon.mesh.visible = false
    return
  }

  trackerEl.classList.add('visible')

  const dx = target.x - playerPos.x
  const dz = target.z - playerPos.z
  const dist = Math.hypot(dx, dz)

  // Forward direction of camera, flattened to XZ.
  const fwd = new THREE.Vector3()
  camera.getWorldDirection(fwd)
  const fwdLen = Math.hypot(fwd.x, fwd.z) || 1
  const fwdAngle = Math.atan2(fwd.x / fwdLen, fwd.z / fwdLen)
  const toAngle = Math.atan2(dx, dz)
  const delta = normalizeAngle(toAngle - fwdAngle)
  const deg = (delta * 180) / Math.PI

  const hint = dist < 2.5 ? 'You are at the chess board' : `Chess board • ${dist.toFixed(1)}m`

  trackerEl.innerHTML = `
    <div class="tracker-arrow" style="transform: rotate(${deg.toFixed(1)}deg)"></div>
    <div class="tracker-text">${hint}</div>
  `

  // Update beacon beam
  chessBeacon.mesh.visible = true
  chessBeacon.mesh.position.set(target.x, chessBeacon.height / 2, target.z)
  const pulse = 0.75 + 0.25 * Math.sin(performance.now() / 260)
  chessBeacon.mat.opacity = 0.16 + 0.12 * pulse
  chessBeacon.glow.intensity = 0.35 + 0.55 * pulse
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)

  composer.setPixelRatio(renderer.getPixelRatio())
  composer.setSize(window.innerWidth, window.innerHeight)
  ssaoPass.setSize(window.innerWidth, window.innerHeight)
  bloomPass.setSize(window.innerWidth, window.innerHeight)
  smaaPass.setSize(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio())
})

const start = async () => {
  // Ask for a player name once (if not logged in).
  ensurePlayerDisplayName()

  // Prefer server-side save if logged in.
  if (authToken) {
    const ok = await validateToken()
    if (!ok) {
      setAuthMessage('Log in to enable server saves.', { error: false })
      showAuth()
    } else {
      hideAuth()
    }
  } else {
    setAuthMessage('Log in to enable server saves.', { error: false })
    showAuth()
  }

  const serverLoaded = await loadServerSave()
  if (!serverLoaded) {
    rebuildAllChunks()
    const resumed = loadGameState(currentSlot)
    if (!resumed) spawn()
  }

  applyAppearanceToPlayer()

  // Multiplayer is optional; it will retry if the WS server isn't running.
  if (MP.room) connectMultiplayer()

  mobs.seed(playerPos, { animals: true, zombies: false })
  renderCollection()

  // Push a save soon after start (helps first-time users create a server save)
  scheduleServerSave()

  // Start at the main menu; player enters world via Play.
  showMenu()
  tick()
}

start()
