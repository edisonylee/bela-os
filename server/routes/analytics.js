import { Router } from 'express'
import { getStatus } from '@bela/body-engine'

const router = Router()

// Time-series trend data for charting
router.get('/trends', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)

  const scans = req.db.prepare(`
    SELECT scanned_at, weight, body_fat_pct, skeletal_muscle_mass,
           visceral_fat_level, total_body_water_pct, bmi, bmr,
           fat_free_mass, health_score
    FROM scans
    ORDER BY scanned_at ASC
    LIMIT ?
  `).all(limit)

  // Return arrays keyed by metric for easy charting
  res.json({
    dates: scans.map(s => s.scanned_at),
    weight: scans.map(s => s.weight),
    bodyFat: scans.map(s => s.body_fat_pct),
    muscleMass: scans.map(s => s.skeletal_muscle_mass),
    visceralFat: scans.map(s => s.visceral_fat_level),
    bodyWater: scans.map(s => s.total_body_water_pct),
    bmi: scans.map(s => s.bmi),
    fatFreeMass: scans.map(s => s.fat_free_mass),
    healthScore: scans.map(s => s.health_score),
  })
})

// Current health score with breakdown
router.get('/score', (req, res) => {
  const latest = req.db.prepare(
    'SELECT * FROM scans ORDER BY scanned_at DESC LIMIT 1'
  ).get()

  if (!latest) {
    return res.status(404).json({ error: 'No scans found' })
  }

  const prev = req.db.prepare(
    'SELECT * FROM scans WHERE scanned_at < ? ORDER BY scanned_at DESC LIMIT 1'
  ).get(latest.scanned_at)

  res.json({
    score: latest.health_score,
    scan: latest,
    statuses: {
      fat: getStatus('fat', latest.body_fat_pct),
      muscle: getStatus('muscle', latest.skeletal_muscle_mass),
      visceral: getStatus('visceral', latest.visceral_fat_level),
      water: getStatus('water', latest.total_body_water_pct),
    },
    changes: prev ? {
      weight: +(latest.weight - prev.weight).toFixed(2),
      bodyFat: +(latest.body_fat_pct - prev.body_fat_pct).toFixed(2),
      muscleMass: +(latest.skeletal_muscle_mass - prev.skeletal_muscle_mass).toFixed(2),
      score: latest.health_score - prev.health_score,
    } : null,
  })
})

export default router
