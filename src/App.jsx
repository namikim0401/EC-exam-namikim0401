import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './styles.css'
import Icon from './components/Icon.jsx'
import TaskRow from './components/TaskRow.jsx'
import QuickAdd from './components/QuickAdd.jsx'
import DetailPanel from './components/DetailPanel.jsx'
import { BackupDialog, Dialog, HelpDialog } from './components/Dialogs.jsx'
import { useTaskStore } from './lib/useTaskStore.js'
import { addDays, formatDue, formatLong, nextMonday, parseISO, relativeTime, todayISO, toISO } from './lib/dates.js'
import { makeTask, normalizeData, purgeOldTrash, TRASH_DAYS } from './lib/store.js'
import {
  buildGroups, completeTask, counts as countTasks, dueChange, homeView, isActive, knownPeople,
  patch, patchMany, reopenTask, VIEWS,
} from './lib/tasks.js'
import { checkInMessage, copyText, downloadJSON, listAsText, mailtoHref, taskAsText } from './lib/share.js'

const VIEW_ORDER = ['today', 'upcoming', 'all', 'waiting', 'done', 'trash']
const VIEW_KEY = 'daymark.view'
const PRIORITY_CYCLE = { low: 'medium', medium: 'high', high: 'low' }

function readView() {
  try {
    const saved = localStorage.getItem(VIEW_KEY)
    return VIEW_ORDER.includes(saved) ? saved : 'today'
  } catch {
    return 'today'
  }
}

