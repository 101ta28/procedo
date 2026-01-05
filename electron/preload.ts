import { ipcRenderer, contextBridge } from 'electron'

contextBridge.exposeInMainWorld('procedo', {
  dbCreate: () => ipcRenderer.invoke('db:create'),
  dbOpen: () => ipcRenderer.invoke('db:open'),
  dbOpenPath: (input: { path: string }) => ipcRenderer.invoke('db:open_path', input),
  uiGetMode: () => ipcRenderer.invoke('ui:get_mode'),
  uiSetMode: (input: { mode: 'editor' | 'viewer' }) => ipcRenderer.invoke('ui:set_mode', input),
  settingsGet: () => ipcRenderer.invoke('settings:get'),
  settingsUpdate: (input: {
    patch: { autoSaveEnabled?: boolean; autoSaveDelayMs?: number; confirmBeforeDelete?: boolean }
  }) => ipcRenderer.invoke('settings:update', input),
  docCreate: (input: { title: string; description?: string | null }) =>
    ipcRenderer.invoke('doc:create', input),
  docList: () => ipcRenderer.invoke('doc:list'),
  docGet: (input: { doc_id: string }) => ipcRenderer.invoke('doc:get', input),
  docUpdate: (input: { doc_id: string; patch: { title?: string; description?: string | null } }) =>
    ipcRenderer.invoke('doc:update', input),
  docDelete: (input: { doc_id: string }) => ipcRenderer.invoke('doc:delete', input),
  stepCreate: (input: { doc_id: string; title: string; description?: string | null }) =>
    ipcRenderer.invoke('step:create', input),
  stepList: (input: { doc_id: string }) => ipcRenderer.invoke('step:list', input),
  stepUpdate: (input: {
    step_id: string
    patch: { title?: string; description?: string | null; ordinal?: number }
  }) => ipcRenderer.invoke('step:update', input),
  stepDelete: (input: { step_id: string }) => ipcRenderer.invoke('step:delete', input),
  imageAdd: (input: { doc_id: string; filename: string; mime: string; buffer: ArrayBuffer }) =>
    ipcRenderer.invoke('image:add', input),
  imageList: (input: { doc_id: string }) => ipcRenderer.invoke('image:list', input),
  stepImageList: (input: { step_id: string }) => ipcRenderer.invoke('step_image:list', input),
  stepImageLink: (input: { step_id: string; image_id: string; caption?: string | null }) =>
    ipcRenderer.invoke('step_image:link', input),
  stepImageUnlink: (input: { step_id: string; image_id: string }) =>
    ipcRenderer.invoke('step_image:unlink', input),
  imageGet: (input: { image_id: string }) => ipcRenderer.invoke('image:get', input),
  imageDelete: (input: { image_id: string }) => ipcRenderer.invoke('image:delete', input),
})
