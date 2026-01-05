import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

type StatusState = {
  message: string
  tone: 'neutral' | 'success' | 'error'
}

type AppSettings = {
  autoSaveEnabled: boolean
  autoSaveDelayMs: number
  confirmBeforeDelete: boolean
}

const RECENT_FILES_KEY = 'procedo.recentFiles'

const emptyStatus: StatusState = { message: '準備完了', tone: 'neutral' }
const defaultSettings: AppSettings = {
  autoSaveEnabled: true,
  autoSaveDelayMs: 900,
  confirmBeforeDelete: true,
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const sanitizeUrl = (value: string) => {
  const trimmed = value.trim()
  const lower = trimmed.toLowerCase()
  if (lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('mailto:')) {
    return trimmed
  }
  return null
}

const renderInline = (value: string) => {
  const escaped = escapeHtml(value)
  const withLinks = escaped.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, text, url) => {
    const safe = sanitizeUrl(url)
    if (!safe) {
      return text
    }
    return `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${text}</a>`
  })
  return withLinks
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
}

const markdownToHtml = (
  markdown: string,
  options?: { taskStates?: Record<number, boolean>; enableTasks?: boolean }
) => {
  const lines = markdown.split('\n')
  const blocks: string[] = []
  const listStack: Array<{ type: 'ul' | 'ol'; items: string[]; hasTask: boolean }> = []
  let inCodeBlock = false
  let codeFenceLang = ''
  let codeLines: string[] = []
  let quoteLines: string[] = []
  let tableBuffer: string[] = []
  let taskIndex = 0

  const flushList = () => {
    const closeLists = (targetDepth: number) => {
      while (listStack.length > targetDepth) {
        const current = listStack.pop()
        if (!current) {
          continue
        }
        const className = current.hasTask ? ' class="task-list"' : ''
        const html = `<${current.type}${className}>${current.items.join('')}</${current.type}>`
        if (listStack.length > 0) {
          const parent = listStack[listStack.length - 1]
          const lastIndex = parent.items.length - 1
          if (lastIndex >= 0) {
            parent.items[lastIndex] = `${parent.items[lastIndex]}${html}`
          } else {
            parent.items.push(`<li>${html}</li>`)
          }
        } else {
          blocks.push(html)
        }
      }
    }
    closeLists(0)
  }

  const flushCode = () => {
    if (codeLines.length === 0) {
      return
    }
    const langClass = codeFenceLang ? ` class="language-${escapeHtml(codeFenceLang)}"` : ''
    blocks.push(`<pre><code${langClass}>${escapeHtml(codeLines.join('\n'))}</code></pre>`)
    codeLines = []
    codeFenceLang = ''
  }

  const flushQuote = () => {
    if (quoteLines.length === 0) {
      return
    }
    const inner = quoteLines.map((line) => `<p>${renderInline(line)}</p>`).join('')
    blocks.push(`<blockquote>${inner}</blockquote>`)
    quoteLines = []
  }

  const flushTable = () => {
    if (tableBuffer.length < 2) {
      tableBuffer = []
      return
    }
    const headerLine = tableBuffer[0]
    const alignLine = tableBuffer[1]
    const headerCells = headerLine
      .split('|')
      .map((cell) => cell.trim())
      .filter((cell) => cell.length > 0)
    const alignCells = alignLine
      .split('|')
      .map((cell) => cell.trim())
      .filter((cell) => cell.length > 0)
    if (headerCells.length === 0 || alignCells.length === 0) {
      tableBuffer = []
      return
    }
    const alignments = alignCells.map((cell) => {
      const starts = cell.startsWith(':')
      const ends = cell.endsWith(':')
      if (starts && ends) {
        return 'center'
      }
      if (ends) {
        return 'right'
      }
      if (starts) {
        return 'left'
      }
      return 'left'
    })
    const headerHtml = headerCells
      .map((cell, index) => `<th style="text-align:${alignments[index] ?? 'left'}">${renderInline(cell)}</th>`)
      .join('')
    const bodyRows = tableBuffer.slice(2).map((row) => {
      const cells = row
        .split('|')
        .map((cell) => cell.trim())
        .filter((cell) => cell.length > 0)
      const rowHtml = headerCells
        .map((_, index) => {
          const cell = cells[index] ?? ''
          return `<td style="text-align:${alignments[index] ?? 'left'}">${renderInline(cell)}</td>`
        })
        .join('')
      return `<tr>${rowHtml}</tr>`
    })
    blocks.push(
      `<div class="table-wrap"><table><thead><tr>${headerHtml}</tr></thead><tbody>${bodyRows.join(
        ''
      )}</tbody></table></div>`
    )
    tableBuffer = []
  }

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()

    if (trimmed.startsWith('```')) {
      if (!inCodeBlock) {
        flushList()
        flushQuote()
        flushTable()
        inCodeBlock = true
        codeFenceLang = trimmed.slice(3).trim()
        codeLines = []
      } else {
        inCodeBlock = false
        flushCode()
      }
      continue
    }

    if (inCodeBlock) {
      codeLines.push(rawLine)
      continue
    }

    if (trimmed.startsWith('>')) {
      flushList()
      flushTable()
      const quoteText = trimmed.replace(/^>\s?/, '')
      if (quoteText) {
        quoteLines.push(quoteText)
      }
      continue
    }

    if (!trimmed) {
      flushList()
      flushQuote()
      flushTable()
      continue
    }

    if (trimmed.startsWith('|')) {
      flushList()
      flushQuote()
      tableBuffer.push(trimmed)
      continue
    } else if (tableBuffer.length > 0) {
      flushTable()
    }

    if (trimmed.startsWith('# ')) {
      flushList()
      flushQuote()
      flushTable()
      blocks.push(`<h3>${renderInline(trimmed.slice(2))}</h3>`)
      continue
    }
    if (trimmed.startsWith('## ')) {
      flushList()
      flushQuote()
      flushTable()
      blocks.push(`<h4>${renderInline(trimmed.slice(3))}</h4>`)
      continue
    }
    if (trimmed.startsWith('### ')) {
      flushList()
      flushQuote()
      flushTable()
      blocks.push(`<h5>${renderInline(trimmed.slice(4))}</h5>`)
      continue
    }
    const listMatch = rawLine.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/)
    if (listMatch) {
      const indent = listMatch[1].replace(/\t/g, '  ').length
      const level = Math.floor(indent / 2)
      const marker = listMatch[2]
      const content = listMatch[3].trim()
      const type = marker.endsWith('.') ? 'ol' : 'ul'
      const closeLists = (targetDepth: number) => {
        while (listStack.length > targetDepth) {
          const current = listStack.pop()
          if (!current) {
            continue
          }
          const className = current.hasTask ? ' class="task-list"' : ''
          const html = `<${current.type}${className}>${current.items.join('')}</${current.type}>`
          if (listStack.length > 0) {
            const parent = listStack[listStack.length - 1]
            const lastIndex = parent.items.length - 1
            if (lastIndex >= 0) {
              parent.items[lastIndex] = `${parent.items[lastIndex]}${html}`
            } else {
              parent.items.push(`<li>${html}</li>`)
            }
          } else {
            blocks.push(html)
          }
        }
      }
      if (listStack.length > level + 1) {
        closeLists(level + 1)
      }
      if (listStack.length === level + 1 && listStack[listStack.length - 1]?.type !== type) {
        closeLists(level)
      }
      while (listStack.length < level + 1) {
        listStack.push({ type, items: [], hasTask: false })
      }
      if (listStack.length === level + 1 && listStack[listStack.length - 1]?.type !== type) {
        listStack.pop()
        listStack.push({ type, items: [], hasTask: false })
      }
      const currentList = listStack[listStack.length - 1]
      const taskMatch = content.match(/^\[( |x|X)\]\s+(.*)$/)
      if (taskMatch) {
        currentList.hasTask = true
        const checked = taskMatch[1].toLowerCase() === 'x'
        const index = taskIndex
        const checkedOverride = options?.taskStates?.[index]
        taskIndex += 1
        const label = renderInline(taskMatch[2])
        const finalChecked = checkedOverride ?? checked
        const disabledAttr = options?.enableTasks ? '' : 'disabled'
        currentList.items.push(
          `<li><label class="task-item"><input type="checkbox" data-task-index="${index}" ${disabledAttr} ${
            finalChecked ? 'checked' : ''
          } /><span>${label}</span></label></li>`
        )
      } else {
        currentList.items.push(`<li>${renderInline(content)}</li>`)
      }
      continue
    }
    flushList()
    flushQuote()
    flushTable()
    blocks.push(`<p>${renderInline(trimmed)}</p>`)
  }
  flushList()
  flushQuote()
  flushTable()
  if (!inCodeBlock) {
    flushCode()
  }
  return blocks.join('')
}

const getFileName = (filePath: string | null) => {
  if (!filePath) {
    return '未選択'
  }
  const parts = filePath.split(/[/\\]/)
  return parts[parts.length - 1] || filePath
}

const loadRecentFiles = () => {
  try {
    const raw = localStorage.getItem(RECENT_FILES_KEY)
    if (!raw) {
      return []
    }
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed.filter((entry) => typeof entry === 'string')
  } catch (error) {
    return []
  }
}

