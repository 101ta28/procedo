import Database from 'better-sqlite3'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const SCHEMA_VERSION = '1.0.0'
const UI_MODE_KEY = 'ui_mode'
const SETTINGS_KEY = 'settings_json'

export type AppSettings = {
  autoSaveEnabled: boolean
  autoSaveDelayMs: number
  confirmBeforeDelete: boolean
}

const defaultSettings: AppSettings = {
  autoSaveEnabled: true,
  autoSaveDelayMs: 900,
  confirmBeforeDelete: true,
}

let currentDb: Database.Database | null = null
let currentPath: string | null = null

function getSchemaSql(): string {
  const appRoot = process.env.APP_ROOT ?? path.join(process.cwd())
  const schemaPath = path.join(appRoot, 'electron', 'db', 'schema.sql')
  return fs.readFileSync(schemaPath, 'utf-8')
}

function initializeSchema(db: Database.Database): void {
  const schemaSql = getSchemaSql()
  db.exec(schemaSql)
  db.prepare('INSERT OR IGNORE INTO meta(key, value) VALUES(?, ?)').run(
    'schema_version',
    SCHEMA_VERSION
  )
}

export function ensureSchemaVersion(db: Database.Database): void {
  const metaRow = db
    .prepare('SELECT name FROM sqlite_master WHERE type = ? AND name = ?')
    .get('table', 'meta') as { name?: string } | undefined

  if (!metaRow?.name) {
    initializeSchema(db)
    return
  }

  const row = db
    .prepare('SELECT value FROM meta WHERE key = ?')
    .get('schema_version') as { value?: string } | undefined

  if (!row?.value) {
    db.prepare('INSERT OR IGNORE INTO meta(key, value) VALUES(?, ?)').run(
      'schema_version',
      SCHEMA_VERSION
    )
    return
  }

  if (row.value !== SCHEMA_VERSION) {
    throw new Error(`Schema version mismatch: expected ${SCHEMA_VERSION}, got ${row.value}`)
  }
}

function openConnection(dbPath: string): Database.Database {
  const db = new Database(dbPath)
  ensureSchemaVersion(db)
  return db
}

function requireDb(): Database.Database {
  if (!currentDb) {
    throw new Error('Database is not open')
  }
  return currentDb
}

function nowIso(): string {
  return new Date().toISOString()
}

export function createDatabase(dbPath: string): { dbPath: string } {
  currentDb?.close()
  currentDb = openConnection(dbPath)
  currentPath = dbPath
  return { dbPath }
}

export function openDatabase(dbPath: string): { dbPath: string } {
  currentDb?.close()
  currentDb = openConnection(dbPath)
  currentPath = dbPath
  return { dbPath }
}

export function closeDatabase(): void {
  currentDb?.close()
  currentDb = null
  currentPath = null
}

export function getCurrentDatabasePath(): string | null {
  return currentPath
}

export function getUiMode(): 'editor' | 'viewer' {
  const db = requireDb()
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(UI_MODE_KEY) as
    | { value?: string }
    | undefined
  return row?.value === 'viewer' ? 'viewer' : 'editor'
}

export function setUiMode(mode: 'editor' | 'viewer'): void {
  const db = requireDb()
  db.prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(UI_MODE_KEY, mode)
}

function normalizeSettings(settings: AppSettings): AppSettings {
  const delay = Number.isFinite(settings.autoSaveDelayMs) ? settings.autoSaveDelayMs : 900
  return {
    autoSaveEnabled: Boolean(settings.autoSaveEnabled),
    autoSaveDelayMs: Math.min(5000, Math.max(400, Math.round(delay))),
    confirmBeforeDelete: Boolean(settings.confirmBeforeDelete),
  }
}

