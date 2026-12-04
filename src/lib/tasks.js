import { addDays, diffDays, formatLong, nextOccurrence, parseISO } from './dates.js'
import { makeTask } from './store.js'

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 }

export const isLive = (task) => !task.deletedAt
export const isActive = (task) => !task.deletedAt && !task.completed
export const needsCheckIn = (task, today) => Boolean(task.assignee && task.followUp && task.followUp <= today)
export const isForToday = (task, today) => isActive(task) && ((task.due && task.due <= today) || needsCheckIn(task, today))

export function byDue(a, b) {
  if (a.due !== b.due) {
    if (!a.due) return 1
    if (!b.due) return -1
    return a.due < b.due ? -1 : 1
  }
  if (a.priority !== b.priority) return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
  return a.createdAt - b.createdAt
}

const group = (key, label, tasks, extra = {}) => ({ key, label, tasks: tasks.sort(byDue), ...extra })

export const VIEWS = {
  today: { label: 'Today', icon: 'sun' },
  upcoming: { label: 'Upcoming', icon: 'calendar' },
  all: { label: 'All tasks', icon: 'list' },
  waiting: { label: 'Waiting on', icon: 'users' },
  done: { label: 'Completed', icon: 'check' },
  trash: { label: 'Trash', icon: 'trash' },
}

export function buildGroups(view, tasks, today, query) {
  const q = query.trim().toLowerCase()
  if (q) {
    const hits = tasks.filter((task) => isLive(task) && `${task.title} ${task.notes} ${task.assignee}`.toLowerCase().includes(q))
    return [
      group('results', 'Open', hits.filter((t) => !t.completed)),
      group('results-done', 'Completed', hits.filter((t) => t.completed)),
    ].filter((g) => g.tasks.length)
  }

  const active = tasks.filter(isActive)
  if (view === 'today') {
    return [
      group('overdue', 'Overdue', active.filter((t) => t.due && t.due < today), { action: 'reschedule' }),
      group('today', 'Due today', active.filter((t) => t.due === today)),
      group('checkin', 'Check in with others', active.filter((t) => needsCheckIn(t, today) && !(t.due && t.due <= today))),
    ].filter((g) => g.tasks.length)
  }
  if (view === 'upcoming') {
    const future = active.filter((t) => t.due && t.due > today)
    const groups = []
    for (let i = 1; i <= 7; i += 1) {
      const day = addDays(today, i)
      const label = i === 1 ? `Tomorrow · ${formatLong(day)}` : formatLong(day)
      groups.push(group(day, label, future.filter((t) => t.due === day)))
    }
    groups.push(group('later', 'Later', future.filter((t) => t.due > addDays(today, 7))))
    return groups.filter((g) => g.tasks.length)
  }
  if (view === 'all') {
    const week = addDays(today, 7)
    return [
      group('overdue', 'Overdue', active.filter((t) => t.due && t.due < today), { action: 'reschedule' }),
      group('today', 'Today', active.filter((t) => t.due === today)),
      group('week', 'Next 7 days', active.filter((t) => t.due > today && t.due <= week)),
      group('later', 'Later', active.filter((t) => t.due > week)),
      group('nodate', 'No date', active.filter((t) => !t.due)),
    ].filter((g) => g.tasks.length)
  }
  if (view === 'waiting') {
    const people = [...new Set(active.filter((t) => t.assignee).map((t) => t.assignee))]
      .sort((a, b) => a.localeCompare(b))
    return people.map((person) => group(`person:${person}`, person, active.filter((t) => t.assignee === person), { person }))
  }
  if (view === 'done') {
    const done = tasks.filter((t) => isLive(t) && t.completed).sort((a, b) => b.completedAt - a.completedAt)
    const groups = new Map()
    for (const task of done) {
      const day = new Date(task.completedAt)
      const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
      const diff = diffDays(iso, today)
      const label = diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : formatLong(iso)
      if (!groups.has(iso)) groups.set(iso, { key: `done:${iso}`, label, tasks: [] })
      groups.get(iso).tasks.push(task)
    }
    return [...groups.values()]
  }
  if (view === 'trash') {
    const trashed = tasks.filter((t) => t.deletedAt).sort((a, b) => b.deletedAt - a.deletedAt)
    return trashed.length ? [{ key: 'trash', label: 'Deleted', tasks: trashed, action: 'empty' }] : []
  }
  return []
}

