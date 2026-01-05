/// <reference types="vite/client" />

type ProcedoDbResult = { ok: boolean; dbPath?: string; error?: string }

type ProcedoDoc = {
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

type ProcedoStep = {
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

type ProcedoImage = {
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

type ProcedoStepImage = ProcedoImage & {
  position: number
  caption: string | null
}

type AppSettings = {
  autoSaveEnabled: boolean
  autoSaveDelayMs: number
  confirmBeforeDelete: boolean
}

interface Window {
  procedo: {
    dbCreate: () => Promise<ProcedoDbResult>
    dbOpen: () => Promise<ProcedoDbResult>
    dbOpenPath: (input: { path: string }) => Promise<ProcedoDbResult>
    uiGetMode: () => Promise<{ ok: boolean; mode?: 'editor' | 'viewer'; error?: string }>
    uiSetMode: (input: { mode: 'editor' | 'viewer' }) => Promise<{ ok: boolean; error?: string }>
    settingsGet: () => Promise<{ ok: boolean; settings?: AppSettings; error?: string }>
    settingsUpdate: (input: { patch: Partial<AppSettings> }) => Promise<{
      ok: boolean
      settings?: AppSettings
      error?: string
    }>
    docCreate: (input: { title: string; description?: string | null }) => Promise<{
      ok: boolean
      doc_id?: string
      error?: string
    }>
    docList: () => Promise<{ ok: boolean; docs?: ProcedoDoc[]; error?: string }>
    docGet: (input: { doc_id: string }) => Promise<{ ok: boolean; doc?: ProcedoDoc | null; error?: string }>
    docUpdate: (input: { doc_id: string; patch: { title?: string; description?: string | null } }) => Promise<{
      ok: boolean
      error?: string
    }>
    docDelete: (input: { doc_id: string }) => Promise<{ ok: boolean; error?: string }>
    stepCreate: (input: { doc_id: string; title: string; description?: string | null }) => Promise<{
      ok: boolean
      step_id?: string
      error?: string
    }>
    stepList: (input: { doc_id: string }) => Promise<{ ok: boolean; steps?: ProcedoStep[]; error?: string }>
    stepUpdate: (input: {
      step_id: string
      patch: { title?: string; description?: string | null; ordinal?: number }
    }) => Promise<{ ok: boolean; error?: string }>
    stepDelete: (input: { step_id: string }) => Promise<{ ok: boolean; error?: string }>
    imageAdd: (input: { doc_id: string; filename: string; mime: string; buffer: ArrayBuffer }) => Promise<{
      ok: boolean
      image_id?: string
      size?: number
      error?: string
    }>
    imageList: (input: { doc_id: string }) => Promise<{ ok: boolean; images?: ProcedoImage[]; error?: string }>
    stepImageList: (input: { step_id: string }) => Promise<{
      ok: boolean
      images?: ProcedoStepImage[]
      error?: string
    }>
    stepImageLink: (input: { step_id: string; image_id: string; caption?: string | null }) => Promise<{
      ok: boolean
      error?: string
    }>
    stepImageUnlink: (input: { step_id: string; image_id: string }) => Promise<{
      ok: boolean
      error?: string
    }>
    imageGet: (input: { image_id: string }) => Promise<{
      ok: boolean
      image?: ProcedoImage
      buffer?: ArrayBuffer | Uint8Array
      error?: string
    }>
    imageDelete: (input: { image_id: string }) => Promise<{ ok: boolean; error?: string }>
  }
}
