// All dates are stored as local calendar days ("YYYY-MM-DD") so a task due
// "Friday" stays due Friday no matter the time zone or time of day.

const pad = (n) => String(n).padStart(2, '0')

export function toISO(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d, 12)
}

export function isISODate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  return toISO(parseISO(value)) === value
}

export function todayISO() {
  return toISO(new Date())
}

export function addDays(iso, days) {
  const date = parseISO(iso)
  date.setDate(date.getDate() + days)
  return toISO(date)
}

// Adds months while keeping the intended day of month: Jan 31 -> Feb 28 -> Mar 31.
export function addMonths(iso, months, anchorDay) {
  const date = parseISO(iso)
  const day = anchorDay || date.getDate()
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1, 12)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(day, lastDay))
  return toISO(target)
}

export function diffDays(fromISO, toISOValue) {
  const a = parseISO(fromISO)
  const b = parseISO(toISOValue)
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000)
}

export function weekday(iso) {
  return parseISO(iso).getDay()
}

// The next given weekday strictly after `iso` (0 = Sunday).
export function nextWeekdayAfter(iso, day) {
  const current = weekday(iso)
  const delta = ((day - current + 7) % 7) || 7
  return addDays(iso, delta)
}

export function nextMonday(iso) {
  return nextWeekdayAfter(iso, 1)
}

export const RECURRENCE_LABELS = {
  none: 'Does not repeat',
  daily: 'Every day',
  weekdays: 'Every weekday',
  weekly: 'Every week',
  monthly: 'Every month',
}

export const RECURRENCE_SHORT = {
  daily: 'Daily',
  weekdays: 'Weekdays',
  weekly: 'Weekly',
  monthly: 'Monthly',
}

function stepOnce(iso, rule, anchorDay) {
  if (rule === 'daily') return addDays(iso, 1)
  if (rule === 'weekly') return addDays(iso, 7)
  if (rule === 'monthly') return addMonths(iso, 1, anchorDay)
  if (rule === 'weekdays') {
    let next = addDays(iso, 1)
    while (weekday(next) === 0 || weekday(next) === 6) next = addDays(next, 1)
    return next
  }
  return iso
}

// The next due date for a repeating task, always after today, so finishing
// a daily task that slipped a week does not leave seven copies behind.
export function nextOccurrence(due, rule, today, anchorDay) {
  if (!rule || rule === 'none') return ''
  let next = stepOnce(due || today, rule, anchorDay)
  let guard = 0
  while (next <= today && guard < 1000) {
    next = stepOnce(next, rule, anchorDay)
    guard += 1
  }
  return next
}

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short' })
const monthDayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const fullFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
const longFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

// Compact label for a due date, relative to today.
export function formatDue(iso, today) {
  if (!iso) return ''
  const diff = diffDays(today, iso)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  if (diff < -1) return `${-diff} days late`
  if (diff < 7) return dayFormat.format(parseISO(iso))
  if (iso.slice(0, 4) !== today.slice(0, 4)) return fullFormat.format(parseISO(iso))
  return monthDayFormat.format(parseISO(iso))
}

export function formatLong(iso) {
  if (!iso) return ''
  return longFormat.format(parseISO(iso))
}

export function relativeTime(ms, now = Date.now()) {
  if (!ms) return 'never'
  const minutes = Math.round((now - ms) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hr ago`
  const days = Math.round(hours / 24)
  if (days === 1) return 'yesterday'
  if (days < 30) return `${days} days ago`
  return monthDayFormat.format(new Date(ms))
}
