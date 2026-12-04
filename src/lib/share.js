import { formatDue, formatLong, RECURRENCE_LABELS } from './dates.js'

// Most people a task depends on will never open this app, so everything
// about them can leave as plain text: copied, or opened in the mail app.

function dueClause(task, today) {
  if (!task.due) return ''
  const rel = formatDue(task.due, today)
  if (task.due < today) return ` (was due ${formatLong(task.due)})`
  if (rel === 'Today' || rel === 'Tomorrow') return ` (due ${rel.toLowerCase()})`
  return ` (due ${formatLong(task.due)})`
}

export function checkInMessage(person, tasks, today) {
  const first = person.split(' ')[0]
  if (tasks.length === 1) {
    const [task] = tasks
    const lines = [`Hi ${first},`, '', `Checking in on "${task.title}"${dueClause(task, today)}. How is it going?`]
    if (task.notes.trim()) lines.push('', `Context: ${task.notes.trim()}`)
    lines.push('', 'Let me know if anything is blocking you. Thanks!')
    return { subject: `Checking in: ${task.title}`, body: lines.join('\n') }
  }
  const lines = [
    `Hi ${first},`,
    '',
    'Quick check-in on the things you are handling:',
    ...tasks.map((task) => `- ${task.title}${dueClause(task, today)}`),
    '',
    'Could you let me know where each one stands? Thanks!',
  ]
  return { subject: `Checking in: ${tasks.length} open items`, body: lines.join('\n') }
}

export function mailtoHref(email, { subject, body }) {
  return `mailto:${encodeURIComponent(email || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

export function taskAsText(task, today) {
  const lines = [task.title]
  const meta = []
  if (task.due) meta.push(`Due ${formatLong(task.due)}${task.due < today && !task.completed ? ' (overdue)' : ''}`)
  if (task.assignee) meta.push(`Owner: ${task.assignee}`)
  if (task.priority === 'high') meta.push('High priority')
  if (task.recurrence !== 'none') meta.push(RECURRENCE_LABELS[task.recurrence])
  if (task.completed) meta.push('Done')
  if (meta.length) lines.push(meta.join(' · '))
  if (task.notes.trim()) lines.push('', task.notes.trim())
  return lines.join('\n')
}

export function listAsText(title, groups, today) {
  const lines = [title, '']
  for (const group of groups) {
    if (!group.tasks.length) continue
    lines.push(`${group.label}:`)
    for (const task of group.tasks) {
      const bits = []
      if (task.due) bits.push(formatDue(task.due, today))
      if (task.assignee) bits.push(task.assignee)
      lines.push(`${task.completed ? '[x]' : '[ ]'} ${task.title}${bits.length ? ` (${bits.join(', ')})` : ''}`)
    }
    lines.push('')
  }
  return lines.join('\n').trim()
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* fall through to the older method */ }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  } catch {
    return false
  }
}

export function downloadJSON(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
