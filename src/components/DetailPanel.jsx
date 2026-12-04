import { forwardRef } from 'react'
import Icon from './Icon.jsx'
import { addDays, formatLong, nextMonday, nextOccurrence, relativeTime, RECURRENCE_LABELS } from '../lib/dates.js'
import { checkInMessage, mailtoHref } from '../lib/share.js'

const DetailPanel = forwardRef(function DetailPanel(
  { task, today, peopleNames, people, onClose, onEdit, onCommit, onSetDue, onToggle, onDelete, onRestore, onCopy, onNudge, onSetEmail },
  titleRef,
) {
  const email = task.assignee ? people[task.assignee]?.email || '' : ''
  const message = task.assignee ? checkInMessage(task.assignee, [task], today) : null
  const nextDue = task.recurrence !== 'none' ? nextOccurrence(task.due, task.recurrence, today, task.anchorDay) : ''
  const inTrash = Boolean(task.deletedAt)

  function finishAssignee() {
    const name = task.assignee.trim()
    const match = peopleNames.find((person) => person.toLowerCase() === name.toLowerCase())
    const changes = { assignee: match || name }
    if (/^(me|myself)$/i.test(name)) changes.assignee = ''
    if (changes.assignee && !task.followUp) {
      const before = task.due ? addDays(task.due, -1) : addDays(today, 2)
      changes.followUp = before < today ? today : before
    }
    if (!changes.assignee) changes.followUp = ''
    onEdit(task.id, changes)
  }

  return (
    <aside className="detail-panel" aria-label="Task details">
      <header className="detail-header">
        <button type="button" className="icon-button detail-back" onClick={onClose} aria-label="Back to list">
          <Icon name="back" size={20} />
        </button>
        <span className="detail-heading">{inTrash ? 'In trash' : task.completed ? 'Completed' : 'Task details'}</span>
        <span className="saved-note" aria-live="polite">Saved automatically</span>
        <button type="button" className="icon-button detail-close" onClick={onClose} aria-label="Close details (Esc)">
          <Icon name="close" size={18} />
        </button>
      </header>

      <div className="detail-content">
        {inTrash && (
          <div className="inline-notice">
            This task is in the trash and will be removed for good 30 days after it was deleted.
            <button type="button" className="small-button" onClick={() => onRestore(task)}><Icon name="restore" size={14} /> Restore</button>
          </div>
        )}

        <label className="field">
          <span className="field-label">Title</span>
          <input
            ref={titleRef}
            className="title-input"
            value={task.title}
            onChange={(event) => onEdit(task.id, { title: event.target.value })}
            onBlur={() => { if (!task.title.trim()) onEdit(task.id, { title: 'Untitled task' }) }}
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur() }}
          />
        </label>

        <label className="field">
          <span className="field-label">Notes</span>
          <textarea
            value={task.notes}
            onChange={(event) => onEdit(task.id, { notes: event.target.value })}
            onKeyDown={(event) => { if (event.key === 'Escape') event.currentTarget.blur() }}
            rows={4}
            placeholder="Links, context, next step…"
          />
        </label>

        <div className="field">
          <label className="field-label" htmlFor="detail-due">Due date</label>
          <input
            id="detail-due"
            type="date"
            value={task.due}
            onChange={(event) => onSetDue(task, event.target.value)}
          />
          <div className="segmented wrap" role="group" aria-label="Quick due dates">
            <button type="button" className={task.due === today ? 'on' : ''} onClick={() => onSetDue(task, today)}>Today</button>
            <button type="button" className={task.due === addDays(today, 1) ? 'on' : ''} onClick={() => onSetDue(task, addDays(today, 1))}>Tomorrow</button>
            <button type="button" className={task.due === nextMonday(today) ? 'on' : ''} onClick={() => onSetDue(task, nextMonday(today))}>Next week</button>
            <button type="button" className={!task.due ? 'on' : ''} onClick={() => onSetDue(task, '')}>No date</button>
          </div>
        </div>

        {task.slipCount >= 2 && !task.completed && (
          <p className="slip-advice">
            <Icon name="alert" size={15} />
            <span>Pushed back {task.slipCount} times. Shrink it to a first step, hand it to someone, or delete it.</span>
          </p>
        )}

        <div className="field">
          <span className="field-label" id="priority-label">Priority</span>
          <div className="segmented" role="radiogroup" aria-labelledby="priority-label">
            {['low', 'medium', 'high'].map((level) => (
              <button
                type="button"
                key={level}
                role="radio"
                aria-checked={task.priority === level}
                className={task.priority === level ? `on p-${level}` : ''}
                onClick={() => onCommit('Priority changed', task.id, { priority: level })}
              >
                {level[0].toUpperCase() + level.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <label className="field">
          <span className="field-label">Repeats</span>
          <select
            value={task.recurrence}
            onChange={(event) => onCommit('Repeat changed', task.id, { recurrence: event.target.value })}
          >
            {Object.entries(RECURRENCE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {nextDue && !task.completed && <span className="field-hint">When you finish it, the next one is due {formatLong(nextDue)}.</span>}
        </label>

        <section className="delegate-box" aria-label="Who is doing this">
          <label className="field">
            <span className="field-label">Who is doing it</span>
            <input
              list="people-list"
              value={task.assignee}
              placeholder="Me"
              onChange={(event) => onEdit(task.id, { assignee: event.target.value })}
              onBlur={finishAssignee}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur() }}
            />
            <datalist id="people-list">
              {peopleNames.map((name) => <option key={name} value={name} />)}
            </datalist>
            {!task.assignee && <span className="field-hint">Hand it to someone to track it under “Waiting on”.</span>}
          </label>

          {task.assignee && (
            <>
              <div className="detail-grid">
                <label className="field">
                  <span className="field-label">{task.assignee}’s email</span>
                  <input
                    type="email"
                    value={email}
                    placeholder="optional"
                    onChange={(event) => onSetEmail(task.assignee, event.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Check in on</span>
                  <input type="date" value={task.followUp} onChange={(event) => onEdit(task.id, { followUp: event.target.value })} />
                </label>
              </div>
              <p className="field-hint">
                Last check-in: {relativeTime(task.nudgedAt)}. {task.assignee} doesn’t need this app: send them a message.
              </p>
              <div className="button-row">
                <button type="button" className="secondary-button" onClick={() => onNudge(task, 'copy')}>
                  <Icon name="copy" size={15} /> Copy check-in
                </button>
                <a className="secondary-button" href={mailtoHref(email, message)} onClick={() => onNudge(task, 'email')}>
                  <Icon name="mail" size={15} /> Email {task.assignee.split(' ')[0]}
                </a>
              </div>
            </>
          )}
        </section>

        <p className="meta-line">
          Created {relativeTime(task.createdAt)}
          {task.completedAt ? ` · Done ${relativeTime(task.completedAt)}` : ''}
        </p>
      </div>

      <footer className="detail-actions">
        {!inTrash && (
          <button type="button" className="ghost-button danger" onClick={() => onDelete(task)}>
            <Icon name="trash" size={15} /> Delete
          </button>
        )}
        <button type="button" className="ghost-button" onClick={() => onCopy(task)}>
          <Icon name="copy" size={15} /> Copy
        </button>
        {!inTrash && (
          <button type="button" className="primary-button" onClick={() => onToggle(task)}>
            {task.completed ? 'Mark not done' : <><Icon name="check" size={15} /> Complete</>}
          </button>
        )}
      </footer>
    </aside>
  )
})

export default DetailPanel
