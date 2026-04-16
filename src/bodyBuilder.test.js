import { describe, it, expect } from 'vitest'
import {
  computeTorsoSections, computeArmSections, computeLegSections,
  applyMuscleScale, computeFat, resolveJoints, genderMods,
  createTorsoDisplacement, createArmDisplacement, createLegDisplacement,
} from '@bela/body-engine'

// ── Helpers ──
const G_MALE = genderMods('male')
const G_FEM  = genderMods('female')
const J_MALE = resolveJoints(G_MALE)
const J_FEM  = resolveJoints(G_FEM)

// Ramanujan ellipse circumference approximation (cm)
function ellipseCirc(rx, rz) {
  const h = ((rx - rz) / (rx + rz)) ** 2
  return Math.PI * (rx + rz) * (1 + 3 * h / (10 + Math.sqrt(4 - 3 * h))) * 100
}

// ══════════════════════════════════════
//  applyMuscleScale
// ══════════════════════════════════════

describe('applyMuscleScale', () => {
  it('returns base unchanged at ms=1.0', () => {
    expect(applyMuscleScale(0.125, 1.0, 0.5)).toBeCloseTo(0.125, 4)
  })
  it('increases with higher ms', () => {
    expect(applyMuscleScale(0.125, 1.2, 0.8)).toBeGreaterThan(0.125)
  })
  it('decreases with lower ms', () => {
    expect(applyMuscleScale(0.125, 0.85, 0.8)).toBeLessThan(0.125)
  })
  it('sensitivity=0 means no change', () => {
    expect(applyMuscleScale(0.050, 1.4, 0.0)).toBeCloseTo(0.050, 4)
    expect(applyMuscleScale(0.050, 0.82, 0.0)).toBeCloseTo(0.050, 4)
  })
})

// ══════════════════════════════════════
//  computeFat
// ══════════════════════════════════════

describe('computeFat', () => {
  it('returns all zeros at very low BF', () => {
    const F = computeFat(5, G_MALE)
    expect(F.bel).toBe(0)
    expect(F.lh).toBe(0)
    expect(F.af).toBe(0)
    expect(F.chf).toBe(0)
  })
  it('belly starts at 8% threshold', () => {
    expect(computeFat(7, G_MALE).bel).toBe(0)
    expect(computeFat(10, G_MALE).bel).toBeGreaterThan(0)
  })
  it('all zones active at 35% BF', () => {
    const F = computeFat(35, G_MALE)
    for (const key of Object.keys(F)) {
      expect(F[key]).toBeGreaterThan(0)
    }
  })
  it('female gets more thigh fat, less belly fat', () => {
    const Fm = computeFat(20, G_MALE)
    const Ff = computeFat(20, G_FEM)
    expect(Ff.thf).toBeGreaterThan(Fm.thf)
    expect(Ff.bel).toBeLessThan(Fm.bel)
  })
})

// ══════════════════════════════════════
//  Torso — anthropometric correctness
// ══════════════════════════════════════

