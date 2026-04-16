import * as THREE from 'three'
import {
  MSENS, FMOD,
  resolveJoints, genderMods, computeFat, skinR,
  computeTorsoSections, computeArmSections, computeLegSections,
  createTorsoDisplacement, createArmDisplacement, createLegDisplacement,
} from '@bela/body-engine'

// ── Dynamic materials (disposed on each rebuild) ──
let _dynMats = []

// ── Deterministic pseudo-random for consistent fiber placement ──
let _s = 0
function pr() {
  _s++
  let x = Math.sin(_s * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}
function prReset() { _s = 0 }

// ════════��══════════════════════════════════════════════
//  PROCEDURAL TEXTURE GENERATION
// ═════════════════��════════════════��════════════════════

function makeFiberTexture(hue, sat, lit) {
  const w = 256, h = 256
  const cv = document.createElement('canvas')
  cv.width = w; cv.height = h
  const c = cv.getContext('2d')

  // Base color fill
  c.fillStyle = `hsl(${hue},${sat}%,${lit}%)`
  c.fillRect(0, 0, w, h)

  // Primary fiber striations — vertical lines that map to
  // longitude on sphere UVs, running along muscle length
  for (let x = 0; x < w; x += 1.2 + pr() * 1.8) {
    const lv = lit + (pr() - 0.5) * 16
    const sv = sat + (pr() - 0.5) * 10
    const hv = hue + (pr() - 0.5) * 8
    const a = 0.12 + pr() * 0.6
    c.strokeStyle = `hsla(${hv},${sv}%,${lv}%,${a})`
    c.lineWidth = 0.6 + pr() * 2.2
    c.beginPath()
    c.moveTo(x, 0)
    for (let y = 0; y <= h; y += 5 + pr() * 3) {
      c.lineTo(x + (pr() - 0.5) * 1.4, y)
    }
    c.stroke()
  }

  // Fascicle boundaries — thicker, darker dividing lines
  for (let x = 5; x < w; x += 9 + pr() * 10) {
    c.strokeStyle = `hsla(${hue},${Math.max(0, sat - 12)}%,${Math.max(5, lit - 14)}%,0.4)`
    c.lineWidth = 1.0 + pr() * 0.8
    c.beginPath()
    c.moveTo(x, 0)
    for (let y = 0; y <= h; y += 7) {
      c.lineTo(x + (pr() - 0.5) * 0.7, y)
    }
    c.stroke()
  }

  // Subtle highlights for specular fiber sheen
  for (let x = 0; x < w; x += 3 + pr() * 5) {
    c.strokeStyle = `hsla(${hue + 5},${Math.max(0, sat - 8)}%,${Math.min(100, lit + 20)}%,0.08)`
    c.lineWidth = 0.3 + pr() * 0.7
    c.beginPath()
    c.moveTo(x, 0)
    for (let y = 0; y <= h; y += 7) {
      c.lineTo(x + (pr() - 0.5) * 0.3, y)
    }
    c.stroke()
  }

  const tex = new THREE.CanvasTexture(cv)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

function makeBumpMap() {
  const w = 256, h = 256
  const cv = document.createElement('canvas')
  cv.width = w; cv.height = h
  const c = cv.getContext('2d')

  // Neutral gray base
  c.fillStyle = '#808080'
  c.fillRect(0, 0, w, h)

  // Vertical ridges — creates surface relief for fiber look
  for (let x = 0; x < w; x += 1.5 + pr() * 2) {
    const v = 128 + Math.sin(x * 0.45) * 38 + (pr() - 0.5) * 22
    c.strokeStyle = `rgb(${v},${v},${v})`
    c.lineWidth = 0.8 + pr() * 2.2
    c.beginPath()
    c.moveTo(x, 0)
    for (let y = 0; y <= h; y += 5) {
      c.lineTo(x + (pr() - 0.5) * 0.6, y)
    }
    c.stroke()
  }

  // Deep fascicle grooves
  for (let x = 4; x < w; x += 10 + pr() * 9) {
    c.strokeStyle = 'rgb(45,45,45)'
    c.lineWidth = 0.9 + pr() * 0.4
    c.beginPath()
    c.moveTo(x, 0)
    for (let y = 0; y <= h; y += 7) {
      c.lineTo(x + (pr() - 0.5) * 0.4, y)
    }
    c.stroke()
  }

  const tex = new THREE.CanvasTexture(cv)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

// ════════════════════════════════��══════════════════════
//  CACHED MATERIALS & GEOMETRY
// ═══���════════════════════════════��══════════════════════

let _mats = null

function initAssets() {
  if (_mats) return _mats
  prReset()

  const textures = {
    deep: makeFiberTexture(355, 64, 20),
    mid:  makeFiberTexture(350, 70, 28),
    surf: makeFiberTexture(4, 66, 36),
    lite: makeFiberTexture(6, 58, 42),
  }
  const bump = makeBumpMap()

  const mm = (map, h, s, l, rough = 0.62) => new THREE.MeshStandardMaterial({
    map,
    bumpMap: bump,
    bumpScale: 0.2,
    roughness: rough,
    metalness: 0.02,
    emissive: new THREE.Color().setHSL(h, s * 0.3, l * 0.06),
    emissiveIntensity: 0.22,
  })

  _mats = {
    deep: mm(textures.deep, 0.98, 0.64, 0.20, 0.68),
    mid:  mm(textures.mid,  0.97, 0.70, 0.28, 0.62),
    surf: mm(textures.surf, 0.01, 0.66, 0.36, 0.56),
    lite: mm(textures.lite, 0.02, 0.58, 0.42, 0.52),
    tend: new THREE.MeshStandardMaterial({
      color: new THREE.Color().setHSL(0.07, 0.18, 0.60),
      roughness: 0.32, metalness: 0.01,
      emissive: new THREE.Color().setHSL(0.07, 0.08, 0.04),
      emissiveIntensity: 0.1,
    }),
    skin: new THREE.MeshStandardMaterial({
      color: new THREE.Color().setHSL(0.08, 0.32, 0.56),
      roughness: 0.42, metalness: 0.01,
    }),
    fascia: new THREE.MeshStandardMaterial({
      color: new THREE.Color().setHSL(0.06, 0.12, 0.64),
      roughness: 0.28, metalness: 0.01,
      transparent: true, opacity: 0.55,
    }),
  }
  return _mats
}

// Higher-resolution shared geometry
const GEO = new THREE.SphereGeometry(1, 32, 24)
const CYL = new THREE.CylinderGeometry(1, 1, 1, 20)

// ══════════════════════════════��════════════════════════
//  MESH HELPERS
// ══════════��════════════���═══════════════════════════════

// Generates a smooth continuous mesh from elliptical cross-sections.
// sections: [{y, cx, cz, rx, rz}, ...] — height, center XZ, radii XZ
// displaceFn: optional (x, y, z, nx, ny, nz, angle, v) => offset along normal
// Returns a THREE.Mesh with one seamless surface.
function createLoftedMesh(sections, mat, rs = 24, displaceFn = null, subdivisions = 0) {
  // Subdivide: insert interpolated rings between each defined cross-section
  let sects = sections
  if (subdivisions > 0) {
    sects = []
    for (let i = 0; i < sections.length - 1; i++) {
      sects.push(sections[i])
      const a = sections[i], b = sections[i + 1]
      for (let s = 1; s <= subdivisions; s++) {
        const t = s / (subdivisions + 1)
        sects.push({
          y:  a.y  + (b.y  - a.y)  * t,
          cx: a.cx + (b.cx - a.cx) * t,
          cz: (a.cz || 0) + ((b.cz || 0) - (a.cz || 0)) * t,
          rx: a.rx + (b.rx - a.rx) * t,
          rz: a.rz + (b.rz - a.rz) * t,
        })
      }
    }
    sects.push(sections[sections.length - 1])
  }
  const n = sects.length
  const pos = [], uvs = [], idx = []
  for (let i = 0; i < n; i++) {
    const s = sects[i]
    const v = i / (n - 1) // 0..1 along length
    for (let j = 0; j <= rs; j++) {
      const u = j / rs // 0..1 around circumference
      const a = u * Math.PI * 2
      const cos = Math.cos(a), sin = Math.sin(a)
      let x = s.cx + cos * s.rx
      let y = s.y
      let z = s.cz + sin * s.rz
      // Outward normal direction for this vertex (on ellipse)
      const nx = cos / s.rx, nz = sin / s.rz
      const nLen = Math.sqrt(nx * nx + nz * nz)
      const nnx = nx / nLen, nnz = nz / nLen
      // Apply displacement along normal
      if (displaceFn) {
        const d = displaceFn(x, y, z, nnx, 0, nnz, a, v)
        x += nnx * d
        z += nnz * d
      }
      pos.push(x, y, z)
      uvs.push(u, v)
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < rs; j++) {
      const a = i * (rs + 1) + j, b = a + 1
      const c = (i + 1) * (rs + 1) + j, d = c + 1
      idx.push(a, c, d, a, d, b)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return new THREE.Mesh(geo, mat)
}

// ════��══════════════════════════════════════════════════
//  PROCEDURAL SKIN TEXTURES
// ��══════════════════════════════════════════════════════

// Procedural skin normal map — pores, micro-detail, vein network
function createSkinNormalMap(bodyFat) {
  const def = Math.max(0, Math.min(1, (22 - bodyFat) / 14))
  const w = 512, h = 512
  const cv = document.createElement('canvas')
  cv.width = w; cv.height = h
  const c = cv.getContext('2d')

  // Base neutral normal (pointing up: R=128, G=128, B=255)
  c.fillStyle = 'rgb(128, 128, 255)'
  c.fillRect(0, 0, w, h)

  // Skin pore texture — tiny bumps everywhere
  for (let i = 0; i < 3000; i++) {
    const px = Math.random() * w
    const py = Math.random() * h
    const r = 128 + (Math.random() - 0.5) * 20
    const g = 128 + (Math.random() - 0.5) * 20
    c.fillStyle = `rgb(${r}, ${g}, 250)`
    c.fillRect(px, py, 1.5, 1.5)
  }

  // Vein-like ridges (more prominent at low BF)
  if (def > 0.2) {
    const veinCount = Math.floor(8 * def)
    for (let v = 0; v < veinCount; v++) {
      const startX = Math.random() * w
      const startY = Math.random() * h
      c.strokeStyle = `rgba(${148 + def * 20}, 128, 245, ${0.3 * def})`
      c.lineWidth = 1 + def * 1.5
      c.beginPath()
      c.moveTo(startX, startY)
      let vx = startX, vy = startY
      for (let s = 0; s < 15; s++) {
        vx += (Math.random() - 0.5) * 20
        vy += 10 + Math.random() * 15
        c.lineTo(vx, vy)
      }
      c.stroke()
    }
  }

  // Muscle contour lines (subtle directional normal shifts)
  if (def > 0.3) {
    for (let y = 0; y < h; y += 30 + Math.random() * 20) {
      const intensity = 128 + def * 15
      c.strokeStyle = `rgba(${intensity}, 120, 248, ${0.15 * def})`
      c.lineWidth = 2 + def
      c.beginPath()
      c.moveTo(0, y)
      for (let x = 0; x < w; x += 10) {
        c.lineTo(x, y + Math.sin(x * 0.05) * 3)
      }
      c.stroke()
    }
  }

  const tex = new THREE.CanvasTexture(cv)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(2, 3)
  return tex
}

// Procedural skin color map — subtle color variation, muscle shadows
function createSkinColorMap(bodyFat) {
  const def = Math.max(0, Math.min(1, (22 - bodyFat) / 14))
  const w = 512, h = 512
  const cv = document.createElement('canvas')
  cv.width = w; cv.height = h
  const c = cv.getContext('2d')

  // Base skin color
  c.fillStyle = 'hsl(20, 40%, 72%)'
  c.fillRect(0, 0, w, h)

  // Subtle warm/cool color variation (subsurface scattering approximation)
  for (let i = 0; i < 40; i++) {
    const px = Math.random() * w
    const py = Math.random() * h
    const warm = Math.random() > 0.5
    c.fillStyle = warm
      ? `hsla(12, 50%, 68%, 0.08)`
      : `hsla(220, 20%, 72%, 0.05)`
    c.beginPath()
    c.arc(px, py, 20 + Math.random() * 40, 0, Math.PI * 2)
    c.fill()
  }

  // Muscle shadow lines (more visible at low BF)
  if (def > 0.2) {
    for (let i = 0; i < Math.floor(15 * def); i++) {
      const y = Math.random() * h
      c.strokeStyle = `hsla(20, 30%, 58%, ${0.06 * def})`
      c.lineWidth = 2 + Math.random() * 3
      c.beginPath()
      c.moveTo(0, y)
      for (let x = 0; x < w; x += 8) {
        c.lineTo(x, y + (Math.random() - 0.5) * 4)
      }
      c.stroke()
    }
  }

  // Vein shadows (blue-ish, at very low BF)
  if (def > 0.5) {
    for (let v = 0; v < Math.floor(6 * def); v++) {
      let vx = Math.random() * w, vy = Math.random() * h
      c.strokeStyle = `hsla(210, 30%, 55%, ${0.04 * def})`
      c.lineWidth = 1 + def
      c.beginPath()
      c.moveTo(vx, vy)
      for (let s = 0; s < 10; s++) {
        vx += (Math.random() - 0.5) * 15
        vy += 8 + Math.random() * 12
        c.lineTo(vx, vy)
      }
      c.stroke()
    }
  }

  const tex = new THREE.CanvasTexture(cv)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(2, 3)
  return tex
}

// ═══════════════════════════════════════════════════════
//  MESH PLACEMENT HELPERS
// ═══════════════════════════════════════════════════════

function part(geo, mat, sx, sy, sz, px, py, pz, rx, ry, rz) {
  const m = new THREE.Mesh(geo, mat)
  m.scale.set(sx, sy, sz)
  m.position.set(px, py, pz)
  if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0)
  return m
}

// Creates a bundle of fiber-like meshes grouped together.
// n = number of fiber strands. Fibers spread perpendicular
// to the muscle's longest axis, creating visible separation.
function muscle(geo, mat, n, sx, sy, sz, px, py, pz, rx, ry, rz) {
  if (n <= 1) return part(geo, mat, sx, sy, sz, px, py, pz, rx, ry, rz)

  const grp = new THREE.Group()
  grp.position.set(px, py, pz)
  if (rx || ry || rz) grp.rotation.set(rx || 0, ry || 0, rz || 0)

  // Determine fiber direction from longest scaled axis
  const yDom = sy >= sx && sy >= sz
  const xDom = sx > sy && sx >= sz

  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1) - 0.5) * 2  // -1 to 1
    const m = new THREE.Mesh(geo, mat)

    // Thin factor: each fiber is thinner perpendicular to main axis
    const thin = 0.48 + 0.42 / n
    let fsx, fsy, fsz, ox = 0, oy = 0, oz = 0

    if (yDom) {
      // Fibers along Y — spread in X, slight Z jitter
      fsx = sx * thin * (0.86 + pr() * 0.28)
      fsy = sy * (0.86 + pr() * 0.28)
      fsz = sz * thin * (0.86 + pr() * 0.28)
      ox = t * sx * 0.40 + (pr() - 0.5) * sx * 0.08
      oz = (pr() - 0.5) * sz * 0.18
    } else if (xDom) {
      // Fibers along X — spread in Y
      fsx = sx * (0.86 + pr() * 0.28)
      fsy = sy * thin * (0.86 + pr() * 0.28)
      fsz = sz * thin * (0.86 + pr() * 0.28)
      oy = t * sy * 0.40 + (pr() - 0.5) * sy * 0.08
      oz = (pr() - 0.5) * sz * 0.18
    } else {
      // Fibers along Z — spread in X
      fsx = sx * thin * (0.86 + pr() * 0.28)
      fsy = sy * thin * (0.86 + pr() * 0.28)
      fsz = sz * (0.86 + pr() * 0.28)
      ox = t * sx * 0.40 + (pr() - 0.5) * sx * 0.08
      oy = (pr() - 0.5) * sy * 0.18
    }

    m.scale.set(fsx, fsy, fsz)
    m.position.set(ox, oy, oz)
    grp.add(m)
  }
  return grp
}

// ═════���═════════════════════════════════════════════════
//  SKELETON HELPERS (Three.js Vector3 wrappers)
// ══════════��════════════════════════════════════════════

const _v = (x, y, z) => new THREE.Vector3(x, y, z)
const _up = new THREE.Vector3(0, 1, 0)

function dirToRot(dir) {
  const d = dir.clone().normalize()
  const q = new THREE.Quaternion().setFromUnitVectors(_up, d)
  const e = new THREE.Euler().setFromQuaternion(q)
  return [e.x, e.y, e.z]
}

function swapLR(s) {
  if (s.endsWith('_L')) return s.slice(0, -2) + '_R'
  if (s.endsWith('_R')) return s.slice(0, -2) + '_L'
  return s
}

// Convert plain {x,y,z} joints from body-engine to THREE.Vector3
function toVector3Joints(plainJoints) {
  const J = {}
  for (const k in plainJoints) {
    const p = plainJoints[k]
    J[k] = new THREE.Vector3(p.x, p.y, p.z)
  }
  return J
}

// ══���════════════════════════════════════════════════════
//  MUSCLE DEFINITIONS
// ════════════════════���══════════════════════════════════

// Each: { o: origin bone, i: insertion bone, oOff/iOff: [x,y,z] offset from joint,
//         rx/rz: base cross-section radii, n: fiber count, mat: material key,
//         grp: 'ub'|'lb'|'core', bi: true for bilateral }
// Muscles are placed at the midpoint between (o+oOff) and (i+iOff),
// oriented along the line between them, with Y-scale = half the distance.

const MUSCLES = [
  // ── NECK ──
  { o:'neck', i:'clavicle_L', oOff:[0,0,0.018], iOff:[0,0,0.01], rx:0.028, rz:0.025, n:3, mat:'mid', grp:'ub', bi:true },
  { o:'neck', i:'spine_upper', oOff:[0,-0.02,-0.012], iOff:[0,0.02,-0.012], rx:0.020, rz:0.020, n:2, mat:'deep', grp:'ub', bi:true },

  // ── TRAPEZIUS ──
  { o:'head', i:'clavicle_L', oOff:[0,-0.20,-0.03], iOff:[0,0,-0.02], rx:0.050, rz:0.08, n:5, mat:'deep', grp:'ub', bi:true },
  { o:'spine_upper', i:'shoulder_L', oOff:[0,-0.04,-0.06], iOff:[0,0,-0.04], rx:0.038, rz:0.06, n:4, mat:'mid', grp:'ub', bi:true },
  { o:'spine_mid', i:'shoulder_L', oOff:[0,0.04,-0.06], iOff:[0,0,-0.03], rx:0.035, rz:0.04, n:3, mat:'deep', grp:'ub', bi:true },

  // ── DELTOIDS (3 heads) ──
  { o:'clavicle_L', i:'elbow_L', oOff:[0,0,0.02], iOff:[0,0.12,0.02], rx:0.050, rz:0.050, n:4, mat:'surf', grp:'ub', bi:true },
  { o:'shoulder_L', i:'elbow_L', oOff:[-0.02,0,0], iOff:[0,0.10,0], rx:0.058, rz:0.058, n:5, mat:'lite', grp:'ub', bi:true },
  { o:'shoulder_L', i:'elbow_L', oOff:[0,0,-0.03], iOff:[0,0.12,-0.02], rx:0.045, rz:0.050, n:4, mat:'mid', grp:'ub', bi:true },

  // ── PECTORALS ──
  { o:'spine_upper', i:'shoulder_L', oOff:[-0.04,-0.05,0.065], iOff:[0.02,-0.01,0.02], rx:0.040, rz:0.075, n:6, mat:'surf', grp:'ub', bi:true },
  { o:'spine_upper', i:'shoulder_L', oOff:[-0.04,-0.11,0.065], iOff:[0.02,-0.03,0.02], rx:0.045, rz:0.068, n:5, mat:'lite', grp:'ub', bi:true },

  // ── SERRATUS ANTERIOR ──
  { o:'spine_mid', i:'shoulder_L', oOff:[-0.10,-0.02,0.01], iOff:[0.08,0.02,-0.01], rx:0.012, rz:0.028, n:2, mat:'deep', grp:'ub', bi:true },
  { o:'spine_mid', i:'shoulder_L', oOff:[-0.10,-0.05,0.01], iOff:[0.08,-0.01,-0.01], rx:0.012, rz:0.028, n:2, mat:'deep', grp:'ub', bi:true },
  { o:'spine_mid', i:'shoulder_L', oOff:[-0.10,-0.08,0.01], iOff:[0.08,-0.04,-0.01], rx:0.012, rz:0.028, n:2, mat:'deep', grp:'ub', bi:true },

  // ── LATS ──
  { o:'spine_upper', i:'shoulder_L', oOff:[-0.04,0,-0.06], iOff:[0.04,-0.02,-0.03], rx:0.055, rz:0.070, n:6, mat:'deep', grp:'ub', bi:true },
  { o:'spine_mid', i:'root', oOff:[-0.04,0.02,-0.05], iOff:[-0.06,-0.02,-0.04], rx:0.045, rz:0.050, n:4, mat:'deep', grp:'ub', bi:true },

  // ── INFRASPINATUS / TERES ──
  { o:'spine_upper', i:'shoulder_L', oOff:[-0.06,-0.02,-0.06], iOff:[0,-0.01,-0.04], rx:0.040, rz:0.042, n:4, mat:'mid', grp:'ub', bi:true },
  { o:'spine_mid', i:'shoulder_L', oOff:[-0.10,0.06,-0.04], iOff:[0.04,0,-0.03], rx:0.032, rz:0.035, n:3, mat:'deep', grp:'ub', bi:true },

  // ── ERECTOR SPINAE ──
  { o:'root', i:'spine_upper', oOff:[-0.025,0,-0.07], iOff:[-0.025,0,-0.06], rx:0.030, rz:0.040, n:4, mat:'deep', grp:'core', bi:true },
  { o:'root', i:'spine_mid', oOff:[-0.012,0,-0.08], iOff:[-0.012,0,-0.07], rx:0.016, rz:0.024, n:2, mat:'mid', grp:'core', bi:true },

  // ── BICEPS ──
  { o:'shoulder_L', i:'elbow_L', oOff:[0,-0.02,0.035], iOff:[0,0.02,0.030], rx:0.042, rz:0.042, n:4, mat:'surf', grp:'ub', bi:true },
  { o:'shoulder_L', i:'elbow_L', oOff:[0,-0.01,0.005], iOff:[0,0.02,0.008], rx:0.036, rz:0.036, n:3, mat:'deep', grp:'ub', bi:true },

  // ── TRICEPS ──
  { o:'shoulder_L', i:'elbow_L', oOff:[0,0,-0.035], iOff:[0,0.02,-0.030], rx:0.038, rz:0.040, n:4, mat:'mid', grp:'ub', bi:true },
  { o:'shoulder_L', i:'elbow_L', oOff:[-0.02,0.02,-0.025], iOff:[-0.01,0.03,-0.020], rx:0.028, rz:0.032, n:3, mat:'lite', grp:'ub', bi:true },
  { o:'shoulder_L', i:'elbow_L', oOff:[0,0.04,-0.020], iOff:[0,0.02,-0.018], rx:0.022, rz:0.028, n:2, mat:'deep', grp:'ub', bi:true },

  // ── FOREARMS ──
  { o:'elbow_L', i:'wrist_L', oOff:[0,0,0.018], iOff:[0,0,0.010], rx:0.032, rz:0.030, n:3, mat:'mid', grp:'ub', bi:true },
  { o:'elbow_L', i:'wrist_L', oOff:[0,0.01,0.025], iOff:[0,0,0.015], rx:0.028, rz:0.028, n:3, mat:'deep', grp:'ub', bi:true },
  { o:'elbow_L', i:'wrist_L', oOff:[0,0,-0.018], iOff:[0,0,-0.010], rx:0.026, rz:0.026, n:3, mat:'deep', grp:'ub', bi:true },

  // ── GLUTES ──
  { o:'root', i:'hip_L', oOff:[-0.02,0,-0.04], iOff:[0,-0.08,-0.02], rx:0.050, rz:0.035, n:1, mat:'deep', grp:'lb', bi:true },
  { o:'root', i:'hip_L', oOff:[-0.06,0.02,-0.02], iOff:[-0.02,0,-0.01], rx:0.032, rz:0.025, n:1, mat:'mid', grp:'lb', bi:true },
  { o:'root', i:'hip_L', oOff:[-0.05,0.04,-0.015], iOff:[-0.01,0.01,-0.008], rx:0.020, rz:0.016, n:1, mat:'deep', grp:'lb', bi:true },

  // ── QUADRICEPS ──
  { o:'hip_L', i:'knee_L', oOff:[0,-0.02,0.04], iOff:[0,0.02,0.035], rx:0.046, rz:0.046, n:5, mat:'surf', grp:'lb', bi:true },
  { o:'hip_L', i:'knee_L', oOff:[-0.03,-0.02,0.02], iOff:[-0.02,0.02,0.015], rx:0.042, rz:0.044, n:5, mat:'mid', grp:'lb', bi:true },
  { o:'hip_L', i:'knee_L', oOff:[0.02,-0.10,0.030], iOff:[0.01,0.02,0.025], rx:0.036, rz:0.038, n:4, mat:'lite', grp:'lb', bi:true },
  { o:'hip_L', i:'knee_L', oOff:[0,-0.02,0.015], iOff:[0,0.02,0.012], rx:0.040, rz:0.040, n:3, mat:'deep', grp:'lb', bi:true },

  // ── HAMSTRINGS ──
  { o:'hip_L', i:'knee_L', oOff:[-0.02,0,-0.035], iOff:[-0.02,0.02,-0.028], rx:0.042, rz:0.044, n:5, mat:'mid', grp:'lb', bi:true },
  { o:'hip_L', i:'knee_L', oOff:[0.01,0,-0.04], iOff:[0.01,0.02,-0.035], rx:0.034, rz:0.038, n:4, mat:'deep', grp:'lb', bi:true },
  { o:'hip_L', i:'knee_L', oOff:[0.01,0.02,-0.042], iOff:[0.01,0.02,-0.038], rx:0.028, rz:0.035, n:3, mat:'deep', grp:'lb', bi:true },

  // ── ADDUCTORS ──
  { o:'root', i:'knee_L', oOff:[-0.04,-0.04,0], iOff:[0.02,0.08,0], rx:0.022, rz:0.025, n:1, mat:'deep', grp:'lb', bi:true },
  { o:'root', i:'knee_L', oOff:[-0.04,-0.02,0.015], iOff:[0.02,0.12,0.010], rx:0.014, rz:0.016, n:1, mat:'mid', grp:'lb', bi:true },

  // ── CALVES ──
  { o:'knee_L', i:'ankle_L', oOff:[0,-0.02,-0.018], iOff:[0,0.06,-0.012], rx:0.036, rz:0.038, n:4, mat:'surf', grp:'lb', bi:true },
  { o:'knee_L', i:'ankle_L', oOff:[-0.02,-0.02,-0.015], iOff:[-0.01,0.06,-0.010], rx:0.031, rz:0.034, n:3, mat:'lite', grp:'lb', bi:true },
  { o:'knee_L', i:'ankle_L', oOff:[0,-0.02,0.022], iOff:[0,0.06,0.015], rx:0.026, rz:0.028, n:3, mat:'mid', grp:'lb', bi:true },
  { o:'knee_L', i:'ankle_L', oOff:[0,-0.08,-0.010], iOff:[0,0.02,-0.008], rx:0.033, rz:0.036, n:4, mat:'deep', grp:'lb', bi:true },

  // ── OBLIQUES ──
  { o:'spine_mid', i:'root', oOff:[-0.12,-0.02,0.01], iOff:[-0.10,-0.04,0.01], rx:0.020, rz:0.032, n:1, mat:'deep', grp:'core', bi:true },
  { o:'spine_lower', i:'root', oOff:[-0.10,0,0.01], iOff:[-0.09,-0.06,0.01], rx:0.016, rz:0.026, n:1, mat:'mid', grp:'core', bi:true },
]

// ── ABS (midline, explicit L/R columns) ──
const ABS_ROWS = 4
function buildAbs(J, ms, mat, G) {
  const meshes = []
  const spU = J.spine_mid, rt = J.spine_lower
  for (let row = 0; row < ABS_ROWS; row++) {
    for (let col = -1; col <= 1; col += 2) {
      const t = row / (ABS_ROWS - 1)
      const y = spU.y + (rt.y - spU.y) * t
      const x = col * 0.038 * G.wst * ENV
      const z = (0.065 - t * 0.005) * ENV
      const h = row === 3 ? 0.028 : 0.020
      meshes.push(muscle(GEO, mat.mid, 3, 0.033 * ms * ENV, h * ms * ENV, 0.036 * ENV, x, y, z))
    }
  }
  return meshes
}

// Envelope scale: muscles sized for old oversized skin need to shrink
// to fit inside the anthropometrically correct skin (skin shrank ~30%)
const ENV = 0.68

function placeMuscle(def, J, ms, G, mats) {
  const scale = def.grp === 'ub' ? G.ub : def.grp === 'lb' ? G.lb : 1
  // Scale offsets perpendicular to bone (X,Z) to pull muscles closer to bone center
  const oWorld = J[def.o].clone().add(_v(def.oOff[0] * ENV, def.oOff[1], def.oOff[2] * ENV))
  const iWorld = J[def.i].clone().add(_v(def.iOff[0] * ENV, def.iOff[1], def.iOff[2] * ENV))
  const center = oWorld.clone().add(iWorld).multiplyScalar(0.5)
  const dir = iWorld.clone().sub(oWorld)
  const halfLen = dir.length() / 2
  const [ex, ey, ez] = dirToRot(dir)
  return muscle(GEO, mats[def.mat], def.n,
    def.rx * ms * scale * ENV, halfLen, def.rz * ms * scale * ENV,
    center.x, center.y, center.z, ex, ey, ez)
}

function placeBilateral(def, J, ms, G, mats) {
  const left = placeMuscle(def, J, ms, G, mats)
  if (!def.bi) return [left]
  const rDef = {
    ...def,
    o: swapLR(def.o), i: swapLR(def.i),
    oOff: [-def.oOff[0], def.oOff[1], def.oOff[2]],
    iOff: [-def.iOff[0], def.iOff[1], def.iOff[2]],
  }
  return [left, placeMuscle(rDef, J, ms, G, mats)]
}

// ═════��═════════════════════════════════════════════════
//  SKIN HULL BUILDER
// ═���═══════════════════��═════════════════════════════════

function buildSkin(J, ms, G, F, sk, addFn, bodyFat) {
  const loft = (sections, displaceFn, subdiv = 0) => {
    const m = createLoftedMesh(sections, sk, 32, displaceFn || null, subdiv)
    m.renderOrder = 1; addFn(m)
  }
  const sph = (sx,sy,sz,px,py,pz) => {
    const m = part(GEO, sk, sx, sy, sz, px, py, pz)
    m.renderOrder = 1; addFn(m)
  }

  // Torso — displacement creates abs, pecs, spine groove on the surface
  // subdivisions=4 gives enough Y-resolution for horizontal ab creases
  const torsoDisplace = createTorsoDisplacement(J, bodyFat, G)
  loft(computeTorsoSections(J, ms, G, F), torsoDisplace, 4)

  // Neck — chin fat smoothly widens the upper neck forward (no separate blob)
  const chf = F.chf || 0
  const nkRx = skinR(0.048, G.fem, FMOD.neck[0], ms, MSENS.neck, F, 'nkf', 0.010)
  const nkRz = skinR(0.045, G.fem, FMOD.neck[1], ms, MSENS.neck, F, 'nkf', 0.008)
  loft([
    { y: J.neck.y - 0.04, cx: 0, cz: 0,
      rx: nkRx + 0.004, rz: nkRz + 0.003 },
    { y: J.neck.y, cx: 0, cz: 0,
      rx: nkRx, rz: nkRz },
    // Mid-neck — starts widening forward with chin fat
    { y: J.neck.y + 0.04, cx: 0, cz: chf * 0.008,
      rx: nkRx - 0.001 + chf * 0.012, rz: nkRz + chf * 0.018 },
    // Under-jaw — chin fat pushes this forward and widens it
    { y: J.neck.y + 0.08, cx: 0, cz: chf * 0.015,
      rx: 0.052 + chf * 0.020, rz: 0.050 + chf * 0.028 },
    // Jaw line
    { y: J.head.y - 0.06, cx: 0, cz: chf * 0.005,
      rx: 0.058 + chf * 0.008, rz: 0.058 + chf * 0.010 },
    // Widen into skull — smooth transition so no circle visible from back
    { y: J.head.y - 0.03, cx: 0, cz: 0,
      rx: 0.082, rz: 0.085 },
    { y: J.head.y, cx: 0, cz: 0,
      rx: 0.100, rz: 0.105 },
    { y: J.head.y + 0.04, cx: 0, cz: 0,
      rx: 0.105, rz: 0.115 },
  ])

  // Head — clean sphere, no facial features
  sph(0.105, 0.135, 0.125, J.head.x, J.head.y, J.head.z)

  // Displacement functions for limbs
  const armDisplace = createArmDisplacement(bodyFat)
  const legDisplace = createLegDisplacement(bodyFat)

  // Arms + Legs (bilateral)
  for (const side of ['L', 'R']) {
    const arm = computeArmSections(J, ms, G, F, side)
    loft(arm.upper, armDisplace, 3)
    loft(arm.forearm)
    // Hand is now part of the forearm tube — no separate sphere

    const leg = computeLegSections(J, ms, G, F, side)
    loft(leg.thigh, legDisplace, 3)
    loft(leg.calf)
    // Foot is now part of the calf tube — no separate sphere
  }
}

function buildHair(J, gender, hairMt, addFn) {
  const hy = J.head.y
  addFn(part(GEO, hairMt, 0.100, 0.058, 0.115, 0, hy + 0.075, -0.008))
  addFn(part(GEO, hairMt, 0.096, 0.042, 0.112, 0, hy + 0.055, -0.012))
  addFn(part(GEO, hairMt, 0.102, 0.030, 0.108, 0, hy + 0.035, -0.010))
  if (gender === 'female') {
    addFn(part(GEO, hairMt, 0.085, 0.08, 0.065, 0, hy - 0.05, -0.055))
    addFn(part(GEO, hairMt, 0.070, 0.10, 0.050, 0, hy - 0.14, -0.058))
    addFn(part(GEO, hairMt, 0.055, 0.08, 0.040, 0, hy - 0.24, -0.055))
    addFn(part(GEO, hairMt, 0.035, 0.08, 0.030, -0.08, hy - 0.08, -0.025))
    addFn(part(GEO, hairMt, 0.035, 0.08, 0.030,  0.08, hy - 0.08, -0.025))
  } else {
    addFn(part(GEO, hairMt, 0.092, 0.025, 0.105, 0, hy + 0.02, -0.015))
  }
}

function buildConnective(J, mats, addFn) {
  const t = mats.tend, f = mats.fascia
  // Spine line
  addFn(part(CYL, f, 0.003, 0.35, 0.003, 0, (J.spine_lower.y + J.spine_upper.y) / 2, -0.095))

  for (const side of ['L', 'R']) {
    const el = J['elbow_' + side], kn = J['knee_' + side]
    const ak = J['ankle_' + side], hp = J['hip_' + side]
    // Bicep tendon
    addFn(part(CYL, t, 0.008, 0.025, 0.008, el.x, el.y + 0.02, el.z + 0.028))
    // Tricep tendon
    addFn(part(CYL, t, 0.010, 0.028, 0.010, el.x, el.y + 0.02, el.z - 0.030))
    // Patellar tendon
    addFn(part(CYL, t, 0.009, 0.032, 0.009, kn.x, kn.y - 0.03, kn.z + 0.035))
    // Achilles tendon
    addFn(part(CYL, t, 0.015, 0.055, 0.014, ak.x, ak.y + 0.04, ak.z - 0.018))
    // IT band
    const itY = (hp.y + kn.y) / 2
    const sx = side === 'L' ? -1 : 1
    addFn(part(CYL, f, 0.008, 0.30, 0.006, hp.x + sx * 0.06, itY, 0.008))
    // Wrist retinaculum
    const wr = J['wrist_' + side]
    addFn(part(GEO, f, 0.024, 0.008, 0.024, wr.x, wr.y, wr.z))
  }
}

// ════���════════════════════════════════���═════════════════
//  BUILD BODY (orchestrator)
// ═══════════════════════════════════════════════════════

export function buildBody(bodyFat, muscleMass, gender = 'male', skinOpacity = 1.0) {
  const mat = initAssets()
  prReset()

  const g = new THREE.Group()
  const ms = Math.max(0.82, Math.min(1.4, 0.82 + (muscleMass / 70) * 0.58))
  const G = genderMods(gender)

  // 1. Resolve skeleton (plain objects from body-engine, convert to Vector3 for rendering)
  const Jplain = resolveJoints(G)
  const J = toVector3Joints(Jplain)

  // 2. Place muscles
  for (const def of MUSCLES) {
    for (const mesh of placeBilateral(def, J, ms, G, mat)) g.add(mesh)
  }
  // Abs (midline, special placement)
  for (const mesh of buildAbs(J, ms, mat, G)) g.add(mesh)

  // 3. Connective tissue
  buildConnective(J, mat, (m) => g.add(m))

  // 4. Skin + head
  _dynMats.forEach(m => m.dispose())
  _dynMats = []

  const skinTransparent = skinOpacity < 1.0
  // Procedural skin textures — detail scales with body fat
  const skinColorTex = createSkinColorMap(bodyFat)
  const skinNormalTex = createSkinNormalMap(bodyFat)
  const def = Math.max(0, Math.min(1, (22 - bodyFat) / 14))

  const sk = new THREE.MeshPhysicalMaterial({
    map: skinColorTex,
    normalMap: skinNormalTex,
    normalScale: new THREE.Vector2(0.5 + def * 1.5, 0.5 + def * 1.5),
    color: new THREE.Color().setHSL(0.07, 0.42, 0.72),
    roughness: 0.48 - def * 0.08,
    metalness: 0.01,
    sheen: 0.4,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color(0.85, 0.35, 0.25),
    clearcoat: 0.03,
    clearcoatRoughness: 0.6,
    transparent: skinTransparent,
    opacity: skinOpacity,
    depthWrite: !skinTransparent,
    side: THREE.DoubleSide,
  })
  _dynMats.push(sk)

  const F = computeFat(bodyFat, G)
  const aSk = (mesh) => { mesh.renderOrder = 1; g.add(mesh); return mesh }
  buildSkin(J, ms, G, F, sk, aSk, bodyFat)

  return g
}
