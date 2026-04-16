import { Router } from 'express'
import { computeBodyParams } from '../services/scanProcessor.js'

const router = Router()

// Get computed body model parameters for a scan
router.get('/:scanId', (req, res) => {
  const scan = req.db.prepare('SELECT * FROM scans WHERE id = ?').get(req.params.scanId)
  if (!scan) {
    return res.status(404).json({ error: 'Scan not found' })
  }

  const params = computeBodyParams(scan)
  res.json({
    scanId: scan.id,
    scannedAt: scan.scanned_at,
    ...params,
  })
})

// Compare two scans' body parameters side by side
router.post('/compare', (req, res) => {
  const { scanIdA, scanIdB } = req.body
  if (!scanIdA || !scanIdB) {
    return res.status(400).json({ error: 'scanIdA and scanIdB are required' })
  }

  const scanA = req.db.prepare('SELECT * FROM scans WHERE id = ?').get(scanIdA)
  const scanB = req.db.prepare('SELECT * FROM scans WHERE id = ?').get(scanIdB)

  if (!scanA || !scanB) {
    return res.status(404).json({ error: 'One or both scans not found' })
  }

  const paramsA = computeBodyParams(scanA)
  const paramsB = computeBodyParams(scanB)

  res.json({
    a: { scanId: scanA.id, scannedAt: scanA.scanned_at, ...paramsA },
    b: { scanId: scanB.id, scannedAt: scanB.scanned_at, ...paramsB },
    deltas: {
      muscleScale: +(paramsB.muscleScale - paramsA.muscleScale).toFixed(4),
      fatZones: Object.fromEntries(
        Object.keys(paramsA.fatZones).map(k => [
          k, +((paramsB.fatZones[k] || 0) - (paramsA.fatZones[k] || 0)).toFixed(4)
        ])
      ),
    },
  })
})

export default router
