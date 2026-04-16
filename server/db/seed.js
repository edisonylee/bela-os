import { v4 as uuid } from 'uuid'
import { computeScore } from '@bela/body-engine'

// Seed data from real InBody scan history
const SEED_SCANS = [
  {
    scanned_at: '2026-04-13',
    source: 'inbody',
    weight: 72.2, body_fat_pct: 11.2, skeletal_muscle_mass: 36.7,
    visceral_fat_level: 2, total_body_water_pct: 65.1,
    bmi: 22.8, bmr: 1755,
    seg_right_arm: 113.7, seg_left_arm: 111.0, seg_trunk: 107.7,
    seg_right_leg: 106.9, seg_left_leg: 106.5,
  },
  {
    scanned_at: '2026-03-15',
    source: 'manual',
    weight: 73.0, body_fat_pct: 12.5, skeletal_muscle_mass: 36.0,
    visceral_fat_level: 3, total_body_water_pct: 63.8,
    bmi: 23.1, bmr: 1740,
    seg_right_arm: 110.5, seg_left_arm: 108.2, seg_trunk: 105.0,
    seg_right_leg: 104.5, seg_left_leg: 104.0,
  },
  {
    scanned_at: '2026-02-10',
    source: 'manual',
    weight: 73.8, body_fat_pct: 14.0, skeletal_muscle_mass: 35.2,
    visceral_fat_level: 4, total_body_water_pct: 62.0,
    bmi: 23.3, bmr: 1720,
    seg_right_arm: 107.8, seg_left_arm: 105.5, seg_trunk: 103.0,
    seg_right_leg: 102.8, seg_left_leg: 102.3,
  },
  {
    scanned_at: '2026-01-08',
    source: 'manual',
    weight: 74.5, body_fat_pct: 15.8, skeletal_muscle_mass: 34.5,
    visceral_fat_level: 5, total_body_water_pct: 60.5,
    bmi: 23.6, bmr: 1700,
    seg_right_arm: 105.0, seg_left_arm: 103.0, seg_trunk: 101.0,
    seg_right_leg: 101.0, seg_left_leg: 100.5,
  },
]

export function seed(db) {
  const existing = db.prepare('SELECT COUNT(*) as count FROM scans').get()
  if (existing.count > 0) return

  const insert = db.prepare(`
    INSERT INTO scans (id, scanned_at, source, weight, body_fat_pct, skeletal_muscle_mass,
      visceral_fat_level, total_body_water_pct, bmi, bmr,
      seg_right_arm, seg_left_arm, seg_trunk, seg_right_leg, seg_left_leg,
      fat_free_mass, health_score)
    VALUES (@id, @scanned_at, @source, @weight, @body_fat_pct, @skeletal_muscle_mass,
      @visceral_fat_level, @total_body_water_pct, @bmi, @bmr,
      @seg_right_arm, @seg_left_arm, @seg_trunk, @seg_right_leg, @seg_left_leg,
      @fat_free_mass, @health_score)
  `)

  const tx = db.transaction(() => {
    for (const scan of SEED_SCANS) {
      const score = computeScore({
        bodyFat: scan.body_fat_pct,
        muscleMass: scan.skeletal_muscle_mass,
        visceralFat: scan.visceral_fat_level,
        bodyWater: scan.total_body_water_pct,
        bmi: scan.bmi,
        bmr: scan.bmr,
      })
      insert.run({
        id: uuid(),
        ...scan,
        fat_free_mass: +(scan.weight * (1 - scan.body_fat_pct / 100)).toFixed(2),
        health_score: score,
      })
    }
  })

  tx()
}