export function counts(tasks, today) {
  const active = tasks.filter(isActive)
  return {
    today: active.filter((t) => isForToday(t, today)).length,
    overdue: active.filter((t) => t.due && t.due < today).length,
    upcoming: active.filter((t) => t.due && t.due > today).length,
    all: active.length,
    waiting: active.filter((t) => t.assignee).length,
    done: tasks.filter((t) => isLive(t) && t.completed).length,
    trash: tasks.filter((t) => t.deletedAt).length,
  }
}

// Which view a task lands in, so the "added" message can say where it went.
export function homeView(task, today) {
  if (isForToday(task, today)) return 'today'
  if (task.due) return 'upcoming'
  if (task.assignee) return 'waiting'
  return 'all'
}

export function patch(data, id, changes) {
  let changed = false
  const tasks = data.tasks.map((task) => {
    if (task.id !== id) return task
    changed = true
    return { ...task, ...changes, updatedAt: Date.now() }
  })
  return changed ? { ...data, tasks } : data
}

export function patchMany(data, ids, makeChanges) {
  const set = new Set(ids)
  const now = Date.now()
  return { ...data, tasks: data.tasks.map((task) => (set.has(task.id) ? { ...task, ...makeChanges(task), updatedAt: now } : task)) }
}

// Moving a date that has already arrived later counts as a slip.
export function dueChange(task, due, today) {
  const slipped = task.due && task.due <= today && due && due > task.due
  const changes = { due, slipCount: slipped ? task.slipCount + 1 : task.slipCount }
  if (task.recurrence === 'monthly' && due) changes.anchorDay = parseISO(due).getDate()
  return changes
}

export function completeTask(data, id, today) {
  const task = data.tasks.find((t) => t.id === id)
  if (!task || task.completed) return { data, next: null }
  let next = null
  let tasks = data.tasks
  if (task.recurrence !== 'none') {
    const due = nextOccurrence(task.due, task.recurrence, today, task.anchorDay)
    // Keep the same check-in lead time (e.g. two days before it is due).
    const followUp = task.assignee && task.followUp && task.due ? addDays(due, diffDays(task.due, task.followUp)) : ''
    next = makeTask({
      title: task.title,
      notes: task.notes,
      priority: task.priority,
      assignee: task.assignee,
      recurrence: task.recurrence,
      anchorDay: task.anchorDay ?? (task.recurrence === 'monthly' && task.due ? parseISO(task.due).getDate() : null),
      due,
      followUp,
    })
    tasks = [...tasks, next]
  }
  const now = Date.now()
  tasks = tasks.map((t) => (t.id === id ? { ...t, completed: true, completedAt: now, updatedAt: now, spawnedId: next?.id ?? null } : t))
  return { data: { ...data, tasks }, next }
}

export function reopenTask(data, id) {
  const task = data.tasks.find((t) => t.id === id)
  if (!task || !task.completed) return data
  // Reopening a repeating task removes the copy its completion created,
  // as long as nobody has touched that copy yet.
  const spawned = task.spawnedId && data.tasks.find((t) => t.id === task.spawnedId)
  const dropSpawn = spawned && !spawned.completed && spawned.updatedAt === spawned.createdAt
  const now = Date.now()
  const tasks = data.tasks
    .filter((t) => !(dropSpawn && t.id === spawned.id))
    .map((t) => (t.id === id ? { ...t, completed: false, completedAt: null, spawnedId: null, updatedAt: now } : t))
  return { ...data, tasks }
}

export function knownPeople(data) {
  const names = new Set(Object.keys(data.people))
  for (const task of data.tasks) if (task.assignee && !task.deletedAt) names.add(task.assignee)
  return [...names].sort((a, b) => a.localeCompare(b))
}
