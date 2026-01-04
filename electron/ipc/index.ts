import { dialog, ipcMain } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import {
  addImage,
  createDatabase,
  createDocument,
  createStep,
  deleteDocument,
  deleteImage,
  deleteStep,
  getDocument,
  getImage,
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
} from '../db'

type DbResult = { ok: boolean; dbPath?: string; error?: string }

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

    if (fs.existsSync(result.filePath)) {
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
      const { dbPath } = createDatabase(result.filePath)
      const docs = listDocuments()
      if (docs.length === 0) {
        const baseTitle = path.basename(dbPath, path.extname(dbPath)) || '新規手順書'
        createDocument({ title: baseTitle, description: null })
      }
      return { ok: true, dbPath }
    } catch (error) {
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

    try {
      const { dbPath } = openDatabase(result.filePaths[0])
      const docs = listDocuments()
      if (docs.length === 0) {
        const baseTitle = path.basename(dbPath, path.extname(dbPath)) || '新規手順書'
        createDocument({ title: baseTitle, description: null })
      }
      return { ok: true, dbPath }
    } catch (error) {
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

  ipcMain.handle('doc:create', async (_event, input: { title?: string; description?: string | null }) => {
    if (!input?.title?.trim()) {
      return { ok: false, error: 'title is required' }
    }
    try {
      const { doc_id } = createDocument({ title: input.title.trim(), description: input.description })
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
      try {
        updateDocument(input.doc_id, input.patch)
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
      try {
        updateStep(input.step_id, input.patch)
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
      try {
        const data = Buffer.from(new Uint8Array(input.buffer))
        const { image_id, size } = addImage({
          doc_id: input.doc_id,
          filename: input.filename,
          mime: input.mime,
          buffer: data,
        })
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
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'unknown error' }
    }
  })
}
