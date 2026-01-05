import { dialog, ipcMain } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import {
  addImage,
  AppSettings,
  createDatabase,
  createDocument,
  createStep,
  deleteDocument,
  deleteImage,
  deleteStep,
  getDocument,
  getCurrentDatabasePath,
  getImage,
  getSettings,
  listDocuments,
  listImages,
  listStepImages,
  linkStepImage,
  listSteps,
  openDatabase,
  getUiMode,
  setUiMode,
  unlinkStepImage,
  updateDocument,
  updateStep,
  updateSettings,
} from '../db'

type DbResult = { ok: boolean; dbPath?: string; error?: string }

const LOCK_SUFFIX = '.lock'
const BACKUP_DIR_NAME = '.procedo_backups'
const MAX_BACKUPS = 10
const MAX_IMAGE_BYTES = 10 * 1024 * 1024

function getLockPath(dbPath: string): string {
  return `${dbPath}${LOCK_SUFFIX}`
}

async function ensureDbLock(dbPath: string): Promise<{ ok: boolean; error?: string }> {
  const lockPath = getLockPath(dbPath)
  if (fs.existsSync(lockPath)) {
    try {
      const raw = fs.readFileSync(lockPath, 'utf-8')
      const payload = JSON.parse(raw) as { pid?: number }
      if (payload.pid && payload.pid === process.pid) {
        return { ok: true }
      }
    } catch (error) {
      // Continue to prompt if the lock file is unreadable or malformed.
    }
    const confirm = await dialog.showMessageBox({
      type: 'warning',
      buttons: ['強制解除する', 'キャンセル'],
      defaultId: 1,
      cancelId: 1,
      title: 'Lock Detected',
      message: '既に別の Procedo がこのファイルを開いています。強制解除しますか？',
      detail: dbPath,
    })
    if (confirm.response !== 0) {
      return { ok: false, error: 'locked' }
    }
    try {
      fs.unlinkSync(lockPath)
    } catch (error) {
      return { ok: false, error: 'failed to remove lock' }
    }
  }
  try {
    const payload = {
      pid: process.pid,
      created_at: new Date().toISOString(),
    }
    fs.writeFileSync(lockPath, JSON.stringify(payload), { encoding: 'utf-8', flag: 'wx' })
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'failed to lock' }
  }
}

export function releaseDbLock(dbPath: string): void {
  const lockPath = getLockPath(dbPath)
  try {
    if (fs.existsSync(lockPath)) {
      fs.unlinkSync(lockPath)
    }
  } catch (error) {
    // Ignore release errors; the lock file can be cleaned manually if needed.
  }
}

