import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { unlinkSync, existsSync } from 'fs'
import { createApp } from '../index.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const TEST_DB = join(__dirname, 'test-scans.db')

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

describe('GET /api/scans', () => {
  it('returns seeded scans', async () => {
    const res = await request(app).get('/api/scans')
    expect(res.status).toBe(200)
    expect(res.body.scans).toBeInstanceOf(Array)
    expect(res.body.scans.length).toBe(4) // seeded data
    expect(res.body.total).toBe(4)
  })

  it('returns scans sorted by date descending', async () => {
    const res = await request(app).get('/api/scans')
    const dates = res.body.scans.map(s => s.scanned_at)
    for (let i = 1; i < dates.length; i++) {
      expect(dates[i - 1] >= dates[i]).toBe(true)
    }
  })

  it('supports pagination', async () => {
    const res = await request(app).get('/api/scans?limit=2&offset=0')
    expect(res.body.scans.length).toBe(2)
    expect(res.body.total).toBe(4)
    expect(res.body.limit).toBe(2)
    expect(res.body.offset).toBe(0)
  })
})

describe('GET /api/scans/:id', () => {
  it('returns a single scan', async () => {
    const list = await request(app).get('/api/scans')
    const id = list.body.scans[0].id
    const res = await request(app).get(`/api/scans/${id}`)
    expect(res.status).toBe(200)
    expect(res.body.id).toBe(id)
    expect(res.body.weight).toBeDefined()
  })

  it('returns 404 for nonexistent scan', async () => {
    const res = await request(app).get('/api/scans/nonexistent-id')
    expect(res.status).toBe(404)
  })
})

describe('POST /api/scans', () => {
  it('creates a new scan with derived fields', async () => {
    const res = await request(app).post('/api/scans').send({
      scanned_at: '2026-05-01',
      weight: 71.0,
      body_fat_pct: 10.5,
      skeletal_muscle_mass: 37.2,
      visceral_fat_level: 2,
      total_body_water_pct: 66.0,
      bmi: 22.5,
      bmr: 1770,
      seg_right_arm: 115.0,
      seg_left_arm: 113.0,
      seg_trunk: 108.0,
      seg_right_leg: 107.0,
      seg_left_leg: 107.0,
    })

    expect(res.status).toBe(201)
    expect(res.body.id).toBeDefined()
    expect(res.body.health_score).toBeGreaterThan(0)
    expect(res.body.fat_free_mass).toBeCloseTo(71.0 * (1 - 10.5 / 100), 1)
    expect(res.body.source).toBe('manual')
  })

  it('rejects invalid body fat percentage', async () => {
    const res = await request(app).post('/api/scans').send({
      scanned_at: '2026-05-01',
      weight: 71.0,
      body_fat_pct: 75, // impossible
      skeletal_muscle_mass: 37.2,
    })
    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Validation failed')
  })

  it('rejects missing required fields', async () => {
    const res = await request(app).post('/api/scans').send({
      scanned_at: '2026-05-01',
      weight: 71.0,
      // missing body_fat_pct and skeletal_muscle_mass
    })
    expect(res.status).toBe(400)
  })
})

describe('DELETE /api/scans/:id', () => {
  it('deletes a scan', async () => {
    // Create a scan to delete
    const created = await request(app).post('/api/scans').send({
      scanned_at: '2026-06-01',
      weight: 70.0,
      body_fat_pct: 12.0,
      skeletal_muscle_mass: 36.0,
    })
    const id = created.body.id

    const res = await request(app).delete(`/api/scans/${id}`)
    expect(res.status).toBe(204)

    // Verify it's gone
    const check = await request(app).get(`/api/scans/${id}`)
    expect(check.status).toBe(404)
  })

  it('returns 404 for nonexistent scan', async () => {
    const res = await request(app).delete('/api/scans/nonexistent-id')
    expect(res.status).toBe(404)
  })
})

describe('GET /api/analytics/trends', () => {
  it('returns time-series data', async () => {
    const res = await request(app).get('/api/analytics/trends')
    expect(res.status).toBe(200)
    expect(res.body.dates).toBeInstanceOf(Array)
    expect(res.body.weight).toBeInstanceOf(Array)
    expect(res.body.bodyFat).toBeInstanceOf(Array)
    expect(res.body.muscleMass).toBeInstanceOf(Array)
    expect(res.body.healthScore).toBeInstanceOf(Array)
    expect(res.body.dates.length).toBeGreaterThan(0)
  })
})

describe('GET /api/analytics/score', () => {
  it('returns health score with breakdown', async () => {
    const res = await request(app).get('/api/analytics/score')
    expect(res.status).toBe(200)
    expect(res.body.score).toBeGreaterThan(0)
    expect(res.body.statuses).toBeDefined()
    expect(res.body.statuses.fat).toMatch(/GOOD|AVG|HIGH/)
    expect(res.body.statuses.muscle).toMatch(/GOOD|AVG|LOW/)
  })
})

describe('GET /api/body/:scanId', () => {
  it('returns computed body model parameters', async () => {
    const list = await request(app).get('/api/scans')
    const id = list.body.scans[0].id

    const res = await request(app).get(`/api/body/${id}`)
    expect(res.status).toBe(200)
    expect(res.body.muscleScale).toBeDefined()
    expect(res.body.fatZones).toBeDefined()
    expect(res.body.joints).toBeDefined()
    expect(res.body.sections.torso).toBeInstanceOf(Array)
    expect(res.body.sections.arms.L).toBeDefined()
    expect(res.body.sections.legs.R).toBeDefined()
  })
})
