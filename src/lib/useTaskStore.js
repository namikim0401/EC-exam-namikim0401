import { useCallback, useEffect, useRef, useState } from 'react'
import { DATA_KEY, loadData, normalizeData, saveData, takeDailySnapshot } from './store.js'

const HISTORY_LIMIT = 60

// Records only what an action touched, so undoing "complete" never also
// throws away a title you edited afterwards.
function diff(prev, next) {
  const before = {}
  const nextById = new Map(next.tasks.map((task) => [task.id, task]))
  const prevIds = new Set()
  for (const task of prev.tasks) {
    prevIds.add(task.id)
    if (nextById.get(task.id) !== task) before[task.id] = task
  }
  for (const task of next.tasks) if (!prevIds.has(task.id)) before[task.id] = null
  return { before, people: prev.people !== next.people ? prev.people : undefined }
}

function revert(data, entry) {
  const tasks = []
  const handled = new Set()
  for (const task of data.tasks) {
    if (task.id in entry.before) {
      handled.add(task.id)
      if (entry.before[task.id]) tasks.push(entry.before[task.id])
    } else {
      tasks.push(task)
    }
  }
  for (const [id, task] of Object.entries(entry.before)) {
    if (!handled.has(id) && task) tasks.push(task)
  }
  return { ...data, tasks, people: entry.people ?? data.people }
}

export function useTaskStore(today) {
  const [initial] = useState(() => loadData(today))
  const [data, setData] = useState(initial.data)
  const [saveError, setSaveError] = useState(null)
  const [lastSavedAt, setLastSavedAt] = useState(null)
  const [historySize, setHistorySize] = useState(0)
  const dataRef = useRef(initial.data)
  const historyRef = useRef([])
  const lastWritten = useRef(null)

  const apply = useCallback((next) => {
    dataRef.current = next
    setData(next)
  }, [])

  // Saves synchronously on every change: there is no "save" button to forget.
  useEffect(() => {
    try {
      const text = JSON.stringify(data)
      if (text !== lastWritten.current) {
        saveData(data)
        lastWritten.current = text
        setLastSavedAt(Date.now())
      }
      setSaveError(null)
    } catch (error) {
      setSaveError(error?.name === 'QuotaExceededError'
        ? 'Browser storage is full.'
        : 'This browser is blocking storage (private mode or disabled site data).')
    }
  }, [data])

  const snapshotDay = useRef(null)
  useEffect(() => {
    if (snapshotDay.current === today) return
    takeDailySnapshot(dataRef.current, today)
    snapshotDay.current = today
  }, [today, data])

  // Another tab changed the data: take its version instead of overwriting it.
  useEffect(() => {
    const onStorage = (event) => {
      if (event.key !== DATA_KEY || !event.newValue || event.newValue === lastWritten.current) return
      try {
        const next = normalizeData(JSON.parse(event.newValue))
        lastWritten.current = event.newValue
        historyRef.current = []
        setHistorySize(0)
        apply(next)
      } catch { /* ignore a half-written value */ }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [apply])

  // A change that can be undone.
  const commit = useCallback((label, update) => {
    const prev = dataRef.current
    const next = update(prev)
    if (!next || next === prev) return false
    const entry = { label, ...diff(prev, next) }
    historyRef.current = [...historyRef.current, entry].slice(-HISTORY_LIMIT)
    setHistorySize(historyRef.current.length)
    apply(next)
    return true
  }, [apply])

  // Typing into a field: saved, but not one undo step per keystroke.
  const edit = useCallback((update) => {
    const prev = dataRef.current
    const next = update(prev)
    if (next && next !== prev) apply(next)
  }, [apply])

  const undo = useCallback(() => {
    const entry = historyRef.current.at(-1)
    if (!entry) return null
    historyRef.current = historyRef.current.slice(0, -1)
    setHistorySize(historyRef.current.length)
    apply(revert(dataRef.current, entry))
    return entry.label
  }, [apply])

  return {
    data,
    commit,
    edit,
    undo,
    canUndo: historySize > 0,
    saveError,
    lastSavedAt,
    loadNotice: initial.notice,
    getData: () => dataRef.current,
  }
}