function maybeBackup(dbPath: string | null): void {
  if (!dbPath) {
    return
  }
  if (!fs.existsSync(dbPath)) {
    return
  }
  const backupDir = path.join(path.dirname(dbPath), BACKUP_DIR_NAME)
  try {
    fs.mkdirSync(backupDir, { recursive: true })
  } catch (error) {
    return
  }
  const ext = path.extname(dbPath)
  const base = path.basename(dbPath, ext)
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupName = `${base}-${timestamp}${ext || '.prcd'}`
  const backupPath = path.join(backupDir, backupName)
  try {
    fs.copyFileSync(dbPath, backupPath)
  } catch (error) {
    return
  }
  try {
    const backups = fs
      .readdirSync(backupDir)
      .filter((name) => name.startsWith(`${base}-`) && name.endsWith(ext || '.prcd'))
      .map((name) => {
        const full = path.join(backupDir, name)
        const stat = fs.statSync(full)
        return { name, full, mtimeMs: stat.mtimeMs }
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
    if (backups.length > MAX_BACKUPS) {
      const stale = backups.slice(MAX_BACKUPS)
      for (const item of stale) {
        try {
          fs.unlinkSync(item.full)
        } catch (error) {
          // Ignore cleanup errors.
        }
      }
    }
  } catch (error) {
    // Ignore rotation errors.
  }
}

export function registerIpcHandlers(): void {
  ipcMain.handle('db:create', async (): Promise<DbResult> => {
    const result = await dialog.showSaveDialog({
      title: 'Create Procedo File',
      defaultPath: path.join(process.cwd(), 'procedo.prcd'),
      filters: [{ name: 'Procedo File', extensions: ['prcd'] }],
      properties: ['createDirectory'],
    })

    if (result.canceled || !result.filePath) {
      return { ok: false, error: 'canceled' }
    }
    if (path.extname(result.filePath).toLowerCase() !== '.prcd') {
      return { ok: false, error: 'invalid file type' }
    }

    if (fs.existsSync(result.filePath)) {
      try {
        const stat = fs.statSync(result.filePath)
        if (!stat.isFile()) {
          return { ok: false, error: 'invalid file type' }
        }
      } catch (error) {
        return { ok: false, error: 'invalid file type' }
      }
      const confirm = await dialog.showMessageBox({
        type: 'warning',
        buttons: ['上書きする', 'キャンセル'],
        defaultId: 1,
        cancelId: 1,
        title: 'Confirm Overwrite',
        message: '既存のファイルを上書きしますか？',
        detail: result.filePath,
      })
      if (confirm.response !== 0) {
        return { ok: false, error: 'canceled' }
      }
    }

    try {
      const existingPath = getCurrentDatabasePath()
      if (existingPath && existingPath !== result.filePath) {
        releaseDbLock(existingPath)
      }
      const lockResult = await ensureDbLock(result.filePath)
      if (!lockResult.ok) {
        return { ok: false, error: lockResult.error ?? 'locked' }
      }
      const { dbPath } = createDatabase(result.filePath)
      const docs = listDocuments()
      if (docs.length === 0) {
        const baseTitle = path.basename(dbPath, path.extname(dbPath)) || '新規手順書'
        createDocument({ title: baseTitle, description: null })
      }
      return { ok: true, dbPath }
    } catch (error) {
      releaseDbLock(result.filePath)
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle('db:open', async (): Promise<DbResult> => {
    const result = await dialog.showOpenDialog({
      title: 'Open Procedo File',
      defaultPath: process.cwd(),
      filters: [{ name: 'Procedo File', extensions: ['prcd'] }],
      properties: ['openFile'],
    })

    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, error: 'canceled' }
    }
    if (path.extname(result.filePaths[0]).toLowerCase() !== '.prcd') {
      return { ok: false, error: 'invalid file type' }
    }
    try {
      const stat = fs.statSync(result.filePaths[0])
      if (!stat.isFile()) {
        return { ok: false, error: 'invalid file type' }
      }
    } catch (error) {
      return { ok: false, error: 'invalid file type' }
    }

    try {
      const existingPath = getCurrentDatabasePath()
      if (existingPath && existingPath !== result.filePaths[0]) {
        releaseDbLock(existingPath)
      }
      const lockResult = await ensureDbLock(result.filePaths[0])
      if (!lockResult.ok) {
        return { ok: false, error: lockResult.error ?? 'locked' }
      }
      const { dbPath } = openDatabase(result.filePaths[0])
      const docs = listDocuments()
      if (docs.length === 0) {
        const baseTitle = path.basename(dbPath, path.extname(dbPath)) || '新規手順書'
        createDocument({ title: baseTitle, description: null })
      }
      return { ok: true, dbPath }
    } catch (error) {
      releaseDbLock(result.filePaths[0])
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle('db:open_path', async (_event, input: { path?: string }): Promise<DbResult> => {
    if (!input?.path) {
      return { ok: false, error: 'path is required' }
    }
    if (path.extname(input.path).toLowerCase() !== '.prcd') {
      return { ok: false, error: 'invalid file type' }
    }
    if (!fs.existsSync(input.path)) {
      return { ok: false, error: 'file not found' }
    }
    try {
      const stat = fs.statSync(input.path)
      if (!stat.isFile()) {
        return { ok: false, error: 'invalid file type' }
      }
    } catch (error) {
      return { ok: false, error: 'invalid file type' }
    }
    try {
      const existingPath = getCurrentDatabasePath()
      if (existingPath && existingPath !== input.path) {
        releaseDbLock(existingPath)
      }
      const lockResult = await ensureDbLock(input.path)
      if (!lockResult.ok) {
        return { ok: false, error: lockResult.error ?? 'locked' }
      }
      const { dbPath } = openDatabase(input.path)
      const docs = listDocuments()
      if (docs.length === 0) {
        const baseTitle = path.basename(dbPath, path.extname(dbPath)) || '新規手順書'
        createDocument({ title: baseTitle, description: null })
      }
      return { ok: true, dbPath }
    } catch (error) {
      releaseDbLock(input.path)
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle('ui:get_mode', async () => {
    try {
      return { ok: true, mode: getUiMode() }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle('ui:set_mode', async (_event, input: { mode?: 'editor' | 'viewer' }) => {
    if (!input?.mode) {
      return { ok: false, error: 'mode is required' }
    }
    try {
      setUiMode(input.mode)
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle('settings:get', async () => {
    try {
      const settings = getSettings()
      return { ok: true, settings }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle('settings:update', async (_event, input: { patch?: Partial<AppSettings> }) => {
    if (!input?.patch) {
      return { ok: false, error: 'patch is required' }
    }
    try {
      const settings = updateSettings(input.patch)
      maybeBackup(getCurrentDatabasePath())
      return { ok: true, settings }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle('doc:create', async (_event, input: { title?: string; description?: string | null }) => {
    if (!input?.title?.trim()) {
      return { ok: false, error: 'title is required' }
    }
    try {
      const { doc_id } = createDocument({ title: input.title.trim(), description: input.description })
      maybeBackup(getCurrentDatabasePath())
      return { ok: true, doc_id }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle('doc:list', async () => {
    try {
      const docs = listDocuments()
      return { ok: true, docs }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle('doc:get', async (_event, input: { doc_id?: string }) => {
    if (!input?.doc_id) {
      return { ok: false, error: 'doc_id is required' }
    }
    try {
      const doc = getDocument(input.doc_id)
      return { ok: true, doc }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle(
    'doc:update',
    async (_event, input: { doc_id?: string; patch?: { title?: string; description?: string | null } }) => {
      if (!input?.doc_id || !input.patch) {
        return { ok: false, error: 'doc_id and patch are required' }
      }
      if (typeof input.patch.title === 'string' && input.patch.title.trim() === '') {
        return { ok: false, error: 'title is required' }
      }
      try {
        updateDocument(input.doc_id, input.patch)
        maybeBackup(getCurrentDatabasePath())
        return { ok: true }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
      }
    }
  )

  ipcMain.handle('doc:delete', async (_event, input: { doc_id?: string }) => {
    if (!input?.doc_id) {
      return { ok: false, error: 'doc_id is required' }
    }
    try {
      deleteDocument(input.doc_id)
      maybeBackup(getCurrentDatabasePath())
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle(
    'step:create',
    async (_event, input: { doc_id?: string; title?: string; description?: string | null }) => {
      if (!input?.doc_id) {
        return { ok: false, error: 'doc_id is required' }
      }
      if (!input?.title?.trim()) {
        return { ok: false, error: 'title is required' }
      }
      try {
        const { step_id } = createStep({
          doc_id: input.doc_id,
          title: input.title.trim(),
          description: input.description,
        })
        maybeBackup(getCurrentDatabasePath())
        return { ok: true, step_id }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
      }
    }
  )

  ipcMain.handle('step:list', async (_event, input: { doc_id?: string }) => {
    if (!input?.doc_id) {
      return { ok: false, error: 'doc_id is required' }
    }
    try {
      const steps = listSteps(input.doc_id)
      return { ok: true, steps }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle(
    'step:update',
    async (
      _event,
      input: { step_id?: string; patch?: { title?: string; description?: string | null; ordinal?: number } }
    ) => {
      if (!input?.step_id || !input.patch) {
        return { ok: false, error: 'step_id and patch are required' }
      }
      if (typeof input.patch.title === 'string' && input.patch.title.trim() === '') {
        return { ok: false, error: 'title is required' }
      }
      try {
        updateStep(input.step_id, input.patch)
        maybeBackup(getCurrentDatabasePath())
        return { ok: true }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
      }
    }
  )

  ipcMain.handle('step:delete', async (_event, input: { step_id?: string }) => {
    if (!input?.step_id) {
      return { ok: false, error: 'step_id is required' }
    }
    try {
      deleteStep(input.step_id)
      maybeBackup(getCurrentDatabasePath())
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle(
    'image:add',
    async (
      _event,
      input: { doc_id?: string; filename?: string; mime?: string; buffer?: ArrayBuffer }
    ) => {
      if (!input?.doc_id) {
        return { ok: false, error: 'doc_id is required' }
      }
      if (!input?.filename || !input?.mime || !input?.buffer) {
        return { ok: false, error: 'filename, mime, buffer are required' }
      }
      if (!input.mime.startsWith('image/')) {
        return { ok: false, error: 'invalid image type' }
      }
      try {
        const data = Buffer.from(new Uint8Array(input.buffer))
        if (data.length === 0) {
          return { ok: false, error: 'empty image' }
        }
        if (data.length > MAX_IMAGE_BYTES) {
          return { ok: false, error: 'image too large' }
        }
        const { image_id, size } = addImage({
          doc_id: input.doc_id,
          filename: input.filename,
          mime: input.mime,
          buffer: data,
        })
        maybeBackup(getCurrentDatabasePath())
        return { ok: true, image_id, size }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
      }
    }
  )

  ipcMain.handle('image:list', async (_event, input: { doc_id?: string }) => {
    if (!input?.doc_id) {
      return { ok: false, error: 'doc_id is required' }
    }
    try {
      const images = listImages(input.doc_id)
      return { ok: true, images }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle('step_image:list', async (_event, input: { step_id?: string }) => {
    if (!input?.step_id) {
      return { ok: false, error: 'step_id is required' }
    }
    try {
      const images = listStepImages(input.step_id)
      return { ok: true, images }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle(
    'step_image:link',
    async (_event, input: { step_id?: string; image_id?: string; caption?: string | null }) => {
      if (!input?.step_id || !input?.image_id) {
        return { ok: false, error: 'step_id and image_id are required' }
      }
      try {
        linkStepImage({ step_id: input.step_id, image_id: input.image_id, caption: input.caption })
        maybeBackup(getCurrentDatabasePath())
        return { ok: true }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
      }
    }
  )

  ipcMain.handle('step_image:unlink', async (_event, input: { step_id?: string; image_id?: string }) => {
    if (!input?.step_id || !input?.image_id) {
      return { ok: false, error: 'step_id and image_id are required' }
    }
    try {
      unlinkStepImage({ step_id: input.step_id, image_id: input.image_id })
      maybeBackup(getCurrentDatabasePath())
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle('image:get', async (_event, input: { image_id?: string }) => {
    if (!input?.image_id) {
      return { ok: false, error: 'image_id is required' }
    }
    try {
      const result = getImage(input.image_id)
      if (!result) {
        return { ok: false, error: 'image not found' }
      }
      return { ok: true, image: result.image, buffer: result.blob }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })

  ipcMain.handle('image:delete', async (_event, input: { image_id?: string }) => {
    if (!input?.image_id) {
      return { ok: false, error: 'image_id is required' }
    }
    try {
      deleteImage(input.image_id)
      maybeBackup(getCurrentDatabasePath())
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })
}