export function getSettings(): AppSettings {
  const db = requireDb()
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(SETTINGS_KEY) as
    | { value?: string }
    | undefined
  if (!row?.value) {
    return { ...defaultSettings }
  }
  try {
    const parsed = JSON.parse(row.value) as Partial<AppSettings>
    return normalizeSettings({ ...defaultSettings, ...parsed })
  } catch (error) {
    return { ...defaultSettings }
  }
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const db = requireDb()
  const current = getSettings()
  const next = normalizeSettings({ ...current, ...patch })
  db.prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(SETTINGS_KEY, JSON.stringify(next))
  return next
}

export type DocumentRow = {
  doc_id: string
  title: string
  description: string | null
  language: string
  version_major: number
  version_minor: number
  created_at: string
  updated_at: string
  author: string | null
  tags: string | null
  metadata_json: string | null
}

export function createDocument(input: { title: string; description?: string | null }): { doc_id: string } {
  const db = requireDb()
  const docId = crypto.randomUUID()
  const timestamp = nowIso()
  db.prepare(
    `INSERT INTO documents (
      doc_id, title, description, language, version_major, version_minor,
      created_at, updated_at, author, tags, metadata_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    docId,
    input.title,
    input.description ?? null,
    'ja',
    1,
    0,
    timestamp,
    timestamp,
    null,
    null,
    null
  )
  return { doc_id: docId }
}

export function listDocuments(): DocumentRow[] {
  const db = requireDb()
  return db
    .prepare('SELECT * FROM documents ORDER BY updated_at DESC')
    .all() as DocumentRow[]
}

export function getDocument(docId: string): DocumentRow | null {
  const db = requireDb()
  const row = db.prepare('SELECT * FROM documents WHERE doc_id = ?').get(docId)
  return (row as DocumentRow | undefined) ?? null
}

export function updateDocument(
  docId: string,
  patch: { title?: string; description?: string | null }
): void {
  const db = requireDb()
  const existing = getDocument(docId)
  if (!existing) {
    throw new Error('Document not found')
  }
  const nextTitle = patch.title ?? existing.title
  const nextDescription = patch.description ?? existing.description
  db.prepare('UPDATE documents SET title = ?, description = ?, updated_at = ? WHERE doc_id = ?').run(
    nextTitle,
    nextDescription,
    nowIso(),
    docId
  )
}

export function deleteDocument(docId: string): void {
  const db = requireDb()
  db.prepare('DELETE FROM documents WHERE doc_id = ?').run(docId)
}

export type StepRow = {
  step_id: string
  doc_id: string
  ordinal: number
  title: string
  description: string | null
  estimated_minutes: number | null
  responsible: string | null
  preconditions: string | null
  safety_notes: string | null
  acceptance_criteria: string | null
  created_at: string
  updated_at: string
}

export function createStep(input: { doc_id: string; title: string; description?: string | null }): {
  step_id: string
} {
  const db = requireDb()
  const stepId = crypto.randomUUID()
  const timestamp = nowIso()
  const nextOrdinal = db
    .prepare('SELECT COALESCE(MAX(ordinal), -1) + 1 as nextOrdinal FROM steps WHERE doc_id = ?')
    .get(input.doc_id) as { nextOrdinal: number }
  db.prepare(
    `INSERT INTO steps (
      step_id, doc_id, ordinal, title, description, estimated_minutes,
      responsible, preconditions, safety_notes, acceptance_criteria, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    stepId,
    input.doc_id,
    nextOrdinal.nextOrdinal,
    input.title,
    input.description ?? null,
    null,
    null,
    null,
    null,
    null,
    timestamp,
    timestamp
  )
  return { step_id: stepId }
}

export function listSteps(docId: string): StepRow[] {
  const db = requireDb()
  return db
    .prepare('SELECT * FROM steps WHERE doc_id = ? ORDER BY ordinal ASC')
    .all(docId) as StepRow[]
}

export function updateStep(
  stepId: string,
  patch: { title?: string; description?: string | null; ordinal?: number }
): void {
  const db = requireDb()
  const existing = db
    .prepare('SELECT * FROM steps WHERE step_id = ?')
    .get(stepId) as StepRow | undefined
  if (!existing) {
    throw new Error('Step not found')
  }
  const nextTitle = patch.title ?? existing.title
  const nextDescription = patch.description ?? existing.description
  const nextOrdinal = patch.ordinal ?? existing.ordinal
  db.prepare(
    'UPDATE steps SET title = ?, description = ?, ordinal = ?, updated_at = ? WHERE step_id = ?'
  ).run(nextTitle, nextDescription, nextOrdinal, nowIso(), stepId)
}

export function deleteStep(stepId: string): void {
  const db = requireDb()
  db.prepare('DELETE FROM steps WHERE step_id = ?').run(stepId)
}

export type ImageRow = {
  image_id: string
  doc_id: string
  filename: string
  mime: string
  width: number | null
  height: number | null
  size: number | null
  sha256: string | null
  created_at: string
  updated_at: string
}

export type StepImageRow = ImageRow & {
  position: number
  caption: string | null
}

export function addImage(input: {
  doc_id: string
  filename: string
  mime: string
  buffer: Buffer
}): { image_id: string; size: number } {
  const db = requireDb()
  const imageId = crypto.randomUUID()
  const timestamp = nowIso()
  const size = input.buffer.length
  db.prepare(
    `INSERT INTO images (
      image_id, doc_id, filename, mime, width, height, size, sha256, blob, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    imageId,
    input.doc_id,
    input.filename,
    input.mime,
    null,
    null,
    size,
    null,
    input.buffer,
    timestamp,
    timestamp
  )
  return { image_id: imageId, size }
}

export function listImages(docId: string): ImageRow[] {
  const db = requireDb()
  return db
    .prepare(
      'SELECT image_id, doc_id, filename, mime, width, height, size, sha256, created_at, updated_at FROM images WHERE doc_id = ? ORDER BY created_at DESC'
    )
    .all(docId) as ImageRow[]
}

export function listStepImages(stepId: string): StepImageRow[] {
  const db = requireDb()
  return db
    .prepare(
      `SELECT images.image_id, images.doc_id, images.filename, images.mime, images.width, images.height,
        images.size, images.sha256, images.created_at, images.updated_at,
        step_images.position, step_images.caption
       FROM step_images
       INNER JOIN images ON images.image_id = step_images.image_id
       WHERE step_images.step_id = ?
       ORDER BY step_images.position ASC, images.created_at ASC`
    )
    .all(stepId) as StepImageRow[]
}

export function getImage(imageId: string): { image: ImageRow; blob: Buffer } | null {
  const db = requireDb()
  const row = db.prepare('SELECT * FROM images WHERE image_id = ?').get(imageId) as
    | (ImageRow & { blob: Buffer })
    | undefined
  if (!row) {
    return null
  }
  const { blob, ...image } = row
  return { image, blob }
}

export function linkStepImage(input: { step_id: string; image_id: string; caption?: string | null }): void {
  const db = requireDb()
  const nextPosition = db
    .prepare('SELECT COALESCE(MAX(position), -1) + 1 as nextPosition FROM step_images WHERE step_id = ?')
    .get(input.step_id) as { nextPosition: number }
  db.prepare(
    'INSERT INTO step_images(step_id, image_id, position, caption) VALUES (?, ?, ?, ?)'
  ).run(input.step_id, input.image_id, nextPosition.nextPosition, input.caption ?? null)
}

export function unlinkStepImage(input: { step_id: string; image_id: string }): void {
  const db = requireDb()
  db.prepare('DELETE FROM step_images WHERE step_id = ? AND image_id = ?').run(
    input.step_id,
    input.image_id
  )
}

export function deleteImage(imageId: string): void {
  const db = requireDb()
  db.prepare('DELETE FROM images WHERE image_id = ?').run(imageId)
}
