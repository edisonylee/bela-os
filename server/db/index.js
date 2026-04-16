import Database from 'better-sqlite3'
import { readFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

export function openDb(dbPath) {
  const path = dbPath || process.env.DATABASE_PATH || join(__dirname, '../../data/bela.db')
  const db = new Database(path)

  // WAL mode for better concurrent read performance
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  return db
}

export function migrate(db) {
  const migration = readFileSync(join(__dirname, 'migrations/001_initial.sql'), 'utf-8')
  db.exec(migration)
}