const translateDbOpenError = (error?: string) => {
  if (error === 'locked') {
    return '他の Procedo がこのファイルを開いています。ロック解除するか、別ファイルを選択してください。'
  }
  if (error === 'invalid file type') {
    return 'このファイル形式は開けません。.prcd を選択してください。'
  }
  if (error === 'file not found') {
    return 'ファイルが見つかりません。'
  }
  if (error?.includes('Schema version mismatch')) {
    return 'この手順書は対応していないバージョンです。'
  }
  return error ?? '不明なエラー'
}

function App() {
  const [status, setStatus] = useState<StatusState>(emptyStatus)
  const [settings, setSettings] = useState<AppSettings>(defaultSettings)
  const [settingsDraft, setSettingsDraft] = useState<AppSettings>(defaultSettings)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [recentFiles, setRecentFiles] = useState<string[]>([])
  const [currentDbPath, setCurrentDbPath] = useState<string | null>(null)
  const [mode, setMode] = useState<'editor' | 'viewer'>('editor')

  const [docs, setDocs] = useState<ProcedoDoc[]>([])
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null)
  const [docTitle, setDocTitle] = useState('')
  const [docDescription, setDocDescription] = useState('')

  const [steps, setSteps] = useState<ProcedoStep[]>([])
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null)
  const [stepTitle, setStepTitle] = useState('')
  const [stepDescription, setStepDescription] = useState('')
  const [stepFilter, setStepFilter] = useState('')
  const [stepListFocusId, setStepListFocusId] = useState<string | null>(null)
  const stepRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [showStepPreview, setShowStepPreview] = useState(false)

  const [stepImages, setStepImages] = useState<ProcedoStepImage[]>([])
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const previewUrlRef = useRef<string | null>(null)
  const imageInputRef = useRef<HTMLInputElement | null>(null)
  const [isDragActive, setIsDragActive] = useState(false)
  const [viewerCheckedSteps, setViewerCheckedSteps] = useState<Set<string>>(new Set())
  const [viewerStepImages, setViewerStepImages] = useState<Record<string, ProcedoStepImage[]>>({})
  const [viewerTaskChecks, setViewerTaskChecks] = useState<Record<string, Record<number, boolean>>>({})
  const viewerImageUrlsRef = useRef<Record<string, string>>({})
  const editorImageUrlsRef = useRef<Record<string, string>>({})
  const lastSavedStepRef = useRef<{ id: string | null; title: string; description: string }>({
    id: null,
    title: '',
    description: '',
  })
  const lastSavedDocRef = useRef<{ id: string | null; title: string; description: string }>({
    id: null,
    title: '',
    description: '',
  })
  const [autoSaveState, setAutoSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const autoSaveTimerRef = useRef<number | null>(null)
  const [toastQueue, setToastQueue] = useState<Array<{ id: string; message: string }>>([])
  const toastTimerRef = useRef<number | null>(null)

  const selectedDoc = useMemo(
    () => docs.find((doc) => doc.doc_id === selectedDocId) ?? null,
    [docs, selectedDocId]
  )
  const selectedStep = useMemo(
    () => steps.find((step) => step.step_id === selectedStepId) ?? null,
    [steps, selectedStepId]
  )
  const selectedImage = useMemo(
    () => stepImages.find((image) => image.image_id === selectedImageId) ?? null,
    [stepImages, selectedImageId]
  )
  const nextStep = useMemo(() => {
    if (!selectedStepId) {
      return null
    }
    const currentIndex = steps.findIndex((step) => step.step_id === selectedStepId)
    return currentIndex >= 0 ? steps[currentIndex + 1] ?? null : null
  }, [steps, selectedStepId])
  const filteredSteps = useMemo(() => {
    if (!stepFilter.trim()) {
      return steps
    }
    const q = stepFilter.trim().toLowerCase()
    return steps.filter(
      (step) =>
        step.title.toLowerCase().includes(q) || (step.description ?? '').toLowerCase().includes(q)
    )
  }, [steps, stepFilter])
  const isEditor = mode === 'editor'
  const canReorder = isEditor && stepFilter.trim() === ''
  const viewerProgress = Math.round((viewerCheckedSteps.size / Math.max(steps.length, 1)) * 100)
  const isStepDirty =
    isEditor &&
    ((selectedStepId === null && (stepTitle.trim() !== '' || stepDescription.trim() !== '')) ||
      (selectedStepId !== null &&
        (stepTitle !== lastSavedStepRef.current.title ||
          stepDescription !== lastSavedStepRef.current.description)))
  const isDocDirty =
    isEditor &&
    (docTitle !== lastSavedDocRef.current.title ||
      docDescription !== lastSavedDocRef.current.description)
  const hasUnsavedChanges = isDocDirty || isStepDirty
  const canEdit = isEditor && !!currentDbPath
  const isDocTitleValid = docTitle.trim() !== ''
  const isStepTitleValid = stepTitle.trim() !== ''
  const canCreateDoc = isEditor && !selectedDocId && isDocTitleValid
  const canEditDoc = isEditor && !!selectedDocId && isDocTitleValid
  const canCreateStep = isEditor && !!selectedDocId && isStepTitleValid
  const canEditStep = isEditor && !!selectedStepId && isStepTitleValid
  const canDeleteStep = isEditor && !!selectedStepId
  const canAddImage = isEditor && !!selectedStepId
  const canEditDocFields = isEditor && !!currentDbPath
  const canEditStepFields = isEditor && !!selectedDocId
  const isAutoSaveEnabled = settings.autoSaveEnabled
  const canAutoSave =
    isAutoSaveEnabled && (!isDocDirty || isDocTitleValid) && (!isStepDirty || isStepTitleValid)
  const canQuickSave =
    canEdit &&
    (!selectedDocId || isDocTitleValid) &&
    (!selectedStepId || isStepTitleValid)
  const canEditSettings = !!currentDbPath
  const hasSettingsChanges = useMemo(
    () => JSON.stringify(settingsDraft) !== JSON.stringify(settings),
    [settingsDraft, settings]
  )
  const autoSaveLabel = useMemo(() => {
    if (!isEditor) {
      return ''
    }
    if (!isAutoSaveEnabled) {
      return '自動保存: オフ'
    }
    if (autoSaveState === 'saving') {
      return '自動保存中...'
    }
    if (autoSaveState === 'saved') {
      return '自動保存済み'
    }
    if (autoSaveState === 'error') {
      return '自動保存に失敗'
    }
    return `自動保存: ${Math.round(settings.autoSaveDelayMs / 100) / 10}s`
  }, [autoSaveState, isAutoSaveEnabled, isEditor, settings.autoSaveDelayMs])
  const fileLabel = useMemo(() => {
    return getFileName(currentDbPath)
  }, [currentDbPath])

  useEffect(() => {
    if (!selectedDoc) {
      setDocTitle('')
      setDocDescription('')
      return
    }
    setDocTitle(selectedDoc.title)
    setDocDescription(selectedDoc.description ?? '')
    lastSavedDocRef.current = {
      id: selectedDoc.doc_id,
      title: selectedDoc.title,
      description: selectedDoc.description ?? '',
    }
  }, [selectedDoc])

  useEffect(() => {
    if (!selectedStep) {
      setStepTitle('')
      setStepDescription('')
      return
    }
    setStepTitle(selectedStep.title)
    setStepDescription(selectedStep.description ?? '')
    lastSavedStepRef.current = {
      id: selectedStep.step_id,
      title: selectedStep.title,
      description: selectedStep.description ?? '',
    }
  }, [selectedStep])

  useEffect(() => {
    if (!selectedImageId) {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current)
        previewUrlRef.current = null
      }
      setPreviewUrl(null)
      return
    }
    void (async () => {
      const result = await window.procedo.imageGet({ image_id: selectedImageId })
      if (!result.ok || !result.buffer || !result.image) {
        setStatus({ message: `画像の読み込みに失敗しました: ${result.error ?? '不明なエラー'}`, tone: 'error' })
        return
      }
      const blob = new Blob([new Uint8Array(result.buffer)], { type: result.image.mime })
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current)
      }
      const nextUrl = URL.createObjectURL(blob)
      previewUrlRef.current = nextUrl
      setPreviewUrl(nextUrl)
    })()
  }, [selectedImageId])

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current)
      }
      Object.values(viewerImageUrlsRef.current).forEach((url) => {
        URL.revokeObjectURL(url)
      })
      Object.values(editorImageUrlsRef.current).forEach((url) => {
        URL.revokeObjectURL(url)
      })
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    setRecentFiles(loadRecentFiles())
  }, [])

  useEffect(() => {
    if (!settings.autoSaveEnabled) {
      setAutoSaveState('idle')
    }
  }, [settings.autoSaveEnabled])

  useEffect(() => {
    if (!isEditor || !currentDbPath) {
      return
    }
    if (!isDocDirty && !isStepDirty) {
      setAutoSaveState('idle')
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current)
        autoSaveTimerRef.current = null
      }
      return
    }
    if (!canAutoSave) {
      setAutoSaveState('idle')
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current)
        autoSaveTimerRef.current = null
      }
      return
    }
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current)
    }
    setAutoSaveState('saving')
    autoSaveTimerRef.current = window.setTimeout(async () => {
      const tasks: Array<Promise<{ ok: boolean; error?: string }>> = []
      if (isDocDirty && selectedDocId) {
        tasks.push(
          window.procedo.docUpdate({
            doc_id: selectedDocId,
            patch: { title: docTitle.trim(), description: docDescription.trim() || null },
          })
        )
      }
      if (isStepDirty && selectedStepId) {
        tasks.push(
          window.procedo.stepUpdate({
            step_id: selectedStepId,
            patch: { title: stepTitle.trim(), description: stepDescription.trim() || null },
          })
        )
      }
      const results = await Promise.all(tasks)
      const failed = results.find((result) => !result.ok)
      if (failed) {
        setAutoSaveState('error')
        setStatusMessage(`自動保存に失敗しました: ${failed.error ?? '不明なエラー'}`, 'error')
        return
      }
      if (selectedDocId) {
        lastSavedDocRef.current = {
          id: selectedDocId,
          title: docTitle.trim(),
          description: docDescription.trim() || '',
        }
      }
      if (selectedStepId) {
        lastSavedStepRef.current = {
          id: selectedStepId,
          title: stepTitle.trim(),
          description: stepDescription.trim() || '',
        }
      }
      setAutoSaveState('saved')
      setStatusMessage('自動保存しました。', 'success')
    }, settings.autoSaveDelayMs)
    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current)
      }
    }
  }, [
    isEditor,
    currentDbPath,
    isDocDirty,
    isStepDirty,
    selectedDocId,
    selectedStepId,
    docTitle,
    docDescription,
    stepTitle,
    stepDescription,
    canAutoSave,
    settings.autoSaveDelayMs,
  ])

  useEffect(() => {
    const preventDefault = (event: DragEvent) => {
      event.preventDefault()
    }
    window.addEventListener('dragover', preventDefault)
    window.addEventListener('drop', preventDefault)
    return () => {
      window.removeEventListener('dragover', preventDefault)
      window.removeEventListener('drop', preventDefault)
    }
  }, [])

  const setStatusMessage = (message: string, tone: StatusState['tone'] = 'neutral') => {
    setStatus({ message, tone })
  }

  const persistRecentFiles = (files: string[]) => {
    try {
      localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(files))
    } catch (error) {
      // Ignore storage errors.
    }
  }

  const addRecentFile = (filePath: string) => {
    const trimmed = filePath.trim()
    if (!trimmed) {
      return
    }
    setRecentFiles((prev) => {
      const next = [trimmed, ...prev.filter((entry) => entry !== trimmed)].slice(0, 5)
      persistRecentFiles(next)
      return next
    })
  }

  const removeRecentFile = (filePath: string) => {
    setRecentFiles((prev) => {
      const next = prev.filter((entry) => entry !== filePath)
      persistRecentFiles(next)
      return next
    })
  }

  const confirmDiscard = (message: string) => {
    if (!hasUnsavedChanges) {
      return true
    }
    return window.confirm(message)
  }

  const confirmDestructive = (message: string) => {
    if (!settings.confirmBeforeDelete) {
      return true
    }
    return window.confirm(message)
  }

  const pushToast = (message: string) => {
    const id = crypto.randomUUID()
    setToastQueue((prev) => [...prev, { id, message }])
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastQueue((prev) => prev.slice(1))
    }, 2600)
  }

  const loadSettings = useCallback(
    async (hasDbOverride?: boolean) => {
      const hasDb = hasDbOverride ?? !!currentDbPath
      if (!hasDb) {
        setSettings(defaultSettings)
        setSettingsDraft(defaultSettings)
        return
      }
      const result = await window.procedo.settingsGet()
      if (!result.ok || !result.settings) {
        setStatusMessage(`設定の読み込みに失敗しました: ${result.error ?? '不明なエラー'}`, 'error')
        setSettings(defaultSettings)
        setSettingsDraft(defaultSettings)
        return
      }
      setSettings(result.settings)
      setSettingsDraft(result.settings)
    },
    [currentDbPath]
  )

  useEffect(() => {
    void loadSettings()
  }, [currentDbPath, loadSettings])

  const loadViewerStepImages = useCallback(
    async (stepId: string) => {
      if (viewerStepImages[stepId]) {
        return
      }
      const result = await window.procedo.stepImageList({ step_id: stepId })
      if (!result.ok || !result.images) {
        setStatusMessage(`画像一覧の取得に失敗しました: ${result.error ?? '不明なエラー'}`, 'error')
        return
      }
      setViewerStepImages((prev) => ({ ...prev, [stepId]: result.images ?? [] }))
    },
    [viewerStepImages]
  )

  const getViewerImageUrl = useCallback(
    async (imageId: string) => {
      if (viewerImageUrlsRef.current[imageId]) {
        return viewerImageUrlsRef.current[imageId]
      }
      const result = await window.procedo.imageGet({ image_id: imageId })
      if (!result.ok || !result.buffer || !result.image) {
        setStatusMessage(`画像の読み込みに失敗しました: ${result.error ?? '不明なエラー'}`, 'error')
        return null
      }
      const blob = new Blob([new Uint8Array(result.buffer)], { type: result.image.mime })
      const url = URL.createObjectURL(blob)
      viewerImageUrlsRef.current[imageId] = url
      return url
    },
    []
  )

  const getEditorImageUrl = useCallback(async (imageId: string) => {
    if (editorImageUrlsRef.current[imageId]) {
      return editorImageUrlsRef.current[imageId]
    }
    const result = await window.procedo.imageGet({ image_id: imageId })
    if (!result.ok || !result.buffer || !result.image) {
      setStatusMessage(`画像の読み込みに失敗しました: ${result.error ?? '不明なエラー'}`, 'error')
      return null
    }
    const blob = new Blob([new Uint8Array(result.buffer)], { type: result.image.mime })
    const url = URL.createObjectURL(blob)
    editorImageUrlsRef.current[imageId] = url
    return url
  }, [])

  useEffect(() => {
    if (!isEditor && selectedStepId) {
      void loadViewerStepImages(selectedStepId)
    }
  }, [isEditor, selectedStepId, loadViewerStepImages])

  useEffect(() => {
    if (!selectedStepId) {
      return
    }
    const ref = stepRefs.current[selectedStepId]
    if (ref) {
      ref.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [selectedStepId])

  const loadDocs = async (nextMode?: 'editor' | 'viewer') => {
    const result = await window.procedo.docList()
    if (!result.ok || !result.docs) {
      setStatusMessage(`手順書の取得に失敗しました: ${result.error ?? '不明なエラー'}`, 'error')
      return
    }
    setDocs(result.docs)
    const nextDoc = result.docs[0] ?? null
    if (nextDoc) {
      setSelectedDocId(nextDoc.doc_id)
      await loadSteps(nextDoc.doc_id, { resetViewer: (nextMode ?? mode) === 'viewer' })
    } else {
      setSelectedDocId(null)
      setSteps([])
      setStepImages([])
    }
  }

  const loadSteps = async (docId: string, options?: { resetViewer?: boolean }) => {
    const result = await window.procedo.stepList({ doc_id: docId })
    if (!result.ok || !result.steps) {
      setStatusMessage(`手順の取得に失敗しました: ${result.error ?? '不明なエラー'}`, 'error')
      return
    }
    setSteps(result.steps)
    const currentSelected =
      selectedStepId && result.steps.some((step) => step.step_id === selectedStepId)
        ? selectedStepId
        : result.steps[0]?.step_id ?? null
    setSelectedStepId(currentSelected)
    if (currentSelected) {
      await loadStepImages(currentSelected)
    } else {
      setStepImages([])
      setSelectedImageId(null)
    }
    if (options?.resetViewer) {
      const firstStepId = result.steps[0]?.step_id ?? null
      setSelectedStepId(firstStepId)
      setViewerCheckedSteps(new Set())
      setViewerStepImages({})
      if (firstStepId) {
        await loadViewerStepImages(firstStepId)
      }
    }
  }

  const loadStepImages = async (stepId: string) => {
    const result = await window.procedo.stepImageList({ step_id: stepId })
    if (!result.ok || !result.images) {
      setStatusMessage(`画像一覧の取得に失敗しました: ${result.error ?? '不明なエラー'}`, 'error')
      return
    }
    setStepImages(result.images)
    setSelectedImageId(null)
  }

  const handleDbCreate = async () => {
    if (!confirmDiscard('未保存の変更があります。新規作成すると破棄されます。続行しますか？')) {
      return
    }
    setStatusMessage('新規ファイルを作成しています...')
    const result = await window.procedo.dbCreate()
    if (result.ok && result.dbPath) {
      setCurrentDbPath(result.dbPath)
      addRecentFile(result.dbPath)
      const modeResult = await window.procedo.uiGetMode()
      const nextMode = modeResult.ok && modeResult.mode ? modeResult.mode : mode
      if (nextMode !== mode) {
        setMode(nextMode)
      }
      setSelectedStepId(null)
      setSelectedImageId(null)
      setSteps([])
      setStepImages([])
      await loadDocs(nextMode)
      await loadSettings(true)
      setStatusMessage(`新規ファイルを作成しました: ${getFileName(result.dbPath)}`, 'success')
      return
    }
    setStatusMessage(`新規作成に失敗しました: ${translateDbOpenError(result.error)}`, 'error')
  }

  const handleDbOpen = async () => {
    if (!confirmDiscard('未保存の変更があります。開くと破棄されます。続行しますか？')) {
      return
    }
    setStatusMessage('ファイルを開いています...')
    const result = await window.procedo.dbOpen()
    if (result.ok && result.dbPath) {
      setCurrentDbPath(result.dbPath)
      addRecentFile(result.dbPath)
      const modeResult = await window.procedo.uiGetMode()
      const nextMode = modeResult.ok && modeResult.mode ? modeResult.mode : mode
      if (nextMode !== mode) {
        setMode(nextMode)
      }
      setSelectedStepId(null)
      setSelectedImageId(null)
      setSteps([])
      setStepImages([])
      await loadDocs(nextMode)
      await loadSettings(true)
      setStatusMessage(`ファイルを開きました: ${getFileName(result.dbPath)}`, 'success')
      return
    }
    setStatusMessage(`ファイルを開けませんでした: ${translateDbOpenError(result.error)}`, 'error')
  }

  const handleOpenRecent = async (dbPath: string) => {
    if (!confirmDiscard('未保存の変更があります。開くと破棄されます。続行しますか？')) {
      return
    }
    setStatusMessage('ファイルを開いています...')
    const result = await window.procedo.dbOpenPath({ path: dbPath })
    if (result.ok && result.dbPath) {
      setCurrentDbPath(result.dbPath)
      addRecentFile(result.dbPath)
      const modeResult = await window.procedo.uiGetMode()
      const nextMode = modeResult.ok && modeResult.mode ? modeResult.mode : mode
      if (nextMode !== mode) {
        setMode(nextMode)
      }
      setSelectedStepId(null)
      setSelectedImageId(null)
      setSteps([])
      setStepImages([])
      await loadDocs(nextMode)
      await loadSettings(true)
      setStatusMessage(`ファイルを開きました: ${getFileName(result.dbPath)}`, 'success')
      return
    }
    if (result.error === 'file not found' || result.error === 'invalid file type') {
      removeRecentFile(dbPath)
    }
    setStatusMessage(`ファイルを開けませんでした: ${translateDbOpenError(result.error)}`, 'error')
  }

  const handleCreateDoc = async () => {
    if (!docTitle.trim()) {
      setStatusMessage('手順書タイトルを入力してください。', 'error')
      return
    }
    const result = await window.procedo.docCreate({
      title: docTitle.trim(),
      description: docDescription.trim() || null,
    })
    if (!result.ok || !result.doc_id) {
      setStatusMessage(`手順書の作成に失敗しました: ${result.error ?? '不明なエラー'}`, 'error')
      return
    }
    await loadDocs()
    lastSavedDocRef.current = {
      id: result.doc_id ?? null,
      title: docTitle.trim(),
      description: docDescription.trim() || '',
    }
    setStatusMessage('手順書を作成しました。', 'success')
  }

  const handleUpdateDoc = async () => {
    if (!selectedDocId) {
      return
    }
    if (!docTitle.trim()) {
      setStatusMessage('手順書タイトルを入力してください。', 'error')
      return
    }
    const result = await window.procedo.docUpdate({
      doc_id: selectedDocId,
      patch: { title: docTitle.trim(), description: docDescription.trim() || null },
    })
    if (!result.ok) {
      const errorDetail =
        result.error === 'title is required'
          ? '手順書タイトルを入力してください。'
          : result.error ?? '不明なエラー'
      setStatusMessage(`手順書の更新に失敗しました: ${errorDetail}`, 'error')
      return
    }
    await loadDocs()
    lastSavedDocRef.current = {
      id: selectedDocId,
      title: docTitle.trim(),
      description: docDescription.trim() || '',
    }
    setStatusMessage('手順書を更新しました。', 'success')
  }

  const handleDiscardDocChanges = () => {
    if (!confirmDestructive('手順書の変更を破棄しますか？')) {
      return
    }
    setDocTitle(lastSavedDocRef.current.title)
    setDocDescription(lastSavedDocRef.current.description)
    setStatusMessage('手順書の変更を破棄しました。', 'success')
  }

  const handleNewStepDraft = () => {
    if (!confirmDiscard('未保存の変更があります。破棄して新規手順を作成しますか？')) {
      return
    }
    setSelectedStepId(null)
    setSelectedImageId(null)
    setStepTitle('')
    setStepDescription('')
    setStepImages([])
    lastSavedStepRef.current = { id: null, title: '', description: '' }
  }

  const handleSelectStep = async (stepId: string) => {
    if (selectedStepId !== stepId) {
      if (!confirmDiscard('未保存の変更があります。破棄して手順を切り替えますか？')) {
        return
      }
    }
    setSelectedStepId(stepId)
    setStepListFocusId(stepId)
    setSelectedImageId(null)
    await loadStepImages(stepId)
  }

  const handleCreateStep = async () => {
    if (!selectedDocId) {
      setStatusMessage('手順書を先に作成してください', 'error')
      return
    }
    if (!stepTitle.trim()) {
      setStatusMessage('手順タイトルを入力してください。', 'error')
      return
    }
    const result = await window.procedo.stepCreate({
      doc_id: selectedDocId,
      title: stepTitle.trim(),
      description: stepDescription.trim() || null,
    })
    if (!result.ok || !result.step_id) {
      setStatusMessage(`手順の追加に失敗しました: ${result.error ?? '不明なエラー'}`, 'error')
      return
    }
    await loadSteps(selectedDocId)
    setSelectedStepId(result.step_id)
    setStatusMessage('手順を追加しました。', 'success')
  }

  const handleUpdateStep = async () => {
    if (!selectedStepId) {
      return
    }
    if (!stepTitle.trim()) {
      setStatusMessage('手順タイトルを入力してください。', 'error')
      return
    }
    const result = await window.procedo.stepUpdate({
      step_id: selectedStepId,
      patch: { title: stepTitle.trim(), description: stepDescription.trim() || null },
    })
    if (!result.ok) {
      const errorDetail =
        result.error === 'title is required'
          ? '手順タイトルを入力してください。'
          : result.error ?? '不明なエラー'
      setStatusMessage(`手順の保存に失敗しました: ${errorDetail}`, 'error')
      return
    }
    if (selectedDocId) {
      await loadSteps(selectedDocId)
    }
    lastSavedStepRef.current = {
      id: selectedStepId,
      title: stepTitle.trim(),
      description: stepDescription.trim() || '',
    }
    setStatusMessage('手順を保存しました。', 'success')
  }

  const handleDiscardStepChanges = () => {
    if (!confirmDestructive('手順の変更を破棄しますか？')) {
      return
    }
    setStepTitle(lastSavedStepRef.current.title)
    setStepDescription(lastSavedStepRef.current.description)
    setStatusMessage('手順の変更を破棄しました。', 'success')
  }

  const handleDeleteStep = async () => {
    if (!selectedStepId) {
      return
    }
    if (!confirmDestructive('この手順を削除しますか？')) {
      return
    }
    const result = await window.procedo.stepDelete({ step_id: selectedStepId })
    if (!result.ok) {
      setStatusMessage(`手順の削除に失敗しました: ${result.error ?? '不明なエラー'}`, 'error')
      return
    }
    if (selectedDocId) {
      await loadSteps(selectedDocId)
    }
    setSelectedStepId(null)
    lastSavedStepRef.current = { id: null, title: '', description: '' }
    setStatusMessage('手順を削除しました。', 'success')
  }

  const handleMoveStepRelative = async (stepId: string, offset: number) => {
    if (!selectedDocId || !canReorder) {
      return
    }
    const index = steps.findIndex((step) => step.step_id === stepId)
    if (index < 0) {
      return
    }
    const targetIndex = index + offset
    const target = steps[targetIndex]
    const current = steps[index]
    if (!target) {
      return
    }
    const updates = [
      window.procedo.stepUpdate({ step_id: current.step_id, patch: { ordinal: target.ordinal } }),
      window.procedo.stepUpdate({ step_id: target.step_id, patch: { ordinal: current.ordinal } }),
    ]
    const results = await Promise.all(updates)
    const failed = results.find((result) => !result.ok)
    if (failed) {
      setStatusMessage(`並び替えに失敗しました: ${failed.error ?? '不明なエラー'}`, 'error')
      return
    }
    await loadSteps(selectedDocId)
    setSelectedStepId(stepId)
    setStatusMessage('手順の並び順を更新しました。', 'success')
  }

  const handleClearStepFilter = () => {
    setStepFilter('')
  }

  const handleImageAdd = async (file: File) => {
    if (!selectedDocId || !selectedStepId) {
      setStatusMessage('先に手順を選択してください。', 'error')
      return
    }
    const buffer = await file.arrayBuffer()
    const result = await window.procedo.imageAdd({
      doc_id: selectedDocId,
      filename: file.name,
      mime: file.type || 'application/octet-stream',
      buffer,
    })
    if (!result.ok || !result.image_id) {
      const errorDetail =
        result.error === 'invalid image type'
          ? '画像ファイルのみ追加できます。'
          : result.error === 'image too large'
            ? '画像サイズが大きすぎます。10MB 以内にしてください。'
            : result.error === 'empty image'
              ? '画像ファイルが空です。'
              : result.error ?? '不明なエラー'
      setStatusMessage(`画像の追加に失敗しました: ${errorDetail}`, 'error')
      return
    }
    const linkResult = await window.procedo.stepImageLink({
      step_id: selectedStepId,
      image_id: result.image_id,
    })
    if (!linkResult.ok) {
      setStatusMessage(`画像の関連付けに失敗しました: ${linkResult.error ?? '不明なエラー'}`, 'error')
      return
    }
    await loadStepImages(selectedStepId)
    setStatusMessage('画像を追加しました。', 'success')
  }

  const handleImagesAdd = async (files: FileList | null) => {
    if (!files || files.length === 0) {
      return
    }
    for (const file of Array.from(files)) {
      await handleImageAdd(file)
    }
  }

  const handleImageUnlinkById = async (imageId: string) => {
    if (!selectedStepId) {
      return
    }
    if (!confirmDestructive('画像の関連付けを解除しますか？')) {
      return
    }
    const result = await window.procedo.stepImageUnlink({
      step_id: selectedStepId,
      image_id: imageId,
    })
    if (!result.ok) {
      setStatusMessage(`画像の解除に失敗しました: ${result.error ?? '不明なエラー'}`, 'error')
      return
    }
    await loadStepImages(selectedStepId)
    if (selectedImageId === imageId) {
      setSelectedImageId(null)
    }
    setStatusMessage('画像の関連付けを解除しました。', 'success')
  }

  const handleImageDrop = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    if (!isEditor || !selectedStepId) {
      return
    }
    await handleImagesAdd(event.dataTransfer.files)
    setIsDragActive(false)
  }

  const handleImageBrowse = () => {
    imageInputRef.current?.click()
  }

  const handleModeChange = async (nextMode: 'editor' | 'viewer') => {
    if (nextMode === 'viewer') {
      if (!confirmDiscard('未保存の変更があります。閲覧モードに切り替えますか？')) {
        return
      }
    }
    setMode(nextMode)
    if (currentDbPath) {
      const result = await window.procedo.uiSetMode({ mode: nextMode })
      if (!result.ok) {
        setStatusMessage(`モード保存に失敗しました: ${result.error ?? '不明なエラー'}`, 'error')
      }
    }
    if (selectedDocId) {
      await loadSteps(selectedDocId, { resetViewer: nextMode === 'viewer' })
    }
  }

  const handleOpenSettings = () => {
    setSettingsDraft(settings)
    setIsSettingsOpen(true)
  }

  const handleCloseSettings = () => {
    setSettingsDraft(settings)
    setIsSettingsOpen(false)
  }

  const handleSaveSettings = async () => {
    if (!currentDbPath) {
      return
    }
    const result = await window.procedo.settingsUpdate({ patch: settingsDraft })
    if (!result.ok || !result.settings) {
      setStatusMessage(`設定の保存に失敗しました: ${result.error ?? '不明なエラー'}`, 'error')
      return
    }
    setSettings(result.settings)
    setSettingsDraft(result.settings)
    setIsSettingsOpen(false)
    setStatusMessage('設定を保存しました。', 'success')
  }

  const handleResetSettings = () => {
    setSettingsDraft(defaultSettings)
  }

  const handleViewerSelect = async (stepId: string) => {
    setSelectedStepId(stepId)
    setStepListFocusId(stepId)
    await loadViewerStepImages(stepId)
  }

  const handleViewerTaskToggle = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target
    if (!(target instanceof HTMLInputElement)) {
      return
    }
    if (target.type !== 'checkbox') {
      return
    }
    const indexValue = target.dataset.taskIndex
    if (!indexValue || !selectedStepId) {
      return
    }
    const index = Number(indexValue)
    if (!Number.isFinite(index)) {
      return
    }
    setViewerTaskChecks((prev) => {
      const stepChecks = prev[selectedStepId] ?? {}
      const nextChecked = !(stepChecks[index] ?? false)
      return {
        ...prev,
        [selectedStepId]: {
          ...stepChecks,
          [index]: nextChecked,
        },
      }
    })
  }

  const handleViewerCheck = (stepId: string) => {
    const wasChecked = viewerCheckedSteps.has(stepId)
    setViewerCheckedSteps((prev) => {
      const next = new Set(prev)
      if (next.has(stepId)) {
        next.delete(stepId)
      } else {
        next.add(stepId)
      }
      return next
    })
    if (!wasChecked) {
      const currentIndex = steps.findIndex((step) => step.step_id === stepId)
      const nextStep = steps[currentIndex + 1]
      if (nextStep) {
        void handleViewerSelect(nextStep.step_id)
      }
    }
  }

  const handleViewerNext = async () => {
    if (!selectedStepId) {
      return
    }
    if (nextStep) {
      setViewerCheckedSteps((prev) => {
        const next = new Set(prev)
        next.add(selectedStepId)
        return next
      })
      await handleViewerSelect(nextStep.step_id)
    } else {
      pushToast('最後の手順です')
    }
  }

  const handleViewerJumpIncomplete = async () => {
    const target = steps.find((step) => !viewerCheckedSteps.has(step.step_id))
    if (target) {
      await handleViewerSelect(target.step_id)
    }
  }

  const [viewerLightbox, setViewerLightbox] = useState<{
    url: string
    name: string
  } | null>(null)
  const [lightboxZoom, setLightboxZoom] = useState(1)
  const [lightboxImageSize, setLightboxImageSize] = useState<{ width: number; height: number } | null>(null)
  const [lightboxBaseScale, setLightboxBaseScale] = useState(1)
  const lightboxBodyRef = useRef<HTMLDivElement | null>(null)
  const [isLightboxDragging, setIsLightboxDragging] = useState(false)
  const lightboxDragRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null)

  const applyLightboxZoom = (nextZoom: number, anchor?: { x: number; y: number }) => {
    setLightboxZoom(nextZoom)
    const container = lightboxBodyRef.current
    if (!container) {
      return
    }
    const rect = container.getBoundingClientRect()
    const anchorX = anchor ? anchor.x - rect.left : rect.width / 2
    const anchorY = anchor ? anchor.y - rect.top : rect.height / 2
    const offsetX = container.scrollLeft + anchorX
    const offsetY = container.scrollTop + anchorY
    const scale = nextZoom / Math.max(lightboxZoom, 0.01)
    window.requestAnimationFrame(() => {
      const nextContainer = lightboxBodyRef.current
      if (!nextContainer) {
        return
      }
      nextContainer.scrollLeft = offsetX * scale - anchorX
      nextContainer.scrollTop = offsetY * scale - anchorY
    })
  }

  const updateLightboxBaseScale = useCallback(() => {
    const container = lightboxBodyRef.current
    if (!container || !lightboxImageSize) {
      return
    }
    const widthScale = container.clientWidth / lightboxImageSize.width
    const heightScale = container.clientHeight / lightboxImageSize.height
    const nextScale = Math.min(1, widthScale, heightScale)
    if (!Number.isFinite(nextScale) || nextScale <= 0) {
      return
    }
    setLightboxBaseScale(nextScale)
  }, [lightboxImageSize])

  useEffect(() => {
    updateLightboxBaseScale()
  }, [updateLightboxBaseScale, viewerLightbox])

  useEffect(() => {
    if (!viewerLightbox) {
      return
    }
    const handler = () => {
      updateLightboxBaseScale()
    }
    window.addEventListener('resize', handler)
    return () => {
      window.removeEventListener('resize', handler)
    }
  }, [viewerLightbox, updateLightboxBaseScale])

  useEffect(() => {
    if (!viewerLightbox) {
      return
    }
    const { style } = document.body
    const previousOverflow = style.overflow
    style.overflow = 'hidden'
    return () => {
      style.overflow = previousOverflow
    }
  }, [viewerLightbox])

  useEffect(() => {
    if (!viewerLightbox) {
      return
    }
    const handler = (event: KeyboardEvent) => {
      if (!viewerLightbox) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === 'escape') {
        event.preventDefault()
        setViewerLightbox(null)
        return
      }
      if (key === '0') {
        event.preventDefault()
        applyLightboxZoom(1)
        return
      }
      if (key === '1') {
        event.preventDefault()
        if (lightboxBaseScale > 0) {
          applyLightboxZoom(Math.max(0.5, Math.min(3, 1 / lightboxBaseScale)))
        }
        return
      }
      if (key === '+' || key === '=') {
        event.preventDefault()
        applyLightboxZoom(Math.min(3, lightboxZoom + 0.25))
        return
      }
      if (key === '-' || key === '_') {
        event.preventDefault()
        applyLightboxZoom(Math.max(0.5, lightboxZoom - 0.25))
      }
    }
    window.addEventListener('keydown', handler)
    return () => {
      window.removeEventListener('keydown', handler)
    }
  }, [viewerLightbox, lightboxZoom, lightboxBaseScale, applyLightboxZoom])

  const handleQuickSave = async () => {
    if (!isEditor || !currentDbPath) {
      return
    }
    if (selectedDocId && !docTitle.trim()) {
      setStatusMessage('手順書タイトルを入力してください。', 'error')
      return
    }
    if (selectedStepId && !stepTitle.trim()) {
      setStatusMessage('手順タイトルを入力してください。', 'error')
      return
    }
    const tasks: Array<Promise<{ ok: boolean; error?: string }>> = []
    if (selectedDocId) {
      tasks.push(
        window.procedo.docUpdate({
          doc_id: selectedDocId,
          patch: { title: docTitle.trim(), description: docDescription.trim() || null },
        })
      )
    }
    if (selectedStepId) {
      tasks.push(
        window.procedo.stepUpdate({
          step_id: selectedStepId,
          patch: { title: stepTitle.trim(), description: stepDescription.trim() || null },
        })
      )
    }
    if (tasks.length === 0) {
      return
    }
    const results = await Promise.all(tasks)
    const failed = results.find((result) => !result.ok)
    if (failed) {
      setStatusMessage(`保存に失敗しました: ${failed.error ?? '不明なエラー'}`, 'error')
      return
    }
    await loadDocs()
    if (selectedStepId) {
      lastSavedStepRef.current = {
        id: selectedStepId,
        title: stepTitle.trim(),
        description: stepDescription.trim() || '',
      }
    }
    setStatusMessage('保存しました。', 'success')
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === 's') {
        event.preventDefault()
        void handleQuickSave()
        return
      }
      if (key === 'o') {
        event.preventDefault()
        void handleDbOpen()
        return
      }
      if (key === 'n' && event.shiftKey) {
        event.preventDefault()
        void handleDbCreate()
        return
      }
      if (key === 'n') {
        if (isEditor && selectedDocId) {
          event.preventDefault()
          handleNewStepDraft()
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [
    isEditor,
    currentDbPath,
    selectedDocId,
    selectedStepId,
    docTitle,
    docDescription,
    stepTitle,
    stepDescription,
    isEditor,
  ])

  return (
    <div className={`app-shell ${isEditor ? 'mode-editor' : 'mode-viewer'}`}>
      <header className="top-bar">
        <div>
          <p className="eyebrow">Procedure Workspace</p>
          <h1>Procedo</h1>
          <p className="subtitle">現場の手順を、迷わず伝わる形でまとめる。</p>
        </div>
        <div className="top-actions">
          <div className="mode-toggle" role="group" aria-label="Mode toggle">
            <button
              type="button"
              className={isEditor ? 'active' : undefined}
              onClick={() => handleModeChange('editor')}
            >
              編集
            </button>
            <button
              type="button"
              className={!isEditor ? 'active' : undefined}
              onClick={() => handleModeChange('viewer')}
            >
              閲覧
            </button>
          </div>
          <button
            type="button"
            className={hasUnsavedChanges ? 'save-attention' : undefined}
            onClick={handleQuickSave}
            disabled={!canQuickSave}
            aria-disabled={!canQuickSave}
            title="手順書と選択中の手順をまとめて保存します"
          >
            全体を保存
          </button>
          <button type="button" onClick={handleDbCreate}>
            新規作成
          </button>
          <button type="button" onClick={handleDbOpen}>
            開く
          </button>
          <button type="button" onClick={handleOpenSettings}>
            設定
          </button>
        </div>
      </header>

      <section className="status-bar" data-tone={status.tone}>
        <div className="status-main">
          <span className="status-label">{status.message}</span>
          <div className="status-meta">
            <span className="status-chip" title={currentDbPath ?? undefined}>
              ファイル: {fileLabel}
            </span>
            <span className="status-chip">モード: {isEditor ? '編集' : '閲覧'}</span>
            {isEditor ? <span className="status-chip">{autoSaveLabel}</span> : null}
            {isEditor ? (
              <span className="status-chip">
                確認: {settings.confirmBeforeDelete ? 'オン' : 'オフ'}
              </span>
            ) : null}
          </div>
        </div>
        {isEditor ? (
          <div className={`status-hint ${hasUnsavedChanges ? 'dirty' : ''}`}>
            {hasUnsavedChanges
              ? '未保存の変更があります'
              : '保存: Ctrl/Cmd+S  手順追加: Ctrl/Cmd+N  開く: Ctrl/Cmd+O'}
          </div>
        ) : null}
      </section>

      {!currentDbPath ? (
        <section className="empty-state">
          <div className="empty-card">
            <p className="eyebrow">Welcome</p>
            <h2>手順書を始めましょう</h2>
            <p>
              Procedo は現場の手順を迷わず共有するためのワークスペースです。
              まずは `.prcd` ファイルを作成して、手順と画像を追加してください。
            </p>
            <div className="empty-actions">
              <button type="button" onClick={handleDbCreate}>
                新規作成
              </button>
              <button type="button" onClick={handleDbOpen}>
                開く
              </button>
            </div>
            {recentFiles.length > 0 ? (
              <div className="recent-files">
                <strong>最近開いたファイル</strong>
                <div className="recent-list">
                  {recentFiles.map((filePath) => (
                    <button
                      key={filePath}
                      type="button"
                      className="recent-item"
                      onClick={() => handleOpenRecent(filePath)}
                    >
                      <span className="recent-name">{getFileName(filePath)}</span>
                      <span className="recent-path">{filePath}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="empty-guide">
              <div>
                <strong>クイックガイド</strong>
                <ol>
                  <li>手順書のタイトルと概要を入力</li>
                  <li>左の「手順を追加」から手順を追加</li>
                  <li>画像をドラッグ＆ドロップで添付</li>
                </ol>
              </div>
              <div>
                <strong>ショートカット</strong>
                <ul>
                  <li>保存: Ctrl/Cmd + S</li>
                  <li>新規手順: Ctrl/Cmd + N</li>
                  <li>開く: Ctrl/Cmd + O</li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      ) : !isEditor ? (
        <section className="viewer-shell">
          <div className="viewer-header">
            <div className="viewer-title">
              <h2>{selectedDoc?.title ?? '手順書'}</h2>
              <p>{selectedDoc?.description ?? '概要がまだ入力されていません。'}</p>
            </div>
            <div className="viewer-actions">
              <div className="viewer-meta">
                <span>{steps.length} 手順</span>
                <span>{viewerProgress}% 完了</span>
              </div>
              <div className="viewer-cta">
                <button type="button" className="ghost-button" onClick={handleViewerJumpIncomplete}>
                  未完了の手順へ
                </button>
              </div>
            </div>
          </div>
          <div className="viewer-body">
            <aside className="viewer-sidebar">
              <div className="viewer-progress">
                <div className="viewer-progress-bar">
                  <span style={{ width: `${viewerProgress}%` }} />
                </div>
                <p>完了率 {viewerProgress}%</p>
              </div>
              <ul className="viewer-step-list">
                {steps.map((step) => (
                  <li key={step.step_id}>
                    <button
                      type="button"
                      className={step.step_id === selectedStepId ? 'active' : undefined}
                      onClick={() => handleViewerSelect(step.step_id)}
                    >
                      <span className="viewer-step-index">{step.ordinal + 1}</span>
                      <span className="viewer-step-title">
                        {step.title}
                        <span className="viewer-step-status">
                          {viewerCheckedSteps.has(step.step_id) ? '完了' : '未完了'}
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={viewerCheckedSteps.has(step.step_id)}
                        onChange={() => handleViewerCheck(step.step_id)}
                        onClick={(event) => event.stopPropagation()}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </aside>
            <div className="viewer-detail">
              {selectedStep ? (
                <>
                  <div className="viewer-detail-header">
                    <div>
                      <h3>
                        {selectedStep.ordinal + 1}. {selectedStep.title}
                      </h3>
                      <p>この手順の詳細と画像を確認してください。</p>
                      <div className="viewer-detail-meta">
                        <span className="viewer-chip">
                          {selectedStep.ordinal + 1} / {steps.length}
                        </span>
                        <span className="viewer-chip">{viewerProgress}% 完了</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="ghost-button"
                      onClick={handleViewerNext}
                      disabled={!nextStep}
                    >
                      {nextStep ? '次へ' : '最後の手順'}
                    </button>
                  </div>
                  {selectedStep.description ? (
                    <div
                      className="viewer-markdown"
                      onClick={handleViewerTaskToggle}
                      dangerouslySetInnerHTML={{
                        __html: markdownToHtml(selectedStep.description, {
                          taskStates: viewerTaskChecks[selectedStep.step_id],
                          enableTasks: true,
                        }),
                      }}
                    />
                  ) : (
                    <p>詳細がまだ入力されていません。</p>
                  )}
                  <div className="viewer-images-grid">
                    {(viewerStepImages[selectedStep.step_id] ?? []).length === 0 ? (
                      <p className="empty-note">画像は登録されていません。</p>
                    ) : (
                      (viewerStepImages[selectedStep.step_id] ?? []).map((image) => (
                        <ViewerImageCard
                          key={image.image_id}
                          image={image}
                          loadUrl={getViewerImageUrl}
                          onOpen={(url) => {
                            setLightboxZoom(1)
                            setLightboxImageSize(null)
                            setLightboxBaseScale(1)
                            setViewerLightbox({ url, name: image.filename })
                          }}
                        />
                      ))
                    )}
                  </div>
                </>
              ) : (
                <p className="empty-note">手順を選択してください。</p>
              )}
            </div>
          </div>
        </section>
      ) : (
        <>
          <section className="doc-card">
            <div className="doc-header">
              <h2>手順書</h2>
              <span>このファイルに1冊だけ保存されます</span>
            </div>
            <div className="doc-body">
              <label className="field">
                <span>タイトル</span>
                <input
                  value={docTitle}
                  onChange={(event) => setDocTitle(event.target.value)}
                  placeholder="例: 装置 保守手順"
                  disabled={!canEditDocFields}
                />
              </label>
              {isEditor && !isDocTitleValid ? (
                <p className="field-error">タイトルは必須です。</p>
              ) : null}
              <label className="field">
                <span>概要</span>
                <textarea
                  rows={3}
                  value={docDescription}
                  onChange={(event) => setDocDescription(event.target.value)}
                  placeholder="概要や注意点を簡潔に記載"
                  disabled={!canEditDocFields}
                />
              </label>
              <div className="button-row">
                <button type="button" onClick={handleCreateDoc} disabled={!canCreateDoc}>
                  新規作成
                </button>
                <button type="button" onClick={handleUpdateDoc} disabled={!canEditDoc}>
                  更新
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={handleDiscardDocChanges}
                  disabled={!isDocDirty}
                >
                  変更を破棄
                </button>
              </div>
              {!isEditor ? (
                <p className="mode-note">Viewer モードでは内容の閲覧のみ可能です。</p>
              ) : null}
              {selectedDoc ? (
                <div className="doc-meta">
                  <div>
                    <strong>更新日</strong>
                    <span>{selectedDoc.updated_at.slice(0, 10)}</span>
                  </div>
                </div>
              ) : (
                <p className="empty-note">このファイルに手順書がありません。新規作成してください。</p>
              )}
            </div>
          </section>

          <main className="workspace">
            <section className="panel">
              <div className="panel-header">
                <h2>手順リスト</h2>
                <span>{steps.length} 件</span>
              </div>
              <div className="panel-body">
                <div className="list-toolbar">
                  {isEditor ? (
                    <button type="button" className="primary-add compact" onClick={handleNewStepDraft}>
                      手順を追加
                    </button>
                  ) : null}
                  <div className="filter-row">
                    <label className="field">
                      <span>検索</span>
                      <input
                        value={stepFilter}
                        onChange={(event) => setStepFilter(event.target.value)}
                        placeholder="手順タイトル/内容で検索"
                      />
                    </label>
                    {stepFilter ? (
                      <button type="button" className="ghost-button" onClick={handleClearStepFilter}>
                        クリア
                      </button>
                    ) : null}
                    <span className="filter-count">{filteredSteps.length} 件</span>
                  </div>
                </div>
                <ul className="list">
                  {filteredSteps.map((step) => (
                    <li key={step.step_id}>
                      <div className="step-row">
                        <button
                          type="button"
                          className={`step-select ${step.step_id === selectedStepId ? 'active' : ''} ${
                            step.step_id === stepListFocusId ? 'focus' : ''
                          }`}
                          onClick={() => handleSelectStep(step.step_id)}
                          ref={(node) => {
                            stepRefs.current[step.step_id] = node
                          }}
                        >
                          <strong>
                            {step.ordinal + 1}. {step.title}
                            {isStepDirty && selectedStepId === step.step_id ? (
                              <span className="dirty-pill">未保存</span>
                            ) : null}
                          </strong>
                          <span>{step.updated_at.slice(0, 10)}</span>
                        </button>
                        {isEditor ? (
                          <div className="step-controls">
                            <button
                              type="button"
                              onClick={() => handleMoveStepRelative(step.step_id, -1)}
                              disabled={!canReorder || steps[0]?.step_id === step.step_id}
                              title={canReorder ? '上へ移動' : '検索中は並び替えできません'}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveStepRelative(step.step_id, 1)}
                              disabled={
                                !canReorder || steps[steps.length - 1]?.step_id === step.step_id
                              }
                              title={canReorder ? '下へ移動' : '検索中は並び替えできません'}
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveStepRelative(step.step_id, -3)}
                              disabled={!canReorder || steps[0]?.step_id === step.step_id}
                              title={canReorder ? '3つ上へ' : '検索中は並び替えできません'}
                            >
                              ⇡
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveStepRelative(step.step_id, 3)}
                              disabled={
                                !canReorder || steps[steps.length - 1]?.step_id === step.step_id
                              }
                              title={canReorder ? '3つ下へ' : '検索中は並び替えできません'}
                            >
                              ⇣
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
                {selectedDocId && filteredSteps.length === 0 ? (
                  <p className="empty-note">検索に一致する手順がありません。</p>
                ) : null}
                {!selectedDocId ? (
                  <p className="empty-note">手順書を作成すると手順を追加できます。</p>
                ) : steps.length === 0 ? (
                  <p className="empty-note">「新しい手順を追加」から始めましょう。</p>
                ) : null}
              </div>
            </section>

            <div className="panel-stack">
              <section className="panel">
                <div className="panel-header">
                  <h2>手順エディタ</h2>
                  <span>
                    {selectedStep ? `選択中: ${selectedStep.ordinal + 1}` : '新規手順'}
                    {isStepDirty ? ' • 未保存' : ''}
                  </span>
                </div>
                <div className="panel-body">
                  {selectedStep ? (
                    <div className="editor-meta">
                      <strong>編集中</strong>
                      <span>{selectedStep.title}</span>
                    </div>
                  ) : (
                    <p className="mode-note">新規手順を入力して「新規を追加」で保存します。</p>
                  )}
                  <label className="field">
                    <span>手順タイトル</span>
                    <input
                      value={stepTitle}
                      onChange={(event) => setStepTitle(event.target.value)}
                      placeholder="例: 電源を切る"
                      disabled={!canEditStepFields}
                    />
                  </label>
                  {isEditor && !!selectedDocId && !isStepTitleValid ? (
                    <p className="field-error">手順タイトルは必須です。</p>
                  ) : null}
                  <label className="field">
                    <span>説明</span>
                    <div className="preview-toggle">
                      <button
                        type="button"
                        className={!showStepPreview ? 'active' : undefined}
                        onClick={() => setShowStepPreview(false)}
                        disabled={!selectedDocId || !isEditor}
                      >
                        編集
                      </button>
                      <button
                        type="button"
                        className={showStepPreview ? 'active' : undefined}
                        onClick={() => setShowStepPreview(true)}
                        disabled={!selectedDocId || !isEditor}
                      >
                        プレビュー
                      </button>
                    </div>
                  {showStepPreview ? (
                    <div
                      className="editor-preview"
                      dangerouslySetInnerHTML={{
                        __html: markdownToHtml(stepDescription || 'プレビューは空です。', {
                          enableTasks: false,
                        }),
                      }}
                    />
                  ) : (
                    <textarea
                      rows={6}
                      value={stepDescription}
                      onChange={(event) => setStepDescription(event.target.value)}
                      placeholder="Markdown で記述可能"
                      disabled={!canEditStepFields}
                    />
                  )}
                  </label>
                  {isStepDirty ? <p className="dirty-note">未保存の変更があります</p> : null}
                  <div className="action-row split">
                    <div className="action-group">
                      <button
                        type="button"
                        className="action-secondary"
                        onClick={handleUpdateStep}
                        disabled={!canEditStep}
                        title="この手順だけを保存します"
                      >
                        この手順を保存
                      </button>
                      <button
                        type="button"
                        className="action-ghost"
                        onClick={handleDiscardStepChanges}
                        disabled={!isStepDirty}
                      >
                        変更を破棄
                      </button>
                      <button
                        type="button"
                        className="action-primary"
                        onClick={handleCreateStep}
                        disabled={!canCreateStep}
                      >
                        新規を追加
                      </button>
                    </div>
                    <div className="action-group">
                      <button
                        type="button"
                        className="action-danger"
                        onClick={handleDeleteStep}
                        disabled={!canDeleteStep}
                      >
                        この手順を削除
                      </button>
                    </div>
                  </div>
                  {!settings.autoSaveEnabled ? (
                    <p className="mode-note warn">自動保存がオフです。保存ボタンで確定してください。</p>
                  ) : null}
                  {!selectedStepId ? (
                    <p className="mode-note">左の手順リストから選択するか、そのまま入力して追加します。</p>
                  ) : null}
                </div>
              </section>

              <section className="panel">
                <div className="panel-header">
                  <h2>この手順の画像</h2>
                  <span>{stepImages.length} 枚</span>
                </div>
                <div className="panel-body">
                  <div
                    className={`dropzone ${isDragActive ? 'active' : ''} ${
                      !canAddImage ? 'disabled' : ''
                    }`}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={handleImageDrop}
                    onDragEnter={() => setIsDragActive(true)}
                    onDragLeave={() => setIsDragActive(false)}
                  >
                    <div>
                      <strong>画像をドラッグ＆ドロップ</strong>
                      <p>またはファイルを選択して添付</p>
                    </div>
                    <button
                      type="button"
                      className="ghost-button"
                      onClick={handleImageBrowse}
                      disabled={!canAddImage}
                    >
                      画像を選択
                    </button>
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={!canAddImage}
                      onChange={(event) => {
                        void handleImagesAdd(event.target.files)
                        event.currentTarget.value = ''
                      }}
                    />
                  </div>
                  <div className="thumb-grid">
                    {stepImages.map((image) => (
                      <div key={image.image_id} className="thumb-tile">
                        <EditorThumb
                          image={image}
                          active={image.image_id === selectedImageId}
                          onSelect={() => setSelectedImageId(image.image_id)}
                          loadUrl={getEditorImageUrl}
                        />
                        {isEditor ? (
                          <button
                            type="button"
                            className="link-remove"
                            onClick={() => handleImageUnlinkById(image.image_id)}
                          >
                            解除
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                  {!selectedStepId ? (
                    <p className="empty-note">手順を選択すると画像を追加できます。</p>
                  ) : stepImages.length === 0 ? (
                    <p className="empty-note">この手順に画像を追加してください。</p>
                  ) : null}
                  <div className="preview">
                    {selectedImage && previewUrl ? (
                      <div className="preview-content">
                        <img
                          src={previewUrl}
                          alt={selectedImage.filename}
                          onClick={() => {
                            setLightboxZoom(1)
                            setLightboxImageSize(null)
                            setLightboxBaseScale(1)
                            setViewerLightbox({ url: previewUrl, name: selectedImage.filename })
                          }}
                        />
                        <button
                          type="button"
                          className="ghost-button"
                        onClick={() => {
                          setLightboxZoom(1)
                          setLightboxImageSize(null)
                          setLightboxBaseScale(1)
                          setViewerLightbox({ url: previewUrl, name: selectedImage.filename })
                        }}
                      >
                        拡大表示
                        </button>
                      </div>
                    ) : (
                      <p>画像を選択するとプレビューが表示されます。</p>
                    )}
                  </div>
                </div>
              </section>
            </div>
          </main>
        </>
      )}
      {isSettingsOpen ? (
        <div className="settings-overlay" role="dialog" aria-modal="true">
          <button type="button" className="settings-backdrop" onClick={handleCloseSettings} />
          <div className="settings-modal">
            <div className="settings-header">
              <div>
                <p className="eyebrow">Settings</p>
                <h2>環境設定</h2>
                <p className="settings-subtitle">保存や確認の挙動を調整します。</p>
              </div>
              <button type="button" className="ghost-button" onClick={handleCloseSettings}>
                閉じる
              </button>
            </div>
            <div className="settings-body">
              {!canEditSettings ? (
                <p className="settings-note">設定を変更するにはファイルを開いてください。</p>
              ) : null}
              <div className="settings-group">
                <h3>保存</h3>
                <label className="toggle-field">
                  <span>自動保存を有効にする</span>
                  <input
                    type="checkbox"
                    checked={settingsDraft.autoSaveEnabled}
                    onChange={(event) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        autoSaveEnabled: event.target.checked,
                      }))
                    }
                    disabled={!canEditSettings}
                  />
                </label>
                <label className="field">
                  <span>自動保存の遅延 (ms)</span>
                  <input
                    type="number"
                    min={400}
                    max={5000}
                    step={100}
                    value={settingsDraft.autoSaveDelayMs}
                    onChange={(event) =>
                      setSettingsDraft((prev) => {
                        const nextValue = Number(event.target.value)
                        return {
                          ...prev,
                          autoSaveDelayMs: Number.isFinite(nextValue)
                            ? nextValue
                            : prev.autoSaveDelayMs,
                        }
                      })
                    }
                    disabled={!canEditSettings || !settingsDraft.autoSaveEnabled}
                  />
                </label>
                <p className="settings-note">自動保存を無効にした場合は手動保存のみになります。</p>
              </div>
              <div className="settings-group">
                <h3>安全確認</h3>
                <label className="toggle-field">
                  <span>削除・解除・破棄の確認を表示する</span>
                  <input
                    type="checkbox"
                    checked={settingsDraft.confirmBeforeDelete}
                    onChange={(event) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        confirmBeforeDelete: event.target.checked,
                      }))
                    }
                    disabled={!canEditSettings}
                  />
                </label>
              </div>
            </div>
            <div className="settings-footer">
              <button
                type="button"
                className="ghost-button"
                onClick={handleResetSettings}
                disabled={!canEditSettings}
              >
                初期値に戻す
              </button>
              <div className="action-group">
                <button
                  type="button"
                  className="action-secondary"
                  onClick={handleCloseSettings}
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  className="action-primary"
                  onClick={handleSaveSettings}
                  disabled={!canEditSettings || !hasSettingsChanges}
                >
                  保存
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
      <div className="toast-stack">
        {toastQueue.map((toast) => (
          <div key={toast.id} className="toast">
            {toast.message}
          </div>
        ))}
      </div>
      {viewerLightbox ? (
        <div className="lightbox" role="dialog" aria-modal="true">
          <button
            type="button"
            className="lightbox-backdrop"
            onClick={() => setViewerLightbox(null)}
          />
          <div className="lightbox-content">
            <div className="lightbox-header">
              <div className="lightbox-title">
                <strong>{viewerLightbox.name}</strong>
                {lightboxImageSize ? (
                  <span>
                    {lightboxImageSize.width} × {lightboxImageSize.height}px
                  </span>
                ) : null}
              </div>
              <div className="lightbox-actions">
                <button
                  type="button"
                  onClick={() => applyLightboxZoom(Math.max(0.5, lightboxZoom - 0.25))}
                >
                  −
                </button>
                <span>{Math.round(lightboxZoom * 100)}%</span>
                <button type="button" onClick={() => applyLightboxZoom(Math.min(3, lightboxZoom + 0.25))}>
                  ＋
                </button>
                <button type="button" onClick={() => applyLightboxZoom(1)}>
                  フィット
                </button>
                <button
                  type="button"
                  onClick={() =>
                    lightboxBaseScale > 0
                      ? applyLightboxZoom(Math.max(0.5, Math.min(3, 1 / lightboxBaseScale)))
                      : applyLightboxZoom(1)
                  }
                >
                  実寸
                </button>
                <button type="button" onClick={() => setViewerLightbox(null)}>
                  閉じる
                </button>
              </div>
            </div>
            <div
              className="lightbox-body"
              ref={lightboxBodyRef}
              onMouseDown={(event) => {
                if (event.button !== 0) {
                  return
                }
                const container = lightboxBodyRef.current
                if (!container) {
                  return
                }
                setIsLightboxDragging(true)
                lightboxDragRef.current = {
                  x: event.clientX,
                  y: event.clientY,
                  left: container.scrollLeft,
                  top: container.scrollTop,
                }
              }}
              onMouseMove={(event) => {
                if (!isLightboxDragging || !lightboxDragRef.current) {
                  return
                }
                const container = lightboxBodyRef.current
                if (!container) {
                  return
                }
                const deltaX = event.clientX - lightboxDragRef.current.x
                const deltaY = event.clientY - lightboxDragRef.current.y
                container.scrollLeft = lightboxDragRef.current.left - deltaX
                container.scrollTop = lightboxDragRef.current.top - deltaY
              }}
              onMouseUp={() => {
                setIsLightboxDragging(false)
                lightboxDragRef.current = null
              }}
              onMouseLeave={() => {
                setIsLightboxDragging(false)
                lightboxDragRef.current = null
              }}
              onWheel={(event) => {
                if (!event.ctrlKey) {
                  return
                }
                event.preventDefault()
                const delta = event.deltaY > 0 ? -0.1 : 0.1
                const nextZoom = Math.min(3, Math.max(0.5, lightboxZoom + delta))
                applyLightboxZoom(nextZoom, { x: event.clientX, y: event.clientY })
              }}
            >
              <img
                src={viewerLightbox.url}
                alt={viewerLightbox.name}
                style={{
                  width: lightboxImageSize
                    ? `${lightboxImageSize.width * lightboxBaseScale * lightboxZoom}px`
                    : undefined,
                  height: lightboxImageSize
                    ? `${lightboxImageSize.height * lightboxBaseScale * lightboxZoom}px`
                    : undefined,
                  maxWidth: lightboxImageSize ? 'none' : '100%',
                  maxHeight: lightboxImageSize ? 'none' : '100%',
                }}
                onLoad={(event) => {
                  const target = event.currentTarget
                  if (target.naturalWidth && target.naturalHeight) {
                    setLightboxImageSize({
                      width: target.naturalWidth,
                      height: target.naturalHeight,
                    })
                  }
                }}
                onDoubleClick={() => applyLightboxZoom(lightboxZoom >= 2 ? 1 : 2)}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function ViewerImageCard({
  image,
  loadUrl,
  onOpen,
}: {
  image: ProcedoStepImage
  loadUrl: (imageId: string) => Promise<string | null>
  onOpen: (url: string) => void
}) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true
    void (async () => {
      const next = await loadUrl(image.image_id)
      if (mounted) {
        setUrl(next)
      }
    })()
    return () => {
      mounted = false
    }
  }, [image.image_id, loadUrl])

  return (
    <button
      type="button"
      className="viewer-image-card"
      onClick={() => {
        if (url) {
          onOpen(url)
        }
      }}
    >
      {url ? <img src={url} alt={image.filename} /> : <div className="image-skeleton" />}
      <div>
        <strong>{image.filename}</strong>
        <span>{image.caption ?? 'キャプションなし'}</span>
      </div>
    </button>
  )
}

function EditorThumb({
  image,
  active,
  onSelect,
  loadUrl,
}: {
  image: ProcedoStepImage
  active: boolean
  onSelect: () => void
  loadUrl: (imageId: string) => Promise<string | null>
}) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true
    void (async () => {
      const next = await loadUrl(image.image_id)
      if (mounted) {
        setUrl(next)
      }
    })()
    return () => {
      mounted = false
    }
  }, [image.image_id, loadUrl])

  return (
    <button type="button" className={active ? 'active' : undefined} onClick={onSelect}>
      {url ? <img src={url} alt={image.filename} /> : <div className="image-skeleton" />}
      <span className="thumb-name">{image.filename}</span>
      <span>
        {(image.size ?? 0) / 1024 >= 1
          ? `${Math.round((image.size ?? 0) / 1024)} KB`
          : `${image.size ?? 0} B`}
      </span>
    </button>
  )
}

export default App
