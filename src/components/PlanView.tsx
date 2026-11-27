import { useEffect, useMemo, useState } from 'react'
import { cycleFor, round2 } from '../budget'
import { cycleLabel, money } from '../format'
import { cloneItems, cycleForPlanMonth, PLAN_SECTIONS, planMonthOf, planTotals, shiftMonth, type PlanItem } from '../plan'
import { newId, type Store } from '../store'

interface Props {
  store: Store
  today: Date
  notify: (message: string, undo?: () => void) => void
}

/** Number field that lets you type freely ("1.", "") and commits valid numbers as you go */
function AmountInput({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  const [text, setText] = useState(value ? String(value) : '')
  // Follow outside changes (e.g. undo) without fighting what's being typed
  useEffect(() => {
    setText((t) => (Number(t) === value ? t : value ? String(value) : ''))
  }, [value])
  return (
    <input
      className="field plan-amount"
      type="text"
      inputMode="decimal"
      placeholder="0"
      value={text}
      aria-label={label}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const t = e.target.value.replace(/,/g, '')
        if (t !== '' && !/^\d*\.?\d{0,2}$/.test(t)) return
        setText(t)
        onChange(t === '' ? 0 : Number(t))
      }}
    />
  )
}

export function PlanView({ store, today, notify }: Props) {
  const { plans, settings } = store
  const currentMonth = useMemo(() => planMonthOf(cycleFor(today, settings.cycleStartDay)), [today, settings.cycleStartDay])
  const [month, setMonth] = useState(currentMonth)
  // set when the user taps "+ Add" so the freshly created blank row grabs focus
  const [focusBlank, setFocusBlank] = useState(false)
  useEffect(() => setMonth(currentMonth), [settings.cycleStartDay]) // eslint-disable-line react-hooks/exhaustive-deps

  const cycle = useMemo(() => cycleForPlanMonth(month, settings.cycleStartDay), [month, settings.cycleStartDay])
  const plan = plans.find((p) => p.month === month)
  const totals = useMemo(() => planTotals(plan?.items ?? []), [plan])
  const earlier = plans.filter((p) => p.month < month).sort((a, b) => (a.month < b.month ? 1 : -1))[0]
  const hasEarlier = !!earlier
  const earlierName = earlier
    ? cycleForPlanMonth(earlier.month, settings.cycleStartDay).start.toLocaleDateString(undefined, { month: 'long' })
    : ''

  const totalDays = Math.round((cycle.end.getTime() - cycle.start.getTime()) / 86_400_000) + 1
  const daily = round2(Math.max(0, totals.remaining) / totalDays)
  const next = shiftMonth(month, 1)
  // allow planning one month ahead of the current cycle
  const canGoNext = next <= shiftMonth(currentMonth, 1)
  const label = cycleLabel(cycle, settings.cycleStartDay)
  // A plain month label is enough context; for custom cycles show which month the plan is keyed to
  const heading = settings.cycleStartDay === 1 ? label : new Date(cycle.start).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const sub = settings.cycleStartDay === 1 ? null : label

  const nav = (
    <section className="card month-nav">
      <button className="btn ghost icon" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">
        ‹
      </button>
      <div className="month-nav-center">
        <h2>{heading}</h2>
        {sub && <span className="muted small">{sub}</span>}
      </div>
      <button className="btn ghost icon" onClick={() => setMonth(next)} disabled={!canGoNext} aria-label="Next month">
        ›
      </button>
    </section>
  )

  if (!plan) {
    return (
      <>
        {nav}
        <section className="card empty-budget">
          <h2>No plan for {heading} yet</h2>
          <p className="muted">
            Record your income, fixed expenses and what you put aside.
            {hasEarlier && ' Copying keeps last month\'s fixed expenses and investments to edit, with income left blank.'}
          </p>
          {hasEarlier && (
            <button className="btn primary" onClick={() => store.createPlan(month, 'previous')}>
              Copy fixed expenses from {earlierName}
            </button>
          )}
          <button
            className={`btn ${hasEarlier ? 'secondary' : 'primary'}`}
            onClick={() => store.createPlan(month, 'template')}
          >
            Start from template
          </button>
        </section>
      </>
    )
  }

  const overspent = totals.remaining < 0
  const setBudgetTo = totals.remaining

  return (
    <>
      {nav}

      <section className="card hero">
        <dl className="plan-summary">
          <div>
            <dt>Investable amount</dt>
            <dd className={totals.investable < 0 ? 'neg' : ''}>{money(totals.investable)}</dd>
          </div>
          <div>
            <dt>{overspent ? 'Over by' : 'Remaining'}</dt>
            <dd className={overspent ? 'neg' : ''}>{money(Math.abs(totals.remaining))}</dd>
          </div>
          <div>
            <dt>Daily budget</dt>
            <dd>{money(daily)}</dd>
          </div>
        </dl>
        <p className="small plan-footnote">
          Income {money(totals.income)} − fixed {money(totals.fixed)} − invested {money(totals.invested)}, over{' '}
          {totalDays} days.
        </p>
        {setBudgetTo > 0 && setBudgetTo !== settings.monthlyBudget && (
          <button
            className="btn secondary"
            onClick={() => {
              store.setSettings({ ...settings, monthlyBudget: setBudgetTo })
              notify(`Cycle budget set to ${money(setBudgetTo)}`)
            }}
          >
            Use remaining as my cycle budget
          </button>
        )}
      </section>

      {PLAN_SECTIONS.map((s) => {
        const rows = plan.items.filter((i) => i.section === s.id)
        const sectionTotal = totals[s.id === 'income' ? 'income' : s.id === 'fixed' ? 'fixed' : 'invested']
        return (
          <section className="card" key={s.id}>
            <div className="card-title-row">
              <h2 className="card-title">{s.title}</h2>
              <span className="total">{money(sectionTotal)}</span>
            </div>
            <ul className="plan-list">
              {rows.map((item) => (
                <PlanRow
                  key={item.id}
                  item={item}
                  autoFocus={focusBlank && item.label === ''}
                  onLabel={(l) => store.updatePlanItem(month, item.id, { label: l })}
                  onAmount={(a) => store.updatePlanItem(month, item.id, { amount: a })}
                  onDelete={() => {
                    const index = plan.items.findIndex((i) => i.id === item.id)
                    store.deletePlanItem(month, item.id)
                    notify(`Removed ${item.label || 'item'}`, () => store.restorePlanItem(month, item, index))
                  }}
                />
              ))}
            </ul>
            {s.id === 'fixed' && earlier && (
              <button
                className="btn ghost small plan-add"
                onClick={() => {
                  const before = plan.items.filter((i) => i.section === 'fixed')
                  const copied = cloneItems(earlier.items, newId).filter((i) => i.section === 'fixed')
                  if (before.some((i) => i.amount !== 0) && !confirm(`Replace this month's fixed expenses with ${earlierName}'s?`)) return
                  store.replacePlanSection(month, 'fixed', copied)
                  notify(`Copied fixed expenses from ${earlierName}`, () => store.replacePlanSection(month, 'fixed', before))
                }}
              >
                Copy from {earlierName}
              </button>
            )}
            <button className="btn ghost small plan-add" onClick={() => {
                setFocusBlank(true)
                store.addPlanItem(month, s.id)
              }}>
              + Add {s.id === 'income' ? 'income' : s.id === 'fixed' ? 'expense' : 'investment'}
            </button>
          </section>
        )
      })}
    </>
  )
}

function PlanRow({
  item,
  autoFocus,
  onLabel,
  onAmount,
  onDelete,
}: {
  item: PlanItem
  autoFocus: boolean
  onLabel: (label: string) => void
  onAmount: (amount: number) => void
  onDelete: () => void
}) {
  return (
    <li className="plan-row">
      <input
        className="field plan-label"
        value={item.label}
        placeholder="Name"
        autoFocus={autoFocus}
        aria-label="Item name"
        onChange={(e) => onLabel(e.target.value)}
      />
      <AmountInput value={item.amount} onChange={onAmount} label={`${item.label || 'Item'} amount`} />
      <button className="btn ghost icon" onClick={onDelete} aria-label={`Remove ${item.label || 'item'}`}>
        ×
      </button>
    </li>
  )
}
