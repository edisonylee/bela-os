import { MSENS, FMOD, BONES, P } from './constants.js'

// ═══════════════════════════════════════════════════════
//  CORE HELPERS
// ═══════════════════════════════════════════════════════

export function applyMuscleScale(base, ms, sensitivity) {
  return base * (1 + (ms - 1) * sensitivity)
}

export function genderMods(gender) {
  const fem = gender === 'female'
  return {
    fem, sh: fem ? 0.86 : 1.0, hp: fem ? 1.14 : 1.0,
    nk: fem ? 0.82 : 1.0, gl: fem ? 1.20 : 1.0, wst: fem ? 0.90 : 1.0,
    chst: fem ? 1.15 : 1.0, ub: fem ? 0.86 : 1.0, lb: fem ? 1.06 : 1.0,
  }
}

// ═══════════════════════════════════════════════════════
//  SKELETON — returns plain {x,y,z} objects (no Three.js)
// ═══════════════════════════════════════════════════════

export function resolveJoints(G) {
  const J = {}
  const resolved = new Set()
  const names = Object.keys(BONES)
  while (resolved.size < names.length) {
    for (const name of names) {
      if (resolved.has(name)) continue
      const b = BONES[name]
      if (b.p && !resolved.has(b.p)) continue
      const parent = b.p ? J[b.p] : { x: 0, y: 0, z: 0 }
      const off = b.off(G)
      J[name] = { x: parent.x + off[0], y: parent.y + off[1], z: parent.z + off[2] }
      resolved.add(name)
    }
  }
  return J
}

// ═══════════════════════════════════════════════════════
//  FAT DISTRIBUTION
// ══��════════════════════════════════════════════════════

export function computeFat(bodyFat, G) {
  const f = (t) => Math.max(0, Math.min(1, (bodyFat - t) / (40 - t)))
  return {
    bel: f(8)  * (G.fem ? 0.8 : 1.0),
    lh:  f(12) * (G.fem ? 0.7 : 1.0),
    thf: f(10) * (G.fem ? 1.3 : 1.0),
    gf:  f(10) * G.gl,
    bkf: f(14),
    cf:  f(15),
    af:  f(18),
    clf: f(20),
    nkf: f(20),
    chf: f(22),
  }
}

// ═══════════════════════════════════════════════════════
//  SKIN SECTION COMPUTATION (pure math, no Three.js)
// ═══════════════════════════════════════════════════════

// Core helper: base × gender × muscle + fat + padding
export function skinR(base, fem, fmod, ms, msens, F, fatKey, fatMax) {
  const gMod = fem ? fmod : 1.0
  const withMuscle = applyMuscleScale(base * gMod, ms, msens)
  const fatAdd = (fatKey && F[fatKey]) ? F[fatKey] * fatMax : 0
  return withMuscle + fatAdd + P
}

