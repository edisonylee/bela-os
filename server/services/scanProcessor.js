import {
  computeScore, computeFat, genderMods, resolveJoints,
  computeTorsoSections, computeArmSections, computeLegSections,
} from '@bela/body-engine'

// Compute health score from scan data
export function computeHealthScore(scan) {
  return computeScore({
    bodyFat: scan.body_fat_pct,
    muscleMass: scan.skeletal_muscle_mass,
    visceralFat: scan.visceral_fat_level ?? 5,
    bodyWater: scan.total_body_water_pct ?? 55,
    bmi: scan.bmi ?? 22,
    bmr: scan.bmr ?? 1700,
  })
}

// Compute body model parameters for a scan — fat zones, muscle scale,
// section radii that the 3D renderer uses
export function computeBodyParams(scan, gender = 'male') {
  const bodyFat = scan.body_fat_pct
  const muscleMass = scan.skeletal_muscle_mass
  const ms = Math.max(0.82, Math.min(1.4, 0.82 + (muscleMass / 70) * 0.58))
  const G = genderMods(gender)
  const J = resolveJoints(G)
  const F = computeFat(bodyFat, G)

  const torso = computeTorsoSections(J, ms, G, F)
  const armL = computeArmSections(J, ms, G, F, 'L')
  const armR = computeArmSections(J, ms, G, F, 'R')
  const legL = computeLegSections(J, ms, G, F, 'L')
  const legR = computeLegSections(J, ms, G, F, 'R')

  return {
    muscleScale: ms,
    fatZones: F,
    joints: J,
    sections: {
      torso,
      arms: { L: armL, R: armR },
      legs: { L: legL, R: legR },
    },
  }
}

// Compute derived fields that should be stored alongside the scan
export function computeDerivedFields(scan) {
  return {
    fat_free_mass: +(scan.weight * (1 - scan.body_fat_pct / 100)).toFixed(2),
    health_score: computeHealthScore(scan),
  }
}
