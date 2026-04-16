import { Router } from 'express'
import { v4 as uuid } from 'uuid'
import { parseInBodyCSV } from '../services/inbodyParser.js'
import { computeDerivedFields } from '../services/scanProcessor.js'

const router = Router()

// Import InBody CSV data
router.post('/', (req, res) => {
  const { csv } = req.body
  if (!csv || typeof csv !== 'string') {
    return res.status(400).json({ error: 'Request body must contain a "csv" field with CSV text' })
  }

  const parsed = parseInBodyCSV(csv)

  const insert = req.db.prepare(`
    INSERT INTO scans (id, scanned_at, source, weight, body_fat_pct, skeletal_muscle_mass,
      visceral_fat_level, total_body_water_pct, bmi, bmr,
      seg_right_arm, seg_left_arm, seg_trunk, seg_right_leg, seg_left_leg,
      intracellular_water, extracellular_water, ecw_ratio,
      fat_free_mass, protein_mass, bone_mineral_content,
      seg_fat_right_arm, seg_fat_left_arm, seg_fat_trunk, seg_fat_right_leg, seg_fat_left_leg,
      health_score)
    VALUES (@id, @scanned_at, @source, @weight, @body_fat_pct, @skeletal_muscle_mass,
      @visceral_fat_level, @total_body_water_pct, @bmi, @bmr,
      @seg_right_arm, @seg_left_arm, @seg_trunk, @seg_right_leg, @seg_left_leg,
      @intracellular_water, @extracellular_water, @ecw_ratio,
      @fat_free_mass, @protein_mass, @bone_mineral_content,
      @seg_fat_right_arm, @seg_fat_left_arm, @seg_fat_trunk, @seg_fat_right_leg, @seg_fat_left_leg,
      @health_score)
  `)

  const ids = []
  const tx = req.db.transaction(() => {
    for (const scan of parsed) {
      const derived = computeDerivedFields({
        ...scan,
        weight: scan.weight,
        body_fat_pct: scan.body_fat_pct,
      })
      const id = uuid()
      ids.push(id)

      insert.run({
        id,
        scanned_at: scan.scanned_at || new Date().toISOString().slice(0, 10),
        source: 'csv_import',
        weight: scan.weight,
        body_fat_pct: scan.body_fat_pct,
        skeletal_muscle_mass: scan.skeletal_muscle_mass,
        visceral_fat_level: scan.visceral_fat_level ?? null,
        total_body_water_pct: scan.total_body_water_pct ?? null,
        bmi: scan.bmi ?? null,
        bmr: scan.bmr ?? null,
        seg_right_arm: scan.seg_right_arm ?? null,
        seg_left_arm: scan.seg_left_arm ?? null,
        seg_trunk: scan.seg_trunk ?? null,
        seg_right_leg: scan.seg_right_leg ?? null,
        seg_left_leg: scan.seg_left_leg ?? null,
        intracellular_water: scan.intracellular_water ?? null,
        extracellular_water: scan.extracellular_water ?? null,
        ecw_ratio: scan.ecw_ratio ?? null,
        fat_free_mass: derived.fat_free_mass,
        protein_mass: scan.protein_mass ?? null,
        bone_mineral_content: scan.bone_mineral_content ?? null,
        seg_fat_right_arm: scan.seg_fat_right_arm ?? null,
        seg_fat_left_arm: scan.seg_fat_left_arm ?? null,
        seg_fat_trunk: scan.seg_fat_trunk ?? null,
        seg_fat_right_leg: scan.seg_fat_right_leg ?? null,
        seg_fat_left_leg: scan.seg_fat_left_leg ?? null,
        health_score: derived.health_score,
      })
    }
  })

  tx()

  const imported = ids.map(id =>
    req.db.prepare('SELECT * FROM scans WHERE id = ?').get(id)
  )

  res.status(201).json({
    imported: imported.length,
    scans: imported,
  })
})

export default router