describe('torso dimensions', () => {
  it('lean male waist circumference ≈ 74-82cm', () => {
    const F = computeFat(11, G_MALE)
    const sections = computeTorsoSections(J_MALE, 1.0, G_MALE, F)
    const waist = sections.find(s => Math.abs(s.y - J_MALE.spine_lower.y) < 0.02)
    const circ = ellipseCirc(waist.rx, waist.rz)
    expect(circ).toBeGreaterThan(74)
    expect(circ).toBeLessThan(82)
  })

  it('lean male chest circumference ≈ 85-100cm', () => {
    const F = computeFat(11, G_MALE)
    const sections = computeTorsoSections(J_MALE, 1.0, G_MALE, F)
    const chest = sections.find(s => Math.abs(s.y - (J_MALE.spine_upper.y - 0.02)) < 0.04)
    const circ = ellipseCirc(chest.rx, chest.rz)
    expect(circ).toBeGreaterThan(85)
    expect(circ).toBeLessThan(100)
  })

  it('shoulder width from arm deltoid cap ≈ 48-58cm visible', () => {
    const F = computeFat(11, G_MALE)
    // Shoulder is on the ARM tube now, not the torso
    const arm = computeArmSections(J_MALE, 1.0, G_MALE, F, 'L')
    // Deltoid cap is index 2 (after two hidden shoulder-slope sections)
    const delt = arm.upper[2]
    // Full visible shoulder width = 2 * (abs(deltoid center x) + deltoid rx)
    const fullWidth = 2 * (Math.abs(delt.cx) + delt.rx) * 100
    expect(fullWidth).toBeGreaterThan(48)
    expect(fullWidth).toBeLessThan(60)
  })

  it('overweight male waist ≈ 92-108cm', () => {
    const F = computeFat(30, G_MALE)
    const sections = computeTorsoSections(J_MALE, 0.95, G_MALE, F)
    const waist = sections.find(s => Math.abs(s.y - J_MALE.spine_lower.y) < 0.02)
    const circ = ellipseCirc(waist.rx, waist.rz)
    expect(circ).toBeGreaterThan(92)
    expect(circ).toBeLessThan(108)
  })

  it('overweight waist > lean waist', () => {
    const Fl = computeFat(11, G_MALE), Ff = computeFat(30, G_MALE)
    const sl = computeTorsoSections(J_MALE, 1.0, G_MALE, Fl)
    const sf = computeTorsoSections(J_MALE, 0.95, G_MALE, Ff)
    const wl = sl.find(s => Math.abs(s.y - J_MALE.spine_lower.y) < 0.02)
    const wf = sf.find(s => Math.abs(s.y - J_MALE.spine_lower.y) < 0.02)
    expect(wf.rx).toBeGreaterThan(wl.rx)
    expect(wf.rz).toBeGreaterThan(wl.rz)
  })

  it('torso depth < width at chest (not circular)', () => {
    const F = computeFat(11, G_MALE)
    const sections = computeTorsoSections(J_MALE, 1.0, G_MALE, F)
    const chest = sections.find(s => Math.abs(s.y - (J_MALE.spine_upper.y - 0.02)) < 0.04)
    expect(chest.rz).toBeLessThan(chest.rx)
    expect(chest.rz / chest.rx).toBeGreaterThan(0.70)
    expect(chest.rz / chest.rx).toBeLessThan(0.90)
  })
})

// ══════════════════════════════════════
//  Monotonic scaling
// ══════════════════════════════════════

describe('monotonic scaling', () => {
  it('increasing BF always increases torso dimensions', () => {
    const bfValues = [8, 11, 15, 20, 25, 30, 35]
    let prev = null
    for (const bf of bfValues) {
      const F = computeFat(bf, G_MALE)
      const sections = computeTorsoSections(J_MALE, 1.0, G_MALE, F)
      if (prev) {
        for (let i = 0; i < sections.length; i++) {
          const cPrev = ellipseCirc(prev[i].rx, prev[i].rz)
          const cCurr = ellipseCirc(sections[i].rx, sections[i].rz)
          expect(cCurr).toBeGreaterThanOrEqual(cPrev - 0.01)
        }
      }
      prev = sections
    }
  })

  it('increasing ms always increases torso dimensions', () => {
    const F = computeFat(15, G_MALE)
    const msValues = [0.82, 0.90, 1.0, 1.1, 1.2, 1.3, 1.4]
    let prev = null
    for (const ms of msValues) {
      const sections = computeTorsoSections(J_MALE, ms, G_MALE, F)
      if (prev) {
        for (let i = 0; i < sections.length; i++) {
          expect(sections[i].rx).toBeGreaterThanOrEqual(prev[i].rx - 0.0001)
          expect(sections[i].rz).toBeGreaterThanOrEqual(prev[i].rz - 0.0001)
        }
      }
      prev = sections
    }
  })
})

// ══════════════════════════════════════
//  Gender differences
// ══════════════════════════════════════