export function computeTorsoSections(J, ms, G, F) {
  const r = (base, section, msens, fatRxKey, fatRxMax, fatRzKey, fatRzMax) => ({
    rx: skinR(base[0], G.fem, FMOD[section]?.[0] ?? 1, ms, msens, F, fatRxKey, fatRxMax),
    rz: skinR(base[1], G.fem, FMOD[section]?.[1] ?? 1, ms, msens, F, fatRzKey, fatRzMax),
  })
  return [
    // 0: Crotch point — pinches between inner thighs
    { y: J.root.y - 0.22, cx: 0, cz: -0.002,
      ...r([0.005, 0.005], 'crotch', MSENS.crotch, null, 0, null, 0) },
    // 0b: Wide enough to cover thigh emergence (thigh outer ~0.20 for female)
    { y: J.root.y - 0.15, cx: 0, cz: -0.004,
      ...r([0.135, 0.095], 'midPelvis', MSENS.pelvis, 'gf', 0.012, 'gf', 0.012) },
    // 0c: Full pelvis width — must cover female thigh outer edge (~0.19)
    { y: J.root.y - 0.10, cx: 0, cz: -0.006,
      ...r([0.150, 0.110], 'midPelvis', MSENS.pelvis, 'gf', 0.020, 'gf', 0.018) },
    // 1: Lower pelvis — matches hip width
    { y: J.root.y - 0.05, cx: 0, cz: -0.008,
      ...r([0.138, 0.108], 'lowerPelvis', MSENS.pelvis, 'gf', 0.018, 'gf', 0.020) },
    // 2: Mid pelvis (max hip)
    { y: J.root.y + 0.02, cx: 0, cz: -0.005,
      ...r([0.140, 0.120], 'midPelvis', MSENS.pelvis, 'gf', 0.020, 'gf', 0.025) },
    // 2a: Hip-to-waist transition (smooth the flare)
    { y: J.root.y + 0.035, cx: 0, cz: -0.003,
      ...r([0.138, 0.118], 'midPelvis', MSENS.pelvis, 'gf', 0.018, 'gf', 0.022) },
    // 2b: Lower abs
    { y: J.root.y + 0.05, cx: 0, cz: 0,
      ...r([0.133, 0.116], 'waist', MSENS.waist, 'lh', 0.035, 'bel', 0.055) },
    // 2c: Mid abs
    { y: J.root.y + 0.08, cx: 0, cz: 0.003,
      ...r([0.130, 0.113], 'waist', MSENS.waist, 'lh', 0.040, 'bel', 0.060) },
    // 2d: Upper abs
    { y: J.root.y + 0.11, cx: 0, cz: 0.004,
      ...r([0.127, 0.112], 'waist', MSENS.waist, 'lh', 0.042, 'bel', 0.062) },
    // 3: Waist (narrowest)
    { y: J.spine_lower.y, cx: 0, cz: 0.005 + (F.bel || 0) * 0.012,
      ...r([0.125, 0.110], 'waist', MSENS.waist, 'lh', 0.045, 'bel', 0.065) },
    // 4: Lower ribs
    { y: J.spine_mid.y - 0.06, cx: 0, cz: 0.008 + (F.bel || 0) * 0.010,
      ...r([0.132, 0.112], 'lowerRibs', MSENS.ribs, 'lh', 0.025, 'bel', 0.040) },
    // 5: Mid ribs
    { y: J.spine_mid.y + 0.04, cx: 0, cz: 0.010,
      ...r([0.142, 0.118], 'midRibs', MSENS.ribs, 'lh', 0.015, 'bel', 0.020) },
    // 6: Nipple line (chest max)
    { y: J.spine_upper.y - 0.02, cx: 0, cz: 0.008,
      ...r([0.155, 0.125], 'nippleLine', MSENS.chest, 'cf', 0.010, 'cf', 0.015) },
    // 7: Upper chest (y=0.56)
    { y: J.spine_upper.y + 0.06, cx: 0, cz: 0,
      ...r([0.165, 0.118], 'upperChest', MSENS.chest, 'cf', 0.008, 'cf', 0.010) },
    // 8: Collarbone (y=0.59) — taper begins
    { y: J.spine_upper.y + 0.09, cx: 0, cz: 0,
      ...r([0.148, 0.108], 'upperChest', MSENS.chest, 'cf', 0.005, 'bkf', 0.006) },
    // 9: Trap root (y=0.62) — narrowing toward neck
    { y: J.neck.y - 0.06, cx: 0, cz: 0,
      ...r([0.105, 0.090], 'neckBase', MSENS.neck, 'nkf', 0.006, 'nkf', 0.005) },
    // 10: Neck base (y=0.66)
    { y: J.neck.y - 0.02, cx: 0, cz: 0,
      ...r([0.062, 0.058], 'neckBase', MSENS.neck, 'nkf', 0.008, 'nkf', 0.006) },
  ]
}

