import express from 'express'
import cors from 'cors'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { existsSync, mkdirSync } from 'fs'
import { openDb, migrate } from './db/index.js'
import { seed } from './db/seed.js'
import { errorHandler, notFound } from './middleware/errors.js'
import scansRouter from './routes/scans.js'
import analyticsRouter from './routes/analytics.js'
import bodyRouter from './routes/body.js'
import importRouter from './routes/import.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

export function createApp(dbPath) {
  const app = express()

  // Ensure data directory exists
  const resolvedPath = dbPath || process.env.DATABASE_PATH || join(__dirname, '../data/bela.db')
  const dataDir = dirname(resolvedPath)
  if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true })

  // Initialize database
  const db = openDb(resolvedPath)
  migrate(db)
  seed(db)

  // Middleware
  app.use(cors())
  app.use(express.json({ limit: '5mb' })) // CSV imports can be large

  // Inject db into request
  app.use((req, _res, next) => {
    req.db = db
    next()
  })

  // API routes
  app.use('/api/scans/import', importRouter)
  app.use('/api/scans', scansRouter)
  app.use('/api/analytics', analyticsRouter)
  app.use('/api/body', bodyRouter)

  // Serve frontend in production
  if (process.env.NODE_ENV === 'production') {
    const distPath = join(__dirname, '../dist')
    app.use(express.static(distPath))
    app.get('*', (_req, res) => {
      res.sendFile(join(distPath, 'index.html'))
    })
  }

  // Error handling
  app.use(notFound)
  app.use(errorHandler)

  return { app, db }
}

// Start server when run directly
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  const port = parseInt(process.env.PORT) || 3001
  const { app } = createApp()

  app.listen(port, () => {
    console.log(`Bela OS API running on http://localhost:${port}`)
  })

  process.on('SIGINT', () => process.exit(0))
  process.on('SIGTERM', () => process.exit(0))
}