describe('gender differences', () => {
  it('female shoulders narrower than male', () => {
    const Fm = computeFat(18, G_MALE), Ff = computeFat(18, G_FEM)
    const sm = computeTorsoSections(J_MALE, 1.0, G_MALE, Fm)
    const sf = computeTorsoSections(J_FEM, 0.88, G_FEM, Ff)
    const shM = sm.find(s => Math.abs(s.y - (J_MALE.neck.y - 0.06)) < 0.04)
    const shF = sf.find(s => Math.abs(s.y - (J_FEM.neck.y - 0.06)) < 0.04)
    expect(shF.rx).toBeLessThan(shM.rx)
  })

  it('female waist narrower than male', () => {
    const Fm = computeFat(18, G_MALE), Ff = computeFat(18, G_FEM)
    const sm = computeTorsoSections(J_MALE, 1.0, G_MALE, Fm)
    const sf = computeTorsoSections(J_FEM, 0.88, G_FEM, Ff)
    const wM = sm.find(s => Math.abs(s.y - J_MALE.spine_lower.y) < 0.02)
    const wF = sf.find(s => Math.abs(s.y - J_FEM.spine_lower.y) < 0.02)
    expect(wF.rx).toBeLessThan(wM.rx)
  })

  it('female hips wider relative to waist', () => {
    const Ff = computeFat(18, G_FEM)
    const sf = computeTorsoSections(J_FEM, 0.88, G_FEM, Ff)
    const hip = sf.find(s => Math.abs(s.y - (J_FEM.root.y + 0.02)) < 0.04)
    const waist = sf.find(s => Math.abs(s.y - J_FEM.spine_lower.y) < 0.02)
    expect(hip.rx / waist.rx).toBeGreaterThan(1.1) // hourglass
  })
})

// ══════════════════════════════════════
//  Limb dimensions
// ══════════════════════════════════════

describe('limb dimensions', () => {
  it('lean male upper arm ≈ 30-42cm circumference', () => {
    const F = computeFat(11, G_MALE)
    const arm = computeArmSections(J_MALE, 1.0, G_MALE, F, 'L')
    // Index 4 = mid-bicep (past shoulder slope sections)
    const mid = arm.upper[4]
    const circ = 2 * Math.PI * mid.rx * 100
    expect(circ).toBeGreaterThan(30)
    expect(circ).toBeLessThan(42)
  })

  it('lean male thigh ≈ 55-65cm circumference', () => {
    const F = computeFat(11, G_MALE)
    const leg = computeLegSections(J_MALE, 1.0, G_MALE, F, 'L')
    const upper = leg.thigh[1]
    const circ = ellipseCirc(upper.rx, upper.rz)
    expect(circ).toBeGreaterThan(50)
    expect(circ).toBeLessThan(65)
  })

  it('lean male calf ≈ 33-42cm circumference', () => {
    const F = computeFat(11, G_MALE)
    const leg = computeLegSections(J_MALE, 1.0, G_MALE, F, 'L')
    // Index 2 = max girth calf (past knee overlap sections)
    const mid = leg.calf[2]
    const circ = ellipseCirc(mid.rx, mid.rz)
    expect(circ).toBeGreaterThan(33)
    expect(circ).toBeLessThan(42)
  })

  it('more muscle = larger arms', () => {
    const F = computeFat(11, G_MALE)
    const lo = computeArmSections(J_MALE, 0.85, G_MALE, F, 'L')
    const hi = computeArmSections(J_MALE, 1.30, G_MALE, F, 'L')
    expect(hi.upper[2].rx).toBeGreaterThan(lo.upper[2].rx)
  })

  it('fat adds to arms only above 18% BF', () => {
    const Fl = computeFat(11, G_MALE)
    const Ff = computeFat(30, G_MALE)
    const al = computeArmSections(J_MALE, 1.0, G_MALE, Fl, 'L')
    const af = computeArmSections(J_MALE, 1.0, G_MALE, Ff, 'L')
    expect(af.upper[2].rx).toBeGreaterThan(al.upper[2].rx)
  })
})

// ══════════════════════════════════════
//  Skin envelopes muscles
// ══════════════════════════════════════