export function computeArmSections(J, ms, G, F, side) {
  const shJ = J['shoulder_' + side], elJ = J['elbow_' + side]
  const wrJ = J['wrist_' + side], hdJ = J['hand_' + side]
  const armMid = { x: shJ.x + (elJ.x - shJ.x) * 0.45, y: shJ.y + (elJ.y - shJ.y) * 0.45, z: 0 }
  const foreMid = { x: elJ.x + (wrJ.x - elJ.x) * 0.40, y: elJ.y + (wrJ.y - elJ.y) * 0.40, z: 0 }
  const sr = (base, fmod, msens, fatMax) => {
    const v = skinR(base, G.fem, fmod, ms, msens, F, 'af', fatMax)
    return v
  }
  return {
    upper: [
      // Shoulder slope: starts inside torso at collarbone height (y≈0.59)
      // Must stay inside torso rx at that height (rx≈0.148)
      { y: shJ.y + 0.10, cx: shJ.x * 0.35, cz: 0,
        rx: sr(0.038, FMOD.upperArm[0], MSENS.neck, 0.004),
        rz: sr(0.036, FMOD.upperArm[0], MSENS.neck, 0.003) },
      // Mid-trap slope — center shifts outward toward shoulder
      { y: shJ.y + 0.06, cx: shJ.x * 0.65, cz: 0,
        rx: sr(0.052, FMOD.upperArm[0], MSENS.shoulder, 0.008),
        rz: sr(0.050, FMOD.upperArm[0], MSENS.shoulder, 0.006) },
      // Deltoid cap — peak shoulder width
      { y: shJ.y + 0.04, cx: shJ.x * 0.92, cz: 0,
        rx: sr(0.068, FMOD.upperArm[0], MSENS.shoulder, 0.014),
        rz: sr(0.065, FMOD.upperArm[0], MSENS.shoulder, 0.012) },
      // Shoulder-to-arm transition
      { y: shJ.y - 0.02, cx: shJ.x, cz: 0,
        rx: sr(0.060, FMOD.upperArm[0], MSENS.upperArm, 0.015),
        rz: sr(0.060, FMOD.upperArm[0], MSENS.upperArm, 0.012) },
      // Upper arm proper
      { y: shJ.y - 0.08, cx: shJ.x * 1.02, cz: 0,
        rx: sr(0.056, FMOD.upperArm[0], MSENS.upperArm, 0.015),
        rz: sr(0.056, FMOD.upperArm[0], MSENS.upperArm, 0.012) },
      { y: armMid.y, cx: armMid.x, cz: 0,
        rx: sr(0.053, FMOD.upperArm[0], MSENS.upperArm, 0.012),
        rz: sr(0.053, FMOD.upperArm[0], MSENS.upperArm, 0.010) },
      { y: elJ.y + 0.04, cx: elJ.x * 0.99, cz: 0,
        rx: sr(0.045, FMOD.upperArm[0], MSENS.forearm, 0.006),
        rz: sr(0.045, FMOD.upperArm[0], MSENS.forearm, 0.005) },
      // Upper arm extends below elbow for overlap
      { y: elJ.y - 0.01, cx: elJ.x, cz: 0,
        rx: sr(0.037, 0.90, MSENS.elbow, 0),
        rz: sr(0.037, 0.90, MSENS.elbow, 0) },
      { y: elJ.y - 0.04, cx: elJ.x, cz: 0,
        rx: sr(0.033, 0.90, MSENS.elbow, 0),
        rz: sr(0.033, 0.90, MSENS.elbow, 0) },
    ],
    forearm: [
      // Forearm extends above elbow for overlap
      { y: elJ.y + 0.03, cx: elJ.x, cz: 0,
        rx: sr(0.038, FMOD.forearm[0], MSENS.forearm, 0.005),
        rz: sr(0.038, FMOD.forearm[0], MSENS.forearm, 0.004) },
      { y: elJ.y - 0.01, cx: elJ.x, cz: 0,
        rx: sr(0.042, FMOD.forearm[0], MSENS.forearm, 0.006),
        rz: sr(0.042, FMOD.forearm[0], MSENS.forearm, 0.005) },
      { y: foreMid.y, cx: foreMid.x, cz: 0,
        rx: sr(0.041, FMOD.forearm[0], MSENS.forearm, 0.005),
        rz: sr(0.041, FMOD.forearm[0], MSENS.forearm, 0.004) },
      { y: wrJ.y + 0.03, cx: wrJ.x, cz: 0,
        rx: sr(0.030, FMOD.forearm[0], MSENS.wrist, 0),
        rz: sr(0.030, FMOD.forearm[0], MSENS.wrist, 0) },
      { y: wrJ.y, cx: wrJ.x, cz: 0,
        rx: sr(0.025, FMOD.forearm[0], MSENS.wrist, 0),
        rz: sr(0.025, FMOD.forearm[0], MSENS.wrist, 0) },
      // Wrist-to-hand taper (blended, no separate sphere)
      { y: hdJ.y + 0.02, cx: hdJ.x, cz: hdJ.z + 0.003,
        rx: 0.023, rz: 0.014 },
      { y: hdJ.y, cx: hdJ.x, cz: hdJ.z + 0.005,
        rx: 0.026, rz: 0.013 },
      { y: hdJ.y - 0.02, cx: hdJ.x, cz: hdJ.z + 0.005,
        rx: 0.022, rz: 0.011 },
      { y: hdJ.y - 0.035, cx: hdJ.x, cz: hdJ.z + 0.005,
        rx: 0.010, rz: 0.006 },
    ],
    hand: hdJ,
  }
}

