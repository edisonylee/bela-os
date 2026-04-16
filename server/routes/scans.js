import { Router } from 'express'
import { z } from 'zod/v4'
import { v4 as uuid } from 'uuid'
import { validate } from '../middleware/validate.js'
import { computeDerivedFields } from '../services/scanProcessor.js'

const router = Router()

const CreateScanSchema = z.object({
  scanned_at: z.string().min(1),
  weight: z.number().min(20).max(300),
  body_fat_pct: z.number().min(3).max(60),
  skeletal_muscle_mass: z.number().min(10).max(80),
  visceral_fat_level: z.number().min(1).max(30).optional(),
  total_body_water_pct: z.number().min(30).max(80).optional(),
  bmi: z.number().min(10).max(60).optional(),
  bmr: z.number().min(800).max(4000).optional(),
  seg_right_arm: z.number().min(50).max(200).optional(),
  seg_left_arm: z.number().min(50).max(200).optional(),
  seg_trunk: z.number().min(50).max(200).optional(),
  seg_right_leg: z.number().min(50).max(200).optional(),
  seg_left_leg: z.number().min(50).max(200).optional(),
  intracellular_water: z.number().optional(),
  extracellular_water: z.number().optional(),
  ecw_ratio: z.number().optional(),
  protein_mass: z.number().optional(),
  bone_mineral_content: z.number().optional(),
  seg_fat_right_arm: z.number().optional(),
  seg_fat_left_arm: z.number().optional(),
  seg_fat_trunk: z.number().optional(),
  seg_fat_right_leg: z.number().optional(),
  seg_fat_left_leg: z.number().optional(),
  impedance_json: z.string().optional(),
  source: z.enum(['inbody', 'manual', 'csv_import']).optional(),
})

// List scans (paginated, newest first)
router.get('/', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 50, 100)
  const offset = parseInt(req.query.offset) || 0

  const scans = req.db.prepare(
    'SELECT * FROM scans ORDER BY scanned_at DESC LIMIT ? OFFSET ?'
  ).all(limit, offset)

  const total = req.db.prepare('SELECT COUNT(*) as count FROM scans').get().count

  res.json({ scans, total, limit, offset })
})

// Get single scan
router.get('/:id', (req, res) => {
  const scan = req.db.prepare('SELECT * FROM scans WHERE id = ?').get(req.params.id)
  if (!scan) {
    return res.status(404).json({ error: 'Scan not found' })
  }
  res.json(scan)
})

// Create scan
router.post('/', validate(CreateScanSchema), (req, res) => {
  const data = req.validated
  const derived = computeDerivedFields(data)
  const id = uuid()

  req.db.prepare(`
    INSERT INTO scans (id, scanned_at, source, weight, body_fat_pct, skeletal_muscle_mass,
      visceral_fat_level, total_body_water_pct, bmi, bmr,
      seg_right_arm, seg_left_arm, seg_trunk, seg_right_leg, seg_left_leg,
      intracellular_water, extracellular_water, ecw_ratio,
      protein_mass, bone_mineral_content,
      seg_fat_right_arm, seg_fat_left_arm, seg_fat_trunk, seg_fat_right_leg, seg_fat_left_leg,
      impedance_json, fat_free_mass, health_score)
    VALUES (@id, @scanned_at, @source, @weight, @body_fat_pct, @skeletal_muscle_mass,
      @visceral_fat_level, @total_body_water_pct, @bmi, @bmr,
      @seg_right_arm, @seg_left_arm, @seg_trunk, @seg_right_leg, @seg_left_leg,
      @intracellular_water, @extracellular_water, @ecw_ratio,
      @protein_mass, @bone_mineral_content,
      @seg_fat_right_arm, @seg_fat_left_arm, @seg_fat_trunk, @seg_fat_right_leg, @seg_fat_left_leg,
      @impedance_json, @fat_free_mass, @health_score)
  `).run({
    id,
    source: data.source || 'manual',
    scanned_at: data.scanned_at,
    weight: data.weight,
    body_fat_pct: data.body_fat_pct,
    skeletal_muscle_mass: data.skeletal_muscle_mass,
    visceral_fat_level: data.visceral_fat_level ?? null,
    total_body_water_pct: data.total_body_water_pct ?? null,
    bmi: data.bmi ?? null,
    bmr: data.bmr ?? null,
    seg_right_arm: data.seg_right_arm ?? null,
    seg_left_arm: data.seg_left_arm ?? null,
    seg_trunk: data.seg_trunk ?? null,
    seg_right_leg: data.seg_right_leg ?? null,
    seg_left_leg: data.seg_left_leg ?? null,
    intracellular_water: data.intracellular_water ?? null,
    extracellular_water: data.extracellular_water ?? null,
    ecw_ratio: data.ecw_ratio ?? null,
    protein_mass: data.protein_mass ?? null,
    bone_mineral_content: data.bone_mineral_content ?? null,
    seg_fat_right_arm: data.seg_fat_right_arm ?? null,
    seg_fat_left_arm: data.seg_fat_left_arm ?? null,
    seg_fat_trunk: data.seg_fat_trunk ?? null,
    seg_fat_right_leg: data.seg_fat_right_leg ?? null,
    seg_fat_left_leg: data.seg_fat_left_leg ?? null,
    impedance_json: data.impedance_json ?? null,
    ...derived,
  })

  const scan = req.db.prepare('SELECT * FROM scans WHERE id = ?').get(id)
  res.status(201).json(scan)
})

// Delete scan
router.delete('/:id', (req, res) => {
  const result = req.db.prepare('DELETE FROM scans WHERE id = ?').run(req.params.id)
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Scan not found' })
  }
  res.status(204).end()
})

export default router