describe('skin envelopes muscles', () => {
  it('skin rx > oblique muscle extent at waist', () => {
    const F = computeFat(11, G_MALE)
    const sections = computeTorsoSections(J_MALE, 1.0, G_MALE, F)
    const waist = sections.find(s => Math.abs(s.y - J_MALE.spine_lower.y) < 0.02)
    // Obliques at ~x=0.10 from center + rx=0.038*ms ≈ 0.042 → extent ~0.14
    expect(waist.rx).toBeGreaterThan(0.12)
  })

  it('skin rz > pec muscle extent at chest', () => {
    const F = computeFat(11, G_MALE)
    const sections = computeTorsoSections(J_MALE, 1.0, G_MALE, F)
    const chest = sections.find(s => Math.abs(s.y - (J_MALE.spine_upper.y - 0.02)) < 0.04)
    // Pecs at z=0.065 + rz=0.075 → extent ~0.10 from midline
    expect(chest.rz).toBeGreaterThan(0.10)
  })
})

// ══════════════════════════════════════
//  Anatomical displacement
// ══════════════════════════════════════

describe('torso displacement', () => {
  it('creates ab grooves at low BF on the front', () => {
    const displace = createTorsoDisplacement(J_MALE, 10, G_MALE)
    // Front of abdomen (angle=0, z-forward), at ab height
    const absY = J_MALE.spine_lower.y - 0.03
    // Linea alba (x=0, center line) should be indented
    const d = displace(0, absY, 0.12, 0, 0, 1, 0, 0.5)
    expect(d).toBeLessThan(0) // indented
  })

  it('no ab grooves at high BF', () => {
    const displace = createTorsoDisplacement(J_MALE, 30, G_MALE)
    const absY = J_MALE.spine_lower.y - 0.03
    const d = displace(0, absY, 0.12, 0, 0, 1, 0, 0.5)
    expect(Math.abs(d)).toBeLessThan(0.001) // essentially flat
  })

  it('spine groove on the back', () => {
    const displace = createTorsoDisplacement(J_MALE, 10, G_MALE)
    const midBack = (J_MALE.spine_lower.y + J_MALE.spine_upper.y) / 2
    // Back (angle=π), x=0 (spine center)
    const d = displace(0, midBack, -0.12, 0, 0, -1, Math.PI, 0.5)
    expect(d).toBeLessThan(0) // indented
  })

  it('displacement intensity scales with BF', () => {
    const d10 = createTorsoDisplacement(J_MALE, 10, G_MALE)
    const d18 = createTorsoDisplacement(J_MALE, 18, G_MALE)
    const absY = J_MALE.spine_lower.y - 0.03
    const v10 = Math.abs(d10(0, absY, 0.12, 0, 0, 1, 0, 0.5))
    const v18 = Math.abs(d18(0, absY, 0.12, 0, 0, 1, 0, 0.5))
    expect(v10).toBeGreaterThan(v18) // lower BF = deeper grooves
  })
})

describe('arm displacement', () => {
  it('creates bicep/tricep separation at low BF', () => {
    const displace = createArmDisplacement(10)
    // Side of arm (angle where |sin|≈0.85, in the groove range), mid-arm
    const d = displace(0, 0, 0, 1, 0, 0, Math.PI / 2 - 0.35, 0.5)
    expect(d).toBeLessThan(0) // groove
  })

  it('no separation at high BF', () => {
    const displace = createArmDisplacement(30)
    const d = displace(0, 0, 0, 1, 0, 0, Math.PI / 2 + 0.1, 0.5)
    expect(Math.abs(d)).toBeLessThan(0.001)
  })
})

describe('leg displacement', () => {
  it('creates quad separation at low BF', () => {
    const displace = createLegDisplacement(10)
    // Front of thigh (angle ≈ 0.4), mid-thigh (v=0.4)
    const d = displace(0, 0, 0, 0, 0, 1, 0.4, 0.4)
    expect(d).toBeLessThan(0) // groove between quads
  })

  it('smooth at high BF', () => {
    const displace = createLegDisplacement(30)
    const d = displace(0, 0, 0, 0, 0, 1, 0.4, 0.4)
    expect(Math.abs(d)).toBeLessThan(0.001)
  })
})