export function computeLegSections(J, ms, G, F, side) {
  const hpJ = J['hip_' + side], knJ = J['knee_' + side]
  const akJ = J['ankle_' + side], ftJ = J['foot_' + side]
  const thMid = { x: hpJ.x + (knJ.x - hpJ.x) * 0.40, y: hpJ.y + (knJ.y - hpJ.y) * 0.40, z: 0 }
  const calfMid = { x: knJ.x + (akJ.x - knJ.x) * 0.35, y: knJ.y + (akJ.y - knJ.y) * 0.35, z: 0 }
  const sdb = G.fem ? (F.thf || 0) * 0.3 : 0
  const sdOff = side === 'L' ? -sdb * 0.005 : sdb * 0.005
  const tr = (base, fmod, msens, fatMax) => skinR(base, G.fem, fmod, ms, msens, F, 'thf', fatMax)
  const cr = (base, fmod, msens, fatMax) => skinR(base, G.fem, fmod, ms, msens, F, 'clf', fatMax)
  return {
    thigh: [
      // Hidden inside torso — buried deep, center pulled inward
      { y: hpJ.y + 0.14, cx: hpJ.x * 0.45, cz: -0.005,
        rx: tr(0.065, FMOD.thighUpper[0], MSENS.thigh, 0.012) + sdb * 0.004,
        rz: tr(0.062, FMOD.thighUpper[1], MSENS.thigh, 0.010) },
      // Emerges from torso — center shifts outward gradually
      { y: hpJ.y + 0.04, cx: hpJ.x * 0.75, cz: 0,
        rx: tr(0.082, FMOD.thighUpper[0], MSENS.thigh, 0.018) + sdb * 0.008,
        rz: tr(0.078, FMOD.thighUpper[1], MSENS.thigh, 0.015) },
      // Upper thigh — cx pulled inward so outer edge stays inside torso
      { y: hpJ.y - 0.06, cx: hpJ.x * 0.90 + sdOff, cz: 0,
        rx: tr(0.090, FMOD.thighUpper[0], MSENS.thigh, 0.022) + sdb * 0.012,
        rz: tr(0.090, FMOD.thighUpper[1], MSENS.thigh, 0.020) },
      { y: thMid.y, cx: thMid.x + sdOff * 0.5, cz: 0,
        rx: tr(0.085, FMOD.thighMid[0], MSENS.thigh, 0.018),
        rz: tr(0.080, FMOD.thighMid[1], MSENS.thigh, 0.015) },
      { y: knJ.y + 0.07, cx: knJ.x, cz: 0.003,
        rx: tr(0.065, FMOD.thighLower[0], MSENS.thigh, 0.008),
        rz: tr(0.062, FMOD.thighLower[1], MSENS.thigh, 0.006) },
      // Thigh extends below knee for deep overlap
      { y: knJ.y + 0.01, cx: knJ.x, cz: 0.003,
        rx: skinR(0.050, G.fem, 0.96, ms, MSENS.knee, F, null, 0),
        rz: skinR(0.048, G.fem, 0.96, ms, MSENS.knee, F, null, 0) },
      { y: knJ.y - 0.04, cx: knJ.x, cz: 0.003,
        rx: skinR(0.046, G.fem, 0.96, ms, MSENS.knee, F, null, 0),
        rz: skinR(0.044, G.fem, 0.96, ms, MSENS.knee, F, null, 0) },
    ],
    calf: [
      // Calf extends above knee for deep overlap
      { y: knJ.y + 0.04, cx: knJ.x, cz: 0,
        rx: skinR(0.048, G.fem, 0.96, ms, MSENS.knee, F, null, 0),
        rz: skinR(0.046, G.fem, 0.96, ms, MSENS.knee, F, null, 0) },
      { y: knJ.y - 0.02, cx: knJ.x, cz: 0,
        rx: skinR(0.050, G.fem, 0.96, ms, MSENS.knee, F, null, 0),
        rz: skinR(0.048, G.fem, 0.96, ms, MSENS.knee, F, null, 0) },
      { y: calfMid.y, cx: calfMid.x, cz: -0.005,
        rx: cr(0.059, FMOD.calf[0], MSENS.calf, 0.010),
        rz: cr(0.055, FMOD.calf[1], MSENS.calf, 0.008) },
      { y: akJ.y + 0.12, cx: akJ.x, cz: -0.003,
        rx: cr(0.048, FMOD.calf[0], MSENS.calf, 0.005),
        rz: cr(0.045, FMOD.calf[1], MSENS.calf, 0.004) },
      { y: akJ.y + 0.02, cx: akJ.x, cz: 0,
        rx: skinR(0.035, G.fem, 0.95, ms, MSENS.ankle, F, null, 0),
        rz: skinR(0.033, G.fem, 0.95, ms, MSENS.ankle, F, null, 0) },
      { y: akJ.y, cx: akJ.x, cz: 0,
        rx: skinR(0.032, G.fem, 0.95, ms, MSENS.ankle, F, null, 0),
        rz: skinR(0.030, G.fem, 0.95, ms, MSENS.ankle, F, null, 0) },
      // Ankle-to-foot taper (blended, no separate sphere)
      { y: ftJ.y + 0.02, cx: ftJ.x, cz: ftJ.z - 0.01,
        rx: 0.032, rz: 0.040 },
      { y: ftJ.y, cx: ftJ.x, cz: ftJ.z,
        rx: 0.034, rz: 0.058 },
      { y: ftJ.y - 0.008, cx: ftJ.x, cz: ftJ.z + 0.005,
        rx: 0.030, rz: 0.050 },
      { y: ftJ.y - 0.015, cx: ftJ.x, cz: ftJ.z + 0.008,
        rx: 0.015, rz: 0.025 },
    ],
    foot: ftJ,
  }
}

