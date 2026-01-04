import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

type StatusState = {
  message: string
  tone: 'neutral' | 'success' | 'error'
}

const emptyStatus: StatusState = { message: 'Ready', tone: 'neutral' }

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const renderInline = (value: string) => {
  const escaped = escapeHtml(value)
  return escaped
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
}

const markdownToHtml = (markdown: string) => {
  const lines = markdown.split('\n')
  const blocks: string[] = []
  let listItems: string[] = []

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push(`<ul>${listItems.join('')}</ul>`)
      listItems = []
    }
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      flushList()
      continue
    }
    if (line.startsWith('# ')) {
      flushList()
      blocks.push(`<h3>${renderInline(line.slice(2))}</h3>`)
      continue
    }
    if (line.startsWith('## ')) {
      flushList()
      blocks.push(`<h4>${renderInline(line.slice(3))}</h4>`)
      continue
    }
    if (line.startsWith('### ')) {
      flushList()
      blocks.push(`<h5>${renderInline(line.slice(4))}</h5>`)
      continue
    }
    if (line.startsWith('- ') || line.startsWith('* ')) {
      listItems.push(`<li>${renderInline(line.slice(2))}</li>`)
      continue
    }
    flushList()
    blocks.push(`<p>${renderInline(line)}</p>`)
  }
  flushList()
  return blocks.join('')
}

