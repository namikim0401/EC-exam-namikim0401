import { addDays, isISODate } from './dates.js'

export const DATA_KEY = 'daymark.data.v2'
const LEGACY_KEY = 'daymark.tasks.v1'
const SNAPSHOT_KEY = 'daymark.snapshots.v1'
const SNAPSHOT_LIMIT = 7
export const TRASH_DAYS = 30

export const PRIORITIES = ['high', 'medium', 'low']
export const RECURRENCES = ['none', 'daily', 'weekdays', 'weekly', 'monthly']

// crypto.randomUUID only exists on https/localhost; opening the dev server
// from a phone over the LAN would otherwise crash on the first new task.
export function newId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

const str = (value) => (typeof value === 'string' ? value : '')
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)

export function makeTask(fields = {}) {
  const now = Date.now()
  return normalizeTask({ id: newId(), createdAt: now, updatedAt: now, ...fields })
}

export function normalizeTask(raw) {
  if (!raw || typeof raw !== 'object') return null
  const now = Date.now()
  // Version 1 stored the person in `owner`, with "Me" meaning yourself.
  let assignee = str(raw.assignee ?? raw.owner).trim()
  if (/^(me|myself)$/i.test(assignee)) assignee = ''
  const createdAt = num(raw.createdAt) ?? now
  return {
    id: str(raw.id) || newId(),
    title: str(raw.title).trim() || 'Untitled task',
    notes: str(raw.notes),
    due: isISODate(raw.due) ? raw.due : '',
    priority: PRIORITIES.includes(raw.priority) ? raw.priority : 'medium',
    assignee,
    followUp: isISODate(raw.followUp) ? raw.followUp : '',
    recurrence: RECURRENCES.includes(raw.recurrence) ? raw.recurrence : 'none',
    anchorDay: num(raw.anchorDay),
    completed: Boolean(raw.completed),
    completedAt: raw.completed ? (num(raw.completedAt) ?? now) : null,
    createdAt,
    updatedAt: num(raw.updatedAt) ?? createdAt,
    deletedAt: num(raw.deletedAt),
    slipCount: Math.max(0, Math.floor(num(raw.slipCount) ?? 0)),
    nudgedAt: num(raw.nudgedAt),
    spawnedId: str(raw.spawnedId) || null,
  }
}

function normalizePeople(raw) {
  const people = {}
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [name, info] of Object.entries(raw)) {
      if (!name.trim()) continue
      people[name.trim()] = { email: str(info?.email).trim() }
    }
  }
  return people
}

// Accepts the current format, the version 1 array, or an exported backup.
export function normalizeData(raw) {
  const source = Array.isArray(raw) ? { tasks: raw } : raw
  if (!source || typeof source !== 'object' || !Array.isArray(source.tasks)) {
    throw new Error('This file does not contain a task list.')
  }
  const seen = new Set()
  const tasks = []
  for (const item of source.tasks) {
    const task = normalizeTask(item)
    if (!task) continue
    if (seen.has(task.id)) task.id = newId()
    seen.add(task.id)
    tasks.push(task)
  }
  return {
    version: 2,
    tasks,
    people: normalizePeople(source.people),
    settings: {
      lastExportAt: num(source.settings?.lastExportAt),
    },
  }
}

export function purgeOldTrash(data, now = Date.now()) {
  const cutoff = now - TRASH_DAYS * 86_400_000
  const tasks = data.tasks.filter((task) => !task.deletedAt || task.deletedAt > cutoff)
  return tasks.length === data.tasks.length ? data : { ...data, tasks }
}

export function starterData(today) {
  return normalizeData({
    tasks: [
      makeTask({ title: 'Try quick add: type "Call dentist tomorrow !high" above', due: today, priority: 'high' }),
      makeTask({ title: 'Send venue accessibility details', notes: 'Needed before we confirm the booking.', due: addDays(today, 1), assignee: 'Maya', followUp: today }),
      makeTask({ title: 'Submit weekly update', notes: 'Wins, risks, next week.', due: addDays(today, 3), recurrence: 'weekly' }),
      makeTask({ title: 'Press ? to see keyboard shortcuts', priority: 'low' }),
    ],
  })
}

// Returns { data, notice }. Never throws: a corrupt save is kept aside under
// a separate key instead of being overwritten.
export function loadData(today) {
  let raw = null
  try {
    raw = localStorage.getItem(DATA_KEY)
    if (raw) return { data: purgeOldTrash(normalizeData(JSON.parse(raw))), notice: null }
    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy) return { data: normalizeData(JSON.parse(legacy)), notice: 'Your tasks were upgraded to the new format.' }
  } catch {
    if (raw) {
      try { localStorage.setItem(`${DATA_KEY}.corrupt-${Date.now()}`, raw) } catch { /* storage full */ }
      const snapshot = readSnapshots()[0]
      if (snapshot) {
        return { data: normalizeData(snapshot.data), notice: `Saved data could not be read, so the backup from ${snapshot.date} was restored. The damaged copy was kept.` }
      }
      return { data: starterData(today), notice: 'Saved data could not be read. The damaged copy was kept in browser storage.' }
    }
  }
  return { data: starterData(today), notice: null }
}

export function saveData(data) {
  const text = JSON.stringify(data)
  localStorage.setItem(DATA_KEY, text)
  return text
}

export function readSnapshots() {
  try {
    const list = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || '[]')
    return Array.isArray(list) ? list.filter((item) => item && item.date && item.data) : []
  } catch {
    return []
  }
}

// One automatic copy per day, the last week kept.
export function takeDailySnapshot(data, today) {
  const list = readSnapshots()
  if (list[0]?.date === today) return false
  const next = [{ date: today, at: Date.now(), count: data.tasks.filter((t) => !t.deletedAt).length, data }, ...list].slice(0, SNAPSHOT_LIMIT)
  for (let keep = next.length; keep > 0; keep -= 1) {
    try {
      localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(next.slice(0, keep)))
      return true
    } catch { /* drop the oldest and retry */ }
  }
  return false
}
