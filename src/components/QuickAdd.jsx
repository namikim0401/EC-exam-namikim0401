import { forwardRef, useEffect, useMemo, useState } from 'react'
import Icon from './Icon.jsx'
import { parseQuickAdd } from '../lib/parse.js'
import { formatLong } from '../lib/dates.js'

const DRAFT_KEY = 'daymark.quickadd.draft'

function readDraft() {
  try { return localStorage.getItem(DRAFT_KEY) || '' } catch { return '' }
}

const QuickAdd = forwardRef(function QuickAdd({ today, people, defaults, onAdd }, ref) {
  const [text, setText] = useState(readDraft)
  const [disabled, setDisabled] = useState([])

  // A half-typed task survives a refresh or a closed tab.
  useEffect(() => {
    try {
      if (text) localStorage.setItem(DRAFT_KEY, text)
      else localStorage.removeItem(DRAFT_KEY)
    } catch { /* storage unavailable */ }
  }, [text])

  const parsed = useMemo(() => parseQuickAdd(text, today, { disabled, people }), [text, today, disabled, people])
  const defaultDue = !parsed.due && !disabled.includes('due') && defaults.due ? defaults.due : ''
  const canAdd = parsed.title.length > 0

  function submit(event) {
    event.preventDefault()
    if (!canAdd) return
    onAdd({
      title: parsed.title,
      due: parsed.due || defaultDue,
      priority: parsed.priority || 'medium',
      assignee: parsed.assignee,
      recurrence: parsed.recurrence || 'none',
      followUp: '',
    })
    setText('')
    setDisabled([])
  }

  function change(event) {
    setText(event.target.value)
    if (!event.target.value) setDisabled([])
  }

  return (
    <form className="quick-add" onSubmit={submit}>
      <div className="quick-add-row">
        <Icon name="plus" size={18} className="quick-add-icon" />
        <input
          ref={ref}
          id="quick-add-input"
          value={text}
          onChange={change}
          onKeyDown={(event) => { if (event.key === 'Escape') event.currentTarget.blur() }}
          placeholder="Add a task — try “Send deck to @Sam fri !high”"
          aria-label="Add a task"
          aria-describedby="quick-add-hint"
          autoComplete="off"
          enterKeyHint="done"
        />
        <button type="submit" className="quick-add-submit" disabled={!canAdd}>Add</button>
      </div>
      {(parsed.chips.length > 0 || defaultDue) && text && (
        <div className="quick-add-chips" aria-live="polite">
          {parsed.chips.map((chip) => (
            <span key={chip.type} className={`parse-chip parse-${chip.type}`}>
              {chip.label}
              <button
                type="button"
                onClick={() => setDisabled((list) => [...list, chip.type])}
                aria-label={`Don't treat that as ${chip.type === 'assignee' ? 'a person' : chip.type === 'due' ? 'a date' : chip.type}; keep the words in the title`}
                title="Keep as plain text"
              >
                <Icon name="close" size={11} />
              </button>
            </span>
          ))}
          {defaultDue && (
            <span className="parse-chip parse-default">
              {formatLong(defaultDue)} (this view)
              <button type="button" onClick={() => setDisabled((list) => [...list, 'due'])} aria-label="Add without a date" title="No date">
                <Icon name="close" size={11} />
              </button>
            </span>
          )}
        </div>
      )}
      <p id="quick-add-hint" className="sr-only">
        Type a task and press Enter. You can include a date like tomorrow or friday, a priority like !high, a person like @Maya, or a repeat like every week.
      </p>
    </form>
  )
})

export default QuickAdd