function App() {
  const [status, setStatus] = useState<StatusState>(emptyStatus)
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
  const canCreateDoc = isEditor && !selectedDocId
  const canEditDoc = isEditor && !!selectedDocId
  const canCreateStep = isEditor && !!selectedDocId
  const canEditStep = isEditor && !!selectedStepId
  const canAddImage = isEditor && !!selectedStepId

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
        setStatus({ message: `Image load failed: ${result.error ?? 'unknown error'}`, tone: 'error' })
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
        setStatusMessage(`Auto-save failed: ${failed.error ?? 'unknown error'}`, 'error')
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
      setStatusMessage('Auto-saved', 'success')
    }, 900)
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

  const confirmDiscard = (message: string) => {
    if (!hasUnsavedChanges) {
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

  const loadViewerStepImages = useCallback(
    async (stepId: string) => {
      if (viewerStepImages[stepId]) {
        return
      }
      const result = await window.procedo.stepImageList({ step_id: stepId })
      if (!result.ok || !result.images) {
        setStatusMessage(`Image list failed: ${result.error ?? 'unknown error'}`, 'error')
        return
      }
      setViewerStepImages((prev) => ({ ...prev, [stepId]: result.images }))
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
        setStatusMessage(`Image load failed: ${result.error ?? 'unknown error'}`, 'error')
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
      setStatusMessage(`Image load failed: ${result.error ?? 'unknown error'}`, 'error')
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
      setStatusMessage(`Doc list failed: ${result.error ?? 'unknown error'}`, 'error')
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
      setStatusMessage(`Step list failed: ${result.error ?? 'unknown error'}`, 'error')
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
      setStatusMessage(`Image list failed: ${result.error ?? 'unknown error'}`, 'error')
      return
    }
    setStepImages(result.images)
    setSelectedImageId(null)
  }

  const handleDbCreate = async () => {
    if (!confirmDiscard('未保存の変更があります。新規作成すると破棄されます。続行しますか？')) {
      return
    }
    setStatusMessage('Create DB: working...')
    const result = await window.procedo.dbCreate()
    if (result.ok && result.dbPath) {
      setCurrentDbPath(result.dbPath)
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
      setStatusMessage(`Create DB: ok — ${result.dbPath}`, 'success')
      return
    }
    setStatusMessage(`Create DB: error — ${result.error ?? 'unknown error'}`, 'error')
  }

  const handleDbOpen = async () => {
    if (!confirmDiscard('未保存の変更があります。開くと破棄されます。続行しますか？')) {
      return
    }
    setStatusMessage('Open DB: working...')
    const result = await window.procedo.dbOpen()
    if (result.ok && result.dbPath) {
      setCurrentDbPath(result.dbPath)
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
      setStatusMessage(`Open DB: ok — ${result.dbPath}`, 'success')
      return
    }
    setStatusMessage(`Open DB: error — ${result.error ?? 'unknown error'}`, 'error')
  }

  const handleCreateDoc = async () => {
    if (!docTitle.trim()) {
      setStatusMessage('Doc title is required', 'error')
      return
    }
    const result = await window.procedo.docCreate({
      title: docTitle.trim(),
      description: docDescription.trim() || null,
    })
    if (!result.ok || !result.doc_id) {
      setStatusMessage(`Doc create failed: ${result.error ?? 'unknown error'}`, 'error')
      return
    }
    await loadDocs()
    lastSavedDocRef.current = {
      id: result.doc_id ?? null,
      title: docTitle.trim(),
      description: docDescription.trim() || '',
    }
    setStatusMessage(`Doc created: ${result.doc_id}`, 'success')
  }

  const handleUpdateDoc = async () => {
    if (!selectedDocId) {
      return
    }
    const result = await window.procedo.docUpdate({
      doc_id: selectedDocId,
      patch: { title: docTitle.trim(), description: docDescription.trim() || null },
    })
    if (!result.ok) {
      setStatusMessage(`Doc update failed: ${result.error ?? 'unknown error'}`, 'error')
      return
    }
    await loadDocs()
    lastSavedDocRef.current = {
      id: selectedDocId,
      title: docTitle.trim(),
      description: docDescription.trim() || '',
    }
    setStatusMessage('Doc updated', 'success')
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
      setStatusMessage('Step title is required', 'error')
      return
    }
    const result = await window.procedo.stepCreate({
      doc_id: selectedDocId,
      title: stepTitle.trim(),
      description: stepDescription.trim() || null,
    })
    if (!result.ok || !result.step_id) {
      setStatusMessage(`Step create failed: ${result.error ?? 'unknown error'}`, 'error')
      return
    }
    await loadSteps(selectedDocId)
    setSelectedStepId(result.step_id)
    setStatusMessage('Step created', 'success')
  }

  const handleUpdateStep = async () => {
    if (!selectedStepId) {
      return
    }
    const result = await window.procedo.stepUpdate({
      step_id: selectedStepId,
      patch: { title: stepTitle.trim(), description: stepDescription.trim() || null },
    })
    if (!result.ok) {
      setStatusMessage(`Step update failed: ${result.error ?? 'unknown error'}`, 'error')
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
    setStatusMessage('Step updated', 'success')
  }

  const handleDeleteStep = async () => {
    if (!selectedStepId) {
      return
    }
    if (!window.confirm('この手順を削除しますか？')) {
      return
    }
    const result = await window.procedo.stepDelete({ step_id: selectedStepId })
    if (!result.ok) {
      setStatusMessage(`Step delete failed: ${result.error ?? 'unknown error'}`, 'error')
      return
    }
    if (selectedDocId) {
      await loadSteps(selectedDocId)
    }
    setSelectedStepId(null)
    lastSavedStepRef.current = { id: null, title: '', description: '' }
    setStatusMessage('Step deleted', 'success')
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
      setStatusMessage(`Step reorder failed: ${failed.error ?? 'unknown error'}`, 'error')
      return
    }
    await loadSteps(selectedDocId)
    setSelectedStepId(stepId)
    setStatusMessage('Step reordered', 'success')
  }

  const handleClearStepFilter = () => {
    setStepFilter('')
  }

  const handleImageAdd = async (file: File) => {
    if (!selectedDocId || !selectedStepId) {
      setStatusMessage('手順を選択してください', 'error')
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
      setStatusMessage(`Image add failed: ${result.error ?? 'unknown error'}`, 'error')
      return
    }
    const linkResult = await window.procedo.stepImageLink({
      step_id: selectedStepId,
      image_id: result.image_id,
    })
    if (!linkResult.ok) {
      setStatusMessage(`Image link failed: ${linkResult.error ?? 'unknown error'}`, 'error')
      return
    }
    await loadStepImages(selectedStepId)
    setStatusMessage('Image added', 'success')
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
    if (!window.confirm('画像の関連付けを解除しますか？')) {
      return
    }
    const result = await window.procedo.stepImageUnlink({
      step_id: selectedStepId,
      image_id: imageId,
    })
    if (!result.ok) {
      setStatusMessage(`Image unlink failed: ${result.error ?? 'unknown error'}`, 'error')
      return
    }
    await loadStepImages(selectedStepId)
    if (selectedImageId === imageId) {
      setSelectedImageId(null)
    }
    setStatusMessage('Image removed', 'success')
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

  const handleUnlinkImage = async () => {
    if (!selectedStepId || !selectedImageId) {
      return
    }
    const result = await window.procedo.stepImageUnlink({
      step_id: selectedStepId,
      image_id: selectedImageId,
    })
    if (!result.ok) {
      setStatusMessage(`Image unlink failed: ${result.error ?? 'unknown error'}`, 'error')
      return
    }
    await loadStepImages(selectedStepId)
    setSelectedImageId(null)
    setStatusMessage('Image removed', 'success')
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
        setStatusMessage(`Mode save failed: ${result.error ?? 'unknown error'}`, 'error')
      }
    }
    if (selectedDocId) {
      await loadSteps(selectedDocId, { resetViewer: nextMode === 'viewer' })
    }
  }

  const handleViewerSelect = async (stepId: string) => {
    setSelectedStepId(stepId)
    setStepListFocusId(stepId)
    await loadViewerStepImages(stepId)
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

  const handleQuickSave = async () => {
    if (!isEditor || !currentDbPath) {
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
      setStatusMessage(`Save failed: ${failed.error ?? 'unknown error'}`, 'error')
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
    setStatusMessage('Saved', 'success')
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
          <p className="eyebrow">Procedo</p>
          <h1>Procedure Studio</h1>
          <p className="subtitle">現場の手順を、迷いなく整えるワークスペース。</p>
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
            disabled={!canEdit}
            aria-disabled={!canEdit}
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
        </div>
      </header>

      <section className="status-bar" data-tone={status.tone}>
        <span>{status.message}</span>
        <span className="db-path">{currentDbPath ?? 'No file opened'}</span>
        {isEditor ? (
          <span className={`status-hint ${hasUnsavedChanges ? 'dirty' : ''}`}>
            {hasUnsavedChanges
              ? '未保存の変更があります'
              : '保存: Ctrl/Cmd+S / 新規手順: Ctrl/Cmd+N / 開く: Ctrl/Cmd+O'}
          </span>
        ) : null}
        {isEditor ? (
          <span className="autosave-state">
            {autoSaveState === 'saving'
              ? '自動保存中...'
              : autoSaveState === 'saved'
                ? '自動保存済み'
                : autoSaveState === 'error'
                  ? '自動保存に失敗'
                  : ''}
          </span>
        ) : null}
      </section>

      {!currentDbPath ? (
        <section className="empty-state">
          <div className="empty-card">
            <h2>まずはファイルを作成または開く</h2>
            <p>
              `.prcd` は単一ファイルの手順書です。作成後、すぐに手順や画像を追加できます。
            </p>
            <div className="empty-actions">
              <button type="button" onClick={handleDbCreate}>
                新規作成
              </button>
              <button type="button" onClick={handleDbOpen}>
                開く
              </button>
            </div>
          </div>
        </section>
      ) : !isEditor ? (
        <section className="viewer-shell">
          <div className="viewer-header">
            <div>
              <h2>{selectedDoc?.title ?? '手順書'}</h2>
              <p>{selectedDoc?.description ?? '概要がまだ入力されていません。'}</p>
            </div>
            <div className="viewer-meta">
              <span>{steps.length} 手順</span>
              <span>{viewerProgress}% 完了</span>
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
              <button type="button" className="ghost-button" onClick={handleViewerJumpIncomplete}>
                未完了の手順へ
              </button>
              <ul className="viewer-step-list">
                {steps.map((step) => (
                  <li key={step.step_id}>
                    <button
                      type="button"
                      className={step.step_id === selectedStepId ? 'active' : undefined}
                      onClick={() => handleViewerSelect(step.step_id)}
                    >
                      <input
                        type="checkbox"
                        checked={viewerCheckedSteps.has(step.step_id)}
                        onChange={() => handleViewerCheck(step.step_id)}
                        onClick={(event) => event.stopPropagation()}
                      />
                      <span>
                        {step.ordinal + 1}. {step.title}
                      </span>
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
                      dangerouslySetInnerHTML={{ __html: markdownToHtml(selectedStep.description) }}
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
              <span>このファイルに1件だけ保存されます</span>
            </div>
            <div className="doc-body">
              <label className="field">
                <span>タイトル</span>
                <input
                  value={docTitle}
                  onChange={(event) => setDocTitle(event.target.value)}
                  placeholder="例: 装置 保守手順"
                  disabled={!isEditor}
                />
              </label>
              <label className="field">
                <span>概要</span>
                <textarea
                  rows={3}
                  value={docDescription}
                  onChange={(event) => setDocDescription(event.target.value)}
                  placeholder="概要や注意点を簡潔に記載"
                  disabled={!isEditor}
                />
              </label>
              <div className="button-row">
                <button type="button" onClick={handleCreateDoc} disabled={!canCreateDoc}>
                  新規作成
                </button>
                <button type="button" onClick={handleUpdateDoc} disabled={!canEditDoc}>
                  更新
                </button>
              </div>
              {!isEditor ? (
                <p className="mode-note">Viewer モードでは内容の閲覧のみ可能です。</p>
              ) : null}
              {selectedDoc ? (
                <div className="doc-meta">
                  <div>
                    <strong>最終更新</strong>
                    <span>{selectedDoc.updated_at.slice(0, 10)}</span>
                  </div>
                  <div>
                    <strong>言語</strong>
                    <span>{selectedDoc.language}</span>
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
                      disabled={!canCreateStep}
                    />
                  </label>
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
                        __html: markdownToHtml(stepDescription || 'プレビューは空です。'),
                      }}
                    />
                    ) : (
                      <textarea
                        rows={6}
                        value={stepDescription}
                        onChange={(event) => setStepDescription(event.target.value)}
                        placeholder="Markdown で記述可能"
                        disabled={!canCreateStep}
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
                        disabled={!canEditStep}
                      >
                        この手順を削除
                      </button>
                    </div>
                  </div>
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
                          setViewerLightbox({ url: previewUrl, name: selectedImage.filename })
                        }}
                      />
                      <button
                        type="button"
                        className="ghost-button"
                        onClick={() => {
                          setLightboxZoom(1)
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
          </main>
        </>
      )}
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
              <strong>{viewerLightbox.name}</strong>
              <div className="lightbox-actions">
                <button
                  type="button"
                  onClick={() => setLightboxZoom((z) => Math.max(0.5, z - 0.25))}
                >
                  −
                </button>
                <span>{Math.round(lightboxZoom * 100)}%</span>
                <button type="button" onClick={() => setLightboxZoom((z) => Math.min(3, z + 0.25))}>
                  ＋
                </button>
                <button type="button" onClick={() => setLightboxZoom(1)}>
                  リセット
                </button>
                <button type="button" onClick={() => setViewerLightbox(null)}>
                  閉じる
                </button>
              </div>
            </div>
            <div
              className="lightbox-body"
              onWheel={(event) => {
                event.preventDefault()
                const delta = event.deltaY > 0 ? -0.1 : 0.1
                setLightboxZoom((z) => Math.min(3, Math.max(0.5, z + delta)))
              }}
            >
              <img
                src={viewerLightbox.url}
                alt={viewerLightbox.name}
                style={{ transform: `scale(${lightboxZoom})` }}
                onDoubleClick={() => setLightboxZoom((z) => (z >= 2 ? 1 : 2))}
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
