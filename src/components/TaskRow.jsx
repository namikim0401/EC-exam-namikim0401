import { memo } from 'react'
import Icon from './Icon.jsx'
import { formatDue, RECURRENCE_SHORT } from '../lib/dates.js'
import { needsCheckIn } from '../lib/tasks.js'

function TaskRow({ task, today, isCursor, isOpen, inTrash, showAssignee, onOpen, onToggle, onRestore, onPurge }) {
  const overdue = !task.completed && task.due && task.due < today
  const checkIn = !task.completed && needsCheckIn(task, today)
  const classes = ['task-row', isCursor && 'cursor', isOpen && 'open', task.completed && 'completed'].filter(Boolean).join(' ')

  return (
    <li className={classes} data-task-id={task.id}>
      {inTrash ? (
        <span className="task-check ghost" aria-hidden="true"><Icon name="trash" size={13} /></span>
      ) : (
        <button
          type="button"
          className={`task-check priority-ring-${task.priority}`}
          onClick={() => onToggle(task)}
          aria-label={task.completed ? `Mark "${task.title}" as not done` : `Complete "${task.title}"`}
          aria-pressed={task.completed}
        >
          <Icon name="check" size={13} />
        </button>
      )}

      <button type="button" className="task-body" onClick={() => onOpen(task)} aria-label={`Open details for "${task.title}"`}>
        <span className="task-title">{task.title}</span>
        <span className="task-meta">
          {task.due && (
            <span className={overdue ? 'chip overdue' : task.due === today && !task.completed ? 'chip today' : 'chip'}>
              <Icon name="calendar" size={12} /> {formatDue(task.due, today)}
            </span>
          )}
          {task.recurrence !== 'none' && <span className="chip"><Icon name="repeat" size={12} /> {RECURRENCE_SHORT[task.recurrence]}</span>}
          {task.assignee && showAssignee && <span className="chip person"><Icon name="users" size={12} /> {task.assignee}</span>}
          {checkIn && <span className="chip checkin"><Icon name="clock" size={12} /> Check in</span>}
          {task.slipCount >= 2 && !task.completed && <span className="chip slip" title="Times this was pushed back after it was due">Pushed {task.slipCount}×</span>}
          {task.notes.trim() && <span className="chip quiet" title="Has notes"><Icon name="note" size={12} /></span>}
          {task.priority === 'high' && !task.completed && <span className="chip high"><Icon name="flag" size={12} /> High</span>}
        </span>
      </button>

      {inTrash && (
        <span className="row-actions">
          <button type="button" className="small-button" onClick={() => onRestore(task)}><Icon name="restore" size={14} /> Restore</button>
          <button type="button" className="small-button danger" onClick={() => onPurge(task)} aria-label={`Delete "${task.title}" forever`}>Delete</button>
        </span>
      )}
    </li>
  )
}

export default memo(TaskRow)