// ═══════════════════════════════════════════════════════
//  ANATOMICAL DISPLACEMENT FUNCTIONS
//  Creates visible muscle definition, veins, and skin detail
//  Intensity scales inversely with body fat
// ═══════════════════════════════════════════════════════

// Torso displacement: abs, pecs, spine — creates VISIBLE muscle contour
export function createTorsoDisplacement(J, bodyFat, G) {
  const def = Math.max(0, Math.min(1, (22 - bodyFat) / 14))
  if (def < 0.01) return () => 0 // no definition at high BF

  // Y ranges
  const absBot = J.root.y + 0.025
  const absTop = J.spine_lower.y
  const absRange = absTop - absBot
  const pecBot = J.spine_upper.y - 0.06
  const pecTop = J.spine_upper.y + 0.04
  const spineBot = J.root.y
  const spineTop = J.neck.y - 0.08

  return function(x, y, z, nx, ny, nz, angle, v) {
    let d = 0
    const front = Math.max(0, Math.cos(angle))
    const back = Math.max(0, -Math.cos(angle))
    const side = Math.abs(Math.sin(angle))
    const absX = Math.abs(x)

    // ═══ 6-PACK ABS ═══
    // All ab displacement constrained to rectus abdominis width
    const rectusW = 0.065 * G.wst
    if (y > absBot && y < absTop && front > 0.25 && absX < rectusW) {
      const relY = (y - absBot) / absRange // 0..1 within ab region

      // Which row are we in? (0-3, with grooves at 0.25, 0.5, 0.75)
      const rowPhase = relY * 4 // 0..4
      const inGroove = Math.min(
        Math.abs(rowPhase - 1),
        Math.abs(rowPhase - 2),
        Math.abs(rowPhase - 3)
      )
      const grooveWidth = 0.25
      if (inGroove < grooveWidth) {
        const grooveDepth = 1 - (inGroove / grooveWidth)
        d -= def * 0.018 * grooveDepth * front
      } else if (absX > 0.005) {
        d += def * 0.015 * front
      }

      // Linea alba — vertical center groove
      if (absX < 0.010) {
        d -= def * 0.020 * front
      }
    }

    // ═══ PECS ═══
    // Each pec is a broad outward push with a lower fold line
    if (y > pecBot && y < pecTop && front > 0.2) {
      // Pec mass — wide area pushes outward
      if (absX > 0.015 && absX < 0.12) {
        const pecCenter = (pecBot + pecTop) / 2 + 0.01
        const distFromCenter = Math.abs(y - pecCenter) / ((pecTop - pecBot) / 2)
        const pecShape = Math.max(0, 1 - distFromCenter * distFromCenter)
        d += def * 0.018 * pecShape * front
      }
      // Sternal groove — center line between pecs
      if (absX < 0.012) {
        d -= def * 0.015 * front
      }
      // Lower pec fold — horizontal crease at bottom of pec
      const foldDist = Math.abs(y - pecBot)
      if (foldDist < 0.012 && absX > 0.015 && absX < 0.12) {
        d -= def * 0.012 * (1 - foldDist / 0.012) * front
      }
    }

    // ═══ SPINE GROOVE ═══
    if (y > spineBot && y < spineTop && back > 0.4) {
      if (absX < 0.015) {
        d -= def * 0.014 * back
      }
      if (absX > 0.018 && absX < 0.050) {
        d += def * 0.010 * back
      }
    }

    // ═══ SERRATUS (side ribs) ═══
    if (y > absTop && y < pecBot && side > 0.5) {
      const ribSpan = pecBot - absTop
      const ribCount = 4
      const ribPhase = Math.sin(((y - absTop) / ribSpan) * ribCount * Math.PI * 2)
      d += def * 0.004 * ribPhase * side
    }

    return d
  }
}

