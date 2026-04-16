import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import { readFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { unlinkSync, existsSync } from 'fs'
import { createApp } from '../index.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const TEST_DB = join(__dirname, 'test-import.db')

let app, db

beforeAll(() => {
  if (existsSync(TEST_DB)) unlinkSync(TEST_DB)
  const result = createApp(TEST_DB)
  app = result.app
  db = result.db
})

afterAll(() => {
  db.close()
  if (existsSync(TEST_DB)) unlinkSync(TEST_DB)
})

describe('POST /api/scans/import', () => {
  it('imports InBody CSV with correct parsing', async () => {
    const csv = readFileSync(join(__dirname, 'fixtures/sample-inbody.csv'), 'utf-8')
    const res = await request(app).post('/api/scans/import').send({ csv })

    expect(res.status).toBe(201)
    expect(res.body.imported).toBe(2)
    expect(res.body.scans).toHaveLength(2)

    // Verify first row parsed correctly
    const first = res.body.scans.find(s => s.scanned_at === '2026-04-13')
    expect(first.weight).toBe(72.2)
    expect(first.body_fat_pct).toBe(11.2)
    expect(first.skeletal_muscle_mass).toBe(36.7)
    expect(first.bmi).toBe(22.8)
    expect(first.bmr).toBe(1755)
    expect(first.visceral_fat_level).toBe(2)
    expect(first.seg_right_arm).toBe(113.7)
    expect(first.source).toBe('csv_import')
    expect(first.health_score).toBeGreaterThan(0)
    expect(first.fat_free_mass).toBeGreaterThan(0)

    // Extended InBody fields
    expect(first.intracellular_water).toBe(28.5)
    expect(first.extracellular_water).toBe(18.5)
    expect(first.ecw_ratio).toBe(0.394)
    expect(first.protein_mass).toBe(12.8)
    expect(first.bone_mineral_content).toBe(4.3)
  })

  it('rejects empty CSV', async () => {
    const res = await request(app).post('/api/scans/import').send({ csv: '' })
    expect(res.status).toBe(400)
  })

  it('rejects missing csv field', async () => {
    const res = await request(app).post('/api/scans/import').send({})
    expect(res.status).toBe(400)
  })

  it('rejects CSV with physiologically impossible values', async () => {
    const csv = 'Weight(kg),PBF(%),SMM(kg)\n5,95,2'
    const res = await request(app).post('/api/scans/import').send({ csv })
    expect(res.status).toBe(400)
  })
})

describe('InBody CSV parser', () => {
  it('handles TBW conversion from liters to percentage', async () => {
    const csv = readFileSync(join(__dirname, 'fixtures/sample-inbody.csv'), 'utf-8')
    const res = await request(app).post('/api/scans/import').send({ csv })

    // TBW was 47.0L with weight 72.2kg → 65.1%
    const first = res.body.scans.find(s => s.scanned_at === '2026-04-13')
    expect(first.total_body_water_pct).toBeCloseTo(65.1, 0)
  })
})
