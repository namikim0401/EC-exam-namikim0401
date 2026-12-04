import { useEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import { relativeTime } from '../lib/dates.js'
import { normalizeData, readSnapshots } from '../lib/store.js'

export function Dialog({ title, onClose, children, className = '' }) {
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const previous = document.activeElement
    const first = ref.current?.querySelector('button, [href], input, select, textarea')
    first?.focus()
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        closeRef.current()
      }
      // Keep Tab inside the dialog.
      if (event.key === 'Tab' && ref.current) {
        const items = [...ref.current.querySelectorAll('button:not([disabled]), [href], input, select, textarea')]
        if (!items.length) return
        const firstItem = items[0]
        const lastItem = items[items.length - 1]
        if (event.shiftKey && document.activeElement === firstItem) { event.preventDefault(); lastItem.focus() }
        if (!event.shiftKey && document.activeElement === lastItem) { event.preventDefault(); firstItem.focus() }
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [])

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div ref={ref} className={`dialog ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="dialog-header">
          <h2>{title}</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
        </header>
        <div className="dialog-body">{children}</div>
      </div>
    </div>
  )
}

const SHORTCUTS = [
  ['Adding and finding', [
    ['N', 'Add a task (quick add)'],
    ['/', 'Search'],
    ['1 – 6', 'Today, Upcoming, All, Waiting on, Completed, Trash'],
  ]],
  ['On the highlighted task', [
    ['J / K  or  ↓ / ↑', 'Move down / up'],
    ['Enter  or  E', 'Open details and edit'],
    ['X  or  Space', 'Complete / mark not done'],
    ['T', 'Due today'],
    ['S', 'Snooze to tomorrow'],
    ['W', 'Snooze to next week'],
    ['P', 'Cycle priority'],
    ['C', 'Copy as text'],
    ['Delete  or  #', 'Move to trash'],
  ]],
  ['Anywhere', [
    ['⌘Z / Ctrl+Z', 'Undo'],
    ['Esc', 'Close panel, leave a field'],
    ['?', 'This list'],
  ]],
]

export function HelpDialog({ onClose }) {
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose} className="help-dialog">
      {SHORTCUTS.map(([section, rows]) => (
        <section key={section} className="shortcut-section">
          <h3>{section}</h3>
          <dl>
            {rows.map(([keys, label]) => (
              <div key={label} className="shortcut-row">
                <dt><kbd>{keys}</kbd></dt>
                <dd>{label}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <section className="shortcut-section">
        <h3>Quick add understands</h3>
        <p className="help-copy">
          <code>today</code> <code>tomorrow</code> <code>fri</code> <code>next week</code> <code>in 3 days</code> <code>dec 12</code> <code>12/15</code>{' '}
          · <code>!high</code> <code>!low</code> · <code>@Maya</code> (someone else is doing it) · <code>every day</code> <code>every weekday</code> <code>every monday</code> <code>monthly</code>.
          Each one shows as a chip before you press Enter; click × on a chip to keep the words as plain text.
        </p>
      </section>
    </Dialog>
  )
}

export function BackupDialog({ data, saveError, lastSavedAt, persisted, onExport, onImport, onRestoreSnapshot, onClose }) {
  const [pending, setPending] = useState(null)
  const [error, setError] = useState('')
  const fileRef = useRef(null)
  const snapshots = readSnapshots()
  const liveCount = data.tasks.filter((t) => !t.deletedAt).length

  function readFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const imported = normalizeData(JSON.parse(String(reader.result)))
        setPending({ name: file.name, data: imported })
      } catch (problem) {
        setError(problem instanceof SyntaxError ? 'That file is not valid JSON.' : problem.message)
      }
    }
    reader.onerror = () => setError('The file could not be read.')
    reader.readAsText(file)
  }

  return (
    <Dialog title="Backup & restore" onClose={onClose} className="backup-dialog">
      <div className={saveError ? 'status-card bad' : 'status-card'}>
        <Icon name={saveError ? 'alert' : 'shield'} size={20} />
        <div>
          <strong>{saveError ? 'Changes are not being saved' : 'Saved in this browser'}</strong>
          <p>
            {saveError
              ? `${saveError} Export a backup file now so nothing is lost.`
              : `${liveCount} tasks, saved ${lastSavedAt ? relativeTime(lastSavedAt) : 'on every change'}. Open tabs stay in sync.${persisted ? ' The browser has agreed not to clear this data.' : ''}`}
          </p>
        </div>
      </div>

      <section className="backup-section">
        <h3>Backup file</h3>
        <p className="help-copy">
          Browser storage disappears if you clear site data or switch devices. A backup file does not.
          Last exported: {relativeTime(data.settings.lastExportAt)}.
        </p>
        <div className="button-row">
          <button type="button" className="primary-button" onClick={onExport}><Icon name="download" size={15} /> Export backup</button>
          <button type="button" className="secondary-button" onClick={() => fileRef.current?.click()}><Icon name="upload" size={15} /> Import file…</button>
          <input ref={fileRef} type="file" accept="application/json,.json" onChange={readFile} hidden />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {pending && (
          <div className="import-confirm" role="group" aria-label="Confirm import">
            <p>
              <strong>{pending.name}</strong> has {pending.data.tasks.length} tasks. You have {data.tasks.length} now.
            </p>
            <div className="button-row">
              <button type="button" className="primary-button" onClick={() => { onImport(pending.data, 'merge'); setPending(null) }}>Merge (keep newer copies)</button>
              <button type="button" className="secondary-button danger" onClick={() => { onImport(pending.data, 'replace'); setPending(null) }}>Replace all</button>
              <button type="button" className="ghost-button" onClick={() => setPending(null)}>Cancel</button>
            </div>
            <p className="field-hint">Either way, you can undo it right after.</p>
          </div>
        )}
      </section>

      <section className="backup-section">
        <h3>Automatic daily copies</h3>
        <p className="help-copy">One copy is kept each day you open the app, for the last 7 days.</p>
        {snapshots.length === 0 ? (
          <p className="field-hint">No copies yet.</p>
        ) : (
          <ul className="snapshot-list">
            {snapshots.map((snap) => (
              <li key={snap.at}>
                <span><strong>{snap.date}</strong> · {snap.count} tasks</span>
                <button type="button" className="small-button" onClick={() => onRestoreSnapshot(snap)}>Restore</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Dialog>
  )
}