// Arm displacement: bicep/tricep separation, veins
export function createArmDisplacement(bodyFat) {
  const def = Math.max(0, Math.min(1, (22 - bodyFat) / 14))
  const sepIntensity = def * 0.010
  const veinIntensity = def * 0.005

  return function(x, y, z, nx, ny, nz, angle, v) {
    let d = 0
    // Bicep/tricep separation groove (medial line)
    const inner = Math.abs(Math.sin(angle))
    if (inner > 0.7 && inner < 0.95 && v > 0.2 && v < 0.7) {
      d -= sepIntensity * ((inner - 0.7) / 0.25)
    }
    // Vein — slight ridge running along the bicep (front-inner)
    const veinAngle = Math.abs(angle - 1.2) // ~70 degrees from front
    if (veinAngle < 0.3 && v > 0.15 && v < 0.8) {
      const veinWave = Math.sin(v * 12 + angle * 2) * 0.5 + 0.5
      d += veinIntensity * (1 - veinAngle / 0.3) * veinWave
    }
    return d
  }
}

// Leg displacement: quad separation, knee definition
export function createLegDisplacement(bodyFat) {
  const def = Math.max(0, Math.min(1, (22 - bodyFat) / 14))
  const quadSep = def * 0.012
  const hamSep = def * 0.008

  return function(x, y, z, nx, ny, nz, angle, v) {
    let d = 0
    const front = Math.max(0, Math.cos(angle))
    const back = Math.max(0, -Math.cos(angle))

    // Quad separation — vertical groove on front of thigh
    if (front > 0.3 && v > 0.15 && v < 0.75) {
      // Vastus medialis / rectus femoris split
      const splitAngle = Math.abs(angle - 0.4)
      if (splitAngle < 0.15) {
        d -= quadSep * (1 - splitAngle / 0.15) * front
      }
      // Vastus lateralis / rectus split
      const splitAngle2 = Math.abs(angle - (Math.PI * 2 - 0.4))
      if (splitAngle2 < 0.15) {
        d -= quadSep * (1 - splitAngle2 / 0.15) * front
      }
    }

    // Hamstring separation — back of thigh
    if (back > 0.4 && v > 0.2 && v < 0.7) {
      const hamAngle = Math.abs(angle - Math.PI)
      if (hamAngle < 0.12) {
        d -= hamSep * (1 - hamAngle / 0.12)
      }
    }

    return d
  }
}