function isTyping(target) {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

const localDay = (ms) => toISO(new Date(ms))

export default function App() {
  const [today, setToday] = useState(todayISO)
  const store = useTaskStore(today)
  const { data, commit, edit } = store
  const [view, setView] = useState(readView)
  const [query, setQuery] = useState('')
  const [cursorId, setCursorId] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [toast, setToast] = useState(null)
  const [notice, setNotice] = useState(store.loadNotice)
  const [persisted, setPersisted] = useState(false)
  const quickAddRef = useRef(null)
  const searchRef = useRef(null)
  const titleRef = useRef(null)
  const focusTitleNext = useRef(false)
  const focusQuickAddNext = useRef(false)

  // The date rolls over at midnight even if the tab stays open for days.
  useEffect(() => {
    const tick = () => setToday(todayISO())
    const timer = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [])

  useEffect(() => { edit((d) => purgeOldTrash(d)) }, [today, edit])

  useEffect(() => {
    navigator.storage?.persist?.().then(setPersisted).catch(() => {})
  }, [])

  useEffect(() => {
    try { localStorage.setItem(VIEW_KEY, view) } catch { /* not critical */ }
  }, [view])

  const showToast = useCallback((message, { undo = false, action = null } = {}) => {
    setToast({ id: Date.now() + Math.random(), message, undo, action })
  }, [])

  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(null), toast.undo || toast.action ? 7000 : 3500)
    return () => clearTimeout(timer)
  }, [toast])

  const peopleNames = useMemo(() => knownPeople(data), [data])
  const groups = useMemo(() => buildGroups(view, data.tasks, today, query), [view, data.tasks, today, query])
  const flat = useMemo(() => groups.flatMap((g) => g.tasks), [groups])
  const counts = useMemo(() => countTasks(data.tasks, today), [data.tasks, today])
  const doneToday = useMemo(() => data.tasks.filter((t) => !t.deletedAt && t.completed && localDay(t.completedAt) === today).length, [data.tasks, today])
  const openTask = openId ? data.tasks.find((t) => t.id === openId) || null : null
  const cursorTask = cursorId ? data.tasks.find((t) => t.id === cursorId) || null : null
  const searching = query.trim().length > 0

  useEffect(() => {
    document.title = counts.today ? `(${counts.today}) Daymark` : 'Daymark'
  }, [counts.today])

  useEffect(() => {
    if (openId && !openTask) setOpenId(null)
  }, [openId, openTask])

  useEffect(() => {
    if (!cursorId) return
    document.querySelector(`[data-task-id="${CSS.escape(cursorId)}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [cursorId])

  useEffect(() => {
    if (openTask && focusTitleNext.current) {
      focusTitleNext.current = false
      titleRef.current?.focus()
      titleRef.current?.select()
    }
  }, [openTask])

  // When a task leaves the list, keep the highlight on its neighbour.
  const neighbour = useCallback((id) => {
    const index = flat.findIndex((t) => t.id === id)
    if (index === -1) return null
    return flat[index + 1]?.id || flat[index - 1]?.id || null
  }, [flat])

  // Quick add is hidden in Completed, Trash and search, so go somewhere it exists.
  function startAdding() {
    if (['done', 'trash'].includes(view) || query) {
      if (['done', 'trash'].includes(view)) setView('all')
      setQuery('')
      setOpenId(null)
      focusQuickAddNext.current = true
      return
    }
    quickAddRef.current?.focus()
    quickAddRef.current?.scrollIntoView({ block: 'nearest' })
  }

  useEffect(() => {
    if (focusQuickAddNext.current && quickAddRef.current) {
      focusQuickAddNext.current = false
      quickAddRef.current.focus()
    }
  })

  function changeView(next) {
    setView(next)
    setQuery('')
    setCursorId(null)
    setOpenId(null)
  }

  const openDetails = useCallback((task, focusTitle = false) => {
    setCursorId(task.id)
    setOpenId(task.id)
    focusTitleNext.current = focusTitle
  }, [])

  // ---- task actions ----

  function addTask(fields) {
    // Handing something off sets a reminder to check in: the day before it is due, or in two days.
    let followUp = fields.followUp
    if (fields.assignee && !followUp) {
      const before = fields.due ? addDays(fields.due, -1) : addDays(today, 2)
      followUp = before < today ? today : before
    }
    const task = makeTask({ ...fields, followUp })
    commit('Add task', (d) => ({ ...d, tasks: [...d.tasks, task] }))
    const home = homeView(task, today)
    const visible = !searching && (home === view || view === 'all' || (view === 'waiting' && task.assignee) || (view === 'upcoming' && task.due > today))
    if (visible) setCursorId(task.id)
    const where = task.due ? `${VIEWS[home].label} · ${formatLong(task.due)}` : VIEWS[home].label
    showToast(visible ? 'Task added' : `Added to ${where}`, { undo: true, action: visible ? null : { label: 'Show', run: () => { changeView(home); setCursorId(task.id) } } })
  }

  const toggleTask = useCallback((task) => {
    if (task.completed) {
      commit('Mark not done', (d) => reopenTask(d, task.id))
      showToast(`“${task.title}” is open again`, { undo: true })
      return
    }
    if (view !== 'done' && !searching) setCursorId((current) => (current === task.id ? neighbour(task.id) : current))
    let next = null
    commit('Complete task', (d) => {
      const result = completeTask(d, task.id, today)
      next = result.next
      return result.data
    })
    if (openId === task.id) setOpenId(null)
    showToast(next ? `Done. Next one due ${formatDue(next.due, today).toLowerCase() === 'tomorrow' ? 'tomorrow' : formatLong(next.due)}` : 'Done', { undo: true })
  }, [commit, neighbour, openId, searching, showToast, today, view])

  function setDue(task, due, toastText) {
    commit('Change due date', (d) => patch(d, task.id, dueChange(task, due, today)))
    if (toastText) showToast(toastText, { undo: true })
  }

  function deleteTask(task) {
    setCursorId((current) => (current === task.id ? neighbour(task.id) : current))
    commit('Delete task', (d) => patch(d, task.id, { deletedAt: Date.now() }))
    if (openId === task.id) setOpenId(null)
    showToast(`Moved to trash. Kept ${TRASH_DAYS} days.`, { undo: true })
  }

  const restoreTask = useCallback((task) => {
    commit('Restore task', (d) => patch(d, task.id, { deletedAt: null }))
    showToast(`Restored “${task.title}”`, { undo: true })
  }, [commit, showToast])

  const purgeTask = useCallback((task) => {
    if (!window.confirm(`Delete “${task.title}” forever? This can't be undone after you leave the page.`)) return
    commit('Delete forever', (d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== task.id) }))
    showToast('Deleted forever', { undo: true })
  }, [commit, showToast])

  function emptyTrash() {
    if (!window.confirm(`Permanently delete ${counts.trash} tasks in the trash?`)) return
    commit('Empty trash', (d) => ({ ...d, tasks: d.tasks.filter((t) => !t.deletedAt) }))
    setOpenId(null)
    showToast('Trash emptied', { undo: true })
  }

  function rescheduleOverdue() {
    const overdue = data.tasks.filter((t) => isActive(t) && t.due && t.due < today)
    commit('Move overdue to today', (d) => patchMany(d, overdue.map((t) => t.id), (t) => dueChange(t, today, today)))
    showToast(`Moved ${overdue.length} overdue ${overdue.length === 1 ? 'task' : 'tasks'} to today`, { undo: true })
  }

  async function nudge(tasks, person, method) {
    if (method === 'copy') {
      const message = checkInMessage(person, tasks, today)
      const ok = await copyText(message.body)
      if (!ok) { showToast('Could not copy. Your browser blocked the clipboard.'); return }
    }
    const nextCheck = addDays(today, 2)
    commit('Check in', (d) => patchMany(d, tasks.map((t) => t.id), (t) => ({
      nudgedAt: Date.now(),
      followUp: !t.followUp || t.followUp <= today ? nextCheck : t.followUp,
    })))
    showToast(`${method === 'copy' ? 'Message copied' : 'Opening your email app'}. Next check-in ${formatLong(nextCheck)}.`, { undo: true })
  }

  async function copyTask(task) {
    const ok = await copyText(taskAsText(task, today))
    showToast(ok ? 'Copied as text' : 'Could not copy. Your browser blocked the clipboard.')
  }

  async function copyList() {
    const title = searching ? `Tasks matching “${query.trim()}”` : `${VIEWS[view].label} · ${formatLong(today)}`
    const ok = await copyText(listAsText(title, groups, today))
    showToast(ok ? 'List copied. Paste it into a message or doc.' : 'Could not copy. Your browser blocked the clipboard.')
  }

  function setEmail(name, email) {
    edit((d) => ({ ...d, people: { ...d.people, [name]: { ...d.people[name], email } } }))
  }

  function exportBackup() {
    const current = store.getData()
    downloadJSON(`daymark-backup-${today}.json`, { ...current, exportedAt: new Date().toISOString() })
    edit((d) => ({ ...d, settings: { ...d.settings, lastExportAt: Date.now() } }))
    showToast('Backup downloaded')
  }

  function importData(imported, mode) {
    commit(mode === 'replace' ? 'Replace from file' : 'Merge from file', (d) => {
      if (mode === 'replace') return { ...d, tasks: imported.tasks, people: imported.people }
      const byId = new Map(d.tasks.map((t) => [t.id, t]))
      for (const task of imported.tasks) {
        const mine = byId.get(task.id)
        if (!mine || task.updatedAt > mine.updatedAt) byId.set(task.id, task)
      }
      return { ...d, tasks: [...byId.values()], people: { ...imported.people, ...d.people } }
    })
    setDialog(null)
    setOpenId(null)
    showToast(mode === 'replace' ? `Replaced with ${imported.tasks.length} tasks` : 'Merged backup', { undo: true })
  }

  function restoreSnapshot(snapshot) {
    try {
      const restored = normalizeData(snapshot.data)
      commit('Restore daily copy', (d) => ({ ...d, tasks: restored.tasks, people: restored.people }))
      setDialog(null)
      setOpenId(null)
      showToast(`Restored the copy from ${snapshot.date}`, { undo: true })
    } catch {
      showToast('That copy could not be read')
    }
  }

  const undo = useCallback(() => {
    const label = store.undo()
    showToast(label ? `Undone: ${label.toLowerCase()}` : 'Nothing to undo')
  }, [store, showToast])

  // ---- keyboard ----

  useEffect(() => {
    function onKey(event) {
      if (dialog) return
      const mod = event.metaKey || event.ctrlKey
      if (isTyping(event.target)) {
        if (event.key === 'Escape') event.target.blur()
        return
      }
      if (mod && event.key.toLowerCase() === 'z' && !event.shiftKey) {
        event.preventDefault()
        undo()
        return
      }
      if (mod || event.altKey) return

      // Let a focused button handle its own Enter/Space.
      const onControl = event.target instanceof HTMLElement && event.target.closest('button, a, summary')
      if (onControl && (event.key === 'Enter' || event.key === ' ')) return

      const key = event.key
      const lower = key.length === 1 ? key.toLowerCase() : key
      const target = cursorTask || openTask

      if (key === '?' || (key === '/' && event.shiftKey)) { event.preventDefault(); setDialog('help'); return }
      if (lower === 'n') { event.preventDefault(); startAdding(); return }
      if (key === '/') { event.preventDefault(); searchRef.current?.focus(); return }
      if (/^[1-6]$/.test(key)) { changeView(VIEW_ORDER[Number(key) - 1]); return }

      if (lower === 'j' || key === 'ArrowDown' || lower === 'k' || key === 'ArrowUp') {
        event.preventDefault()
        if (!flat.length) return
        const index = flat.findIndex((t) => t.id === cursorId)
        const down = lower === 'j' || key === 'ArrowDown'
        const next = index === -1 ? (down ? 0 : flat.length - 1) : Math.min(flat.length - 1, Math.max(0, index + (down ? 1 : -1)))
        setCursorId(flat[next].id)
        if (openId) setOpenId(flat[next].id)
        return
      }
      if (key === 'Escape') {
        if (openId) setOpenId(null)
        else if (query) setQuery('')
        else setCursorId(null)
        return
      }
      if (!target) return
      const inTrash = Boolean(target.deletedAt)

      if (key === 'Enter' || lower === 'e') { event.preventDefault(); openDetails(target, true); return }
      if (inTrash) {
        if (lower === 'r') restoreTask(target)
        return
      }
      if (lower === 'x' || key === ' ') { event.preventDefault(); toggleTask(target); return }
      if (target.completed) {
        if (lower === 'c') copyTask(target)
        if (key === 'Delete' || key === 'Backspace' || key === '#') deleteTask(target)
        return
      }
      if (lower === 't') setDue(target, today, 'Due today')
      else if (lower === 's') {
        const due = addDays(target.due && target.due >= today ? target.due : today, 1)
        setDue(target, due, `Snoozed to ${formatLong(due)}`)
      }
      else if (lower === 'w') setDue(target, nextMonday(today), `Snoozed to ${formatLong(nextMonday(today))}`)
      else if (lower === 'p') {
        const priority = PRIORITY_CYCLE[target.priority]
        commit('Change priority', (d) => patch(d, target.id, { priority }))
        showToast(`Priority: ${priority}`, { undo: true })
      } else if (lower === 'c') copyTask(target)
      else if (key === 'Delete' || key === 'Backspace' || key === '#') { event.preventDefault(); deleteTask(target) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ---- render ----

  const showQuickAdd = !['done', 'trash'].includes(view) && !searching
  const quickDefaults = useMemo(() => ({ due: view === 'today' ? today : '' }), [view, today])
  const todayTotal = counts.today + doneToday
  const heading = searching ? 'Search' : VIEWS[view].label

  function summary() {
    if (searching) return `${flat.length} ${flat.length === 1 ? 'match' : 'matches'} across all tasks`
    if (view === 'today') {
      const bits = []
      if (counts.overdue) bits.push(`${counts.overdue} overdue`)
      bits.push(`${doneToday} of ${todayTotal} done`)
      return bits.join(' · ')
    }
    if (view === 'waiting') return counts.waiting ? `${counts.waiting} open ${counts.waiting === 1 ? 'item' : 'items'} with ${groups.length} ${groups.length === 1 ? 'person' : 'people'}` : ''
    if (view === 'trash') return `Deleted tasks are removed after ${TRASH_DAYS} days`
    if (view === 'done') return `${counts.done} completed`
    return `${flat.length} open`
  }

  function emptyState() {
    if (searching) return { icon: 'search', title: `Nothing matches “${query.trim()}”`, body: 'Search looks at titles, notes and people, including completed tasks.' }
    switch (view) {
      case 'today': return { icon: 'sun', title: 'Nothing due today', body: counts.upcoming ? `${counts.upcoming} ${counts.upcoming === 1 ? 'task is' : 'tasks are'} coming up later.` : 'Add something above, or enjoy the quiet.' }
      case 'upcoming': return { icon: 'calendar', title: 'Nothing scheduled', body: 'Tasks with a future due date show up here, grouped by day.' }
      case 'waiting': return { icon: 'users', title: 'You’re not waiting on anyone', body: 'Type @name in a task (e.g. “Send contract @Priya fri”) to track work someone else owes you.' }
      case 'done': return { icon: 'check', title: 'Nothing completed yet', body: 'Finished tasks are kept here, grouped by day.' }
      case 'trash': return { icon: 'trash', title: 'Trash is empty', body: `Deleted tasks stay here for ${TRASH_DAYS} days so you can get them back.` }
      default: return { icon: 'list', title: 'No open tasks', body: 'Add one above. Press N from anywhere.' }
    }
  }

  const empty = flat.length === 0 ? emptyState() : null
  const navItems = VIEW_ORDER.map((key, index) => ({ key, index, ...VIEWS[key], count: key === 'done' || key === 'trash' ? null : counts[key] }))

  return (
    <div className={`app-shell ${openTask ? 'has-detail' : ''}`}>
      <aside className="sidebar" aria-label="Navigation">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">D</div>
          <span>Daymark</span>
        </div>

        <button type="button" className="new-task" onClick={startAdding} aria-label="New task (N)">
          <Icon name="plus" />
          <span>New task</span>
          <kbd>N</kbd>
        </button>

        <nav className="nav-list" aria-label="Views">
          {navItems.map((item) => (
            <button
              type="button"
              key={item.key}
              className={view === item.key && !searching ? 'nav-item active' : 'nav-item'}
              aria-current={view === item.key && !searching ? 'page' : undefined}
              onClick={() => changeView(item.key)}
              title={`${item.label} (${item.index + 1})`}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.key === 'today' && counts.overdue > 0
                ? <span className="nav-count alert" aria-label={`${counts.today} tasks, ${counts.overdue} overdue`}>{counts.today}</span>
                : item.count ? <span className="nav-count">{item.count}</span> : null}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="progress-copy">
            <span>Today</span>
            <strong>{doneToday} of {todayTotal} done</strong>
          </div>
          <div className="progress-track" role="progressbar" aria-label="Today's progress" aria-valuemin={0} aria-valuemax={todayTotal || 1} aria-valuenow={doneToday}>
            <div style={{ width: `${todayTotal ? Math.round((doneToday / todayTotal) * 100) : 0}%` }} />
          </div>
          <button type="button" className={store.saveError ? 'save-status bad' : 'save-status'} onClick={() => setDialog('backup')} aria-label={store.saveError ? 'Not saving. Open backup and restore' : 'Saved on this device. Open backup and restore'} title="Backup & restore">
            <span className="dot" aria-hidden="true" />
            <span>
              {store.saveError ? 'Not saving! Export now' : 'Saved on this device'}
              <small>Backup file: {relativeTime(data.settings.lastExportAt)}</small>
            </span>
          </button>
          <button type="button" className="footer-link" onClick={() => setDialog('help')} aria-label="Keyboard shortcuts">
            <Icon name="keyboard" size={15} /> Shortcuts <kbd>?</kbd>
          </button>
        </div>
      </aside>

      <main className="main-content">
        {store.saveError && (
          <div className="banner bad" role="alert">
            <Icon name="alert" size={17} />
            <span><strong>Your changes are not being saved.</strong> {store.saveError}</span>
            <button type="button" className="small-button" onClick={exportBackup}>Export backup</button>
          </div>
        )}
        {notice && (
          <div className="banner" role="status">
            <Icon name="shield" size={17} />
            <span>{notice}</span>
            <button type="button" className="icon-button" onClick={() => setNotice(null)} aria-label="Dismiss"><Icon name="close" size={15} /></button>
          </div>
        )}

        <header className="topbar">
          <div className="search-wrap">
            <Icon name="search" size={17} />
            <input
              ref={searchRef}
              type="search"
              className="search-input"
              value={query}
              onChange={(event) => { setQuery(event.target.value); setCursorId(null) }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') { setQuery(''); event.currentTarget.blur() }
                if (event.key === 'Enter' || event.key === 'ArrowDown') { event.preventDefault(); event.currentTarget.blur(); if (flat[0]) setCursorId(flat[0].id) }
              }}
              placeholder="Search all tasks"
              aria-label="Search all tasks"
            />
            <kbd>/</kbd>
          </div>
          <div className="topbar-actions">
            <button type="button" className="icon-button" onClick={copyList} disabled={!flat.length} title="Copy this list as text" aria-label="Copy this list as text">
              <Icon name="copy" size={18} />
            </button>
            <button type="button" className={`icon-button ${store.canUndo ? '' : 'muted'}`} onClick={undo} disabled={!store.canUndo} title="Undo (⌘Z)" aria-label="Undo">
              <Icon name="undo" size={18} />
            </button>
            <button type="button" className="icon-button hide-mobile" onClick={() => setDialog('help')} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">
              <Icon name="keyboard" size={18} />
            </button>
          </div>
        </header>

        <div className="workspace">
          <section className="task-list-panel" aria-labelledby="view-title">
            <div className="page-heading">
              <div>
                <p className="eyebrow">{parseISO(today).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
                <h1 id="view-title">{heading}</h1>
                {summary() && <p className="summary">{summary()}</p>}
              </div>
            </div>

            {showQuickAdd && (
              <QuickAdd ref={quickAddRef} today={today} people={peopleNames} defaults={quickDefaults} onAdd={addTask} />
            )}

            {empty ? (
              <div className="empty-state">
                <div className="empty-icon"><Icon name={empty.icon} size={24} /></div>
                <h2>{empty.title}</h2>
                <p>{empty.body}</p>
              </div>
            ) : (
              groups.map((group) => (
                <section key={group.key} className="task-group" aria-label={group.label}>
                  <header className={`group-header ${group.key === 'overdue' ? 'overdue' : ''}`}>
                    <h2>
                      {group.person && <span className="avatar small" aria-hidden="true">{group.person.slice(0, 1).toUpperCase()}</span>}
                      {group.label}
                      <span className="group-count">{group.tasks.length}</span>
                    </h2>
                    {group.action === 'reschedule' && (
                      <button type="button" className="small-button" onClick={rescheduleOverdue}>Move all to today</button>
                    )}
                    {group.action === 'empty' && (
                      <button type="button" className="small-button danger" onClick={emptyTrash}>Empty trash</button>
                    )}
                    {group.person && (
                      <span className="group-actions">
                        {data.people[group.person]?.email && <span className="person-email">{data.people[group.person].email}</span>}
                        <button type="button" className="small-button" onClick={() => nudge(group.tasks, group.person, 'copy')}>
                          <Icon name="copy" size={13} /> Copy check-in
                        </button>
                        <a
                          className="small-button"
                          href={mailtoHref(data.people[group.person]?.email, checkInMessage(group.person, group.tasks, today))}
                          onClick={() => nudge(group.tasks, group.person, 'email')}
                        >
                          <Icon name="mail" size={13} /> Email
                        </a>
                      </span>
                    )}
                  </header>
                  <ul className="task-list">
                    {group.tasks.map((task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        today={today}
                        isCursor={cursorId === task.id}
                        isOpen={openId === task.id}
                        inTrash={view === 'trash' && !searching}
                        showAssignee={view !== 'waiting' || searching}
                        onOpen={openDetails}
                        onToggle={toggleTask}
                        onRestore={restoreTask}
                        onPurge={purgeTask}
                      />
                    ))}
                  </ul>
                </section>
              ))
            )}
          </section>

          {openTask && (
            <DetailPanel
              key={openTask.id}
              ref={titleRef}
              task={openTask}
              today={today}
              peopleNames={peopleNames}
              people={data.people}
              onClose={() => setOpenId(null)}
              onEdit={(id, changes) => edit((d) => patch(d, id, changes))}
              onCommit={(label, id, changes) => commit(label, (d) => patch(d, id, changes))}
              onSetDue={(task, due) => setDue(task, due)}
              onToggle={toggleTask}
              onDelete={deleteTask}
              onRestore={restoreTask}
              onCopy={copyTask}
              onNudge={(task, method) => nudge([task], task.assignee, method)}
              onSetEmail={setEmail}
            />
          )}
        </div>
      </main>

      <nav className="mobile-tabs" aria-label="Views">
        {['today', 'upcoming', 'all', 'waiting'].map((key) => (
          <button
            type="button"
            key={key}
            className={view === key && !searching ? 'active' : ''}
            aria-current={view === key && !searching ? 'page' : undefined}
            onClick={() => changeView(key)}
          >
            <span className="tab-icon">
              <Icon name={VIEWS[key].icon} size={21} />
              {counts[key] > 0 && key !== 'all' && <span className={key === 'today' && counts.overdue ? 'tab-badge alert' : 'tab-badge'}>{counts[key]}</span>}
            </span>
            <span>{key === 'all' ? 'All' : key === 'waiting' ? 'Waiting' : VIEWS[key].label}</span>
          </button>
        ))}
        <button type="button" className={['done', 'trash'].includes(view) ? 'active' : ''} onClick={() => setDialog('more')}>
          <span className="tab-icon"><Icon name="more" size={21} /></span>
          <span>More</span>
        </button>
      </nav>

      {!openTask && (
        <button type="button" className="fab" onClick={startAdding} aria-label="Add a task">
          <Icon name="plus" size={24} />
        </button>
      )}

      <div className="toast-region" aria-live="polite" aria-atomic="true">
        {toast && (
          <div className="toast" key={toast.id}>
            <span>{toast.message}</span>
            {toast.action && (
              <button type="button" onClick={() => { toast.action.run(); setToast(null) }}>{toast.action.label}</button>
            )}
            {toast.undo && (
              <button type="button" onClick={() => { undo() }}>Undo</button>
            )}
          </div>
        )}
      </div>

      {dialog === 'help' && <HelpDialog onClose={() => setDialog(null)} />}
      {dialog === 'backup' && (
        <BackupDialog
          data={data}
          saveError={store.saveError}
          lastSavedAt={store.lastSavedAt}
          persisted={persisted}
          onExport={exportBackup}
          onImport={importData}
          onRestoreSnapshot={restoreSnapshot}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'more' && (
        <Dialog title="More" onClose={() => setDialog(null)} className="more-dialog">
          <div className="more-list">
            <button type="button" onClick={() => { setDialog(null); changeView('done') }}><Icon name="check" /> Completed <span>{counts.done}</span></button>
            <button type="button" onClick={() => { setDialog(null); changeView('trash') }}><Icon name="trash" /> Trash <span>{counts.trash}</span></button>
            <button type="button" onClick={() => setDialog('backup')}>
              <Icon name="shield" /> Backup & restore
              <span className={store.saveError ? 'bad-text' : ''}>{store.saveError ? 'Not saving' : `Backup ${relativeTime(data.settings.lastExportAt)}`}</span>
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
