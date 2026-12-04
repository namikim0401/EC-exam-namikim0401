import { addDays, addMonths, isISODate, nextMonday, nextWeekdayAfter, toISO, parseISO, formatLong, RECURRENCE_SHORT } from './dates.js'

// Quick add understands a few plain-English tokens and shows each one it
// picked up as a chip, so nothing happens silently. Any chip can be dismissed,
// which puts the words back into the title.

const WEEKDAYS = {
  sunday: 0, sun: 0,
  monday: 1, mon: 1,
  tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
}

const MONTHS = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8,
  september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
}

const WEEKDAY_WORDS = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join('|')
const MONTH_WORDS = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|')

const PRIORITY_WORDS = {
  high: 'high', h: 'high', 1: 'high', urgent: 'high',
  medium: 'medium', med: 'medium', m: 'medium', 2: 'medium',
  low: 'low', l: 'low', 3: 'low',
}

// Month + day with no year: the next time that date comes around.
function upcomingDate(month, day, today) {
  const year = Number(today.slice(0, 4))
  let date = new Date(year, month, day, 12)
  if (date.getMonth() !== month) return ''
  if (toISO(date) < today) date = new Date(year + 1, month, day, 12)
  return toISO(date)
}

const DATE_RULES = [
  { re: /\b(?:(?:due|by|on)\s+)?(today|tonight|tod)\b/i, get: (m, t) => t },
  { re: /\b(?:(?:due|by|on)\s+)?(tomorrow|tmrw|tmr)\b/i, get: (m, t) => addDays(t, 1) },
  { re: /\bnext\s+week\b/i, get: (m, t) => nextMonday(t) },
  { re: /\bnext\s+month\b/i, get: (m, t) => addMonths(t, 1) },
  {
    re: /\bin\s+(\d{1,3})\s+(days?|weeks?|months?)\b/i,
    get: (m, t) => {
      const n = Number(m[1])
      const unit = m[2].toLowerCase()
      if (unit.startsWith('day')) return addDays(t, n)
      if (unit.startsWith('week')) return addDays(t, n * 7)
      return addMonths(t, n)
    },
  },
  {
    re: new RegExp(`\\b(?:(?:due|by|on)\\s+)?(next\\s+)?(${WEEKDAY_WORDS})\\b`, 'i'),
    get: (m, t) => {
      const day = WEEKDAYS[m[2].toLowerCase()]
      // "next fri" means the Friday of next week (weeks start Monday).
      if (m[1]) return addDays(nextMonday(t), (day + 6) % 7)
      return nextWeekdayAfter(t, day)
    },
  },
  {
    re: new RegExp(`\\b(?:(?:due|by|on)\\s+)?(${MONTH_WORDS})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'),
    get: (m, t) => upcomingDate(MONTHS[m[1].toLowerCase()], Number(m[2]), t),
  },
  {
    re: /\b(?:(?:due|by|on)\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/,
    get: (m, t) => {
      const month = Number(m[1]) - 1
      const day = Number(m[2])
      if (m[3]) {
        const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
        const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
        return isISODate(iso) ? iso : ''
      }
      return upcomingDate(month, day, t)
    },
  },
]

const RECURRENCE_RE = new RegExp(
  `\\b(?:every\\s+(day|weekday|week|month|${WEEKDAY_WORDS})|(daily|weekly|monthly)|(?:on\\s+)?(weekdays))\\b`,
  'i',
)

function cut(text, match) {
  return `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`
}

function matchPerson(name, people) {
  const lower = name.toLowerCase()
  const known = people.find((person) => person.toLowerCase() === lower)
  if (known) return known
  return name.charAt(0).toUpperCase() + name.slice(1)
}

export function parseQuickAdd(input, today, { disabled = [], people = [] } = {}) {
  let text = ` ${input} `
  const result = { title: '', due: '', priority: '', assignee: '', recurrence: '', chips: [] }
  const off = new Set(disabled)

  if (!off.has('recurrence')) {
    const match = text.match(RECURRENCE_RE)
    if (match) {
      const word = (match[1] || match[2] || match[3]).toLowerCase()
      let rule = { day: 'daily', daily: 'daily', weekday: 'weekdays', weekdays: 'weekdays', week: 'weekly', weekly: 'weekly', month: 'monthly', monthly: 'monthly' }[word]
      if (!rule && word in WEEKDAYS) {
        rule = 'weekly'
        if (!off.has('due')) result.due = parseISO(today).getDay() === WEEKDAYS[word] ? today : nextWeekdayAfter(today, WEEKDAYS[word])
      }
      result.recurrence = rule
      text = cut(text, match)
      result.chips.push({ type: 'recurrence', label: RECURRENCE_SHORT[rule] })
    }
  }

  if (!off.has('due')) {
    for (const rule of DATE_RULES) {
      const match = text.match(rule.re)
      if (!match) continue
      const due = rule.get(match, today)
      if (!due) continue
      result.due = due
      text = cut(text, match)
      break
    }
    // A repeating task needs a first date; start today (or the next weekday).
    if (!result.due && result.recurrence) {
      const day = parseISO(today).getDay()
      result.due = result.recurrence === 'weekdays' && (day === 0 || day === 6) ? nextWeekdayAfter(today, 1) : today
    }
    if (result.due) result.chips.push({ type: 'due', label: formatLong(result.due) })
  }

  if (!off.has('priority')) {
    const match = text.match(/(^|\s)!(high|urgent|medium|med|low|h|m|l|1|2|3)(?=\s|$)/i)
    if (match) {
      result.priority = PRIORITY_WORDS[match[2].toLowerCase()]
      text = cut(text, match)
      result.chips.push({ type: 'priority', label: `${result.priority[0].toUpperCase()}${result.priority.slice(1)} priority` })
    }
  }

  if (!off.has('assignee')) {
    const match = text.match(/(^|\s)@([\p{L}\p{N}][\p{L}\p{N}._'-]*)/u)
    if (match) {
      result.assignee = matchPerson(match[2].replace(/[.'-]+$/, ''), people)
      text = cut(text, match)
      result.chips.push({ type: 'assignee', label: `Waiting on ${result.assignee}` })
    }
  }

  result.title = text.replace(/\s+/g, ' ').trim()
  return result
}
