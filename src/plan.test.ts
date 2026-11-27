import { describe, expect, it } from 'vitest'
import { toISODate } from './budget'
import { cycleForPlanMonth, planTotals, shiftMonth, type PlanItem } from './plan'

const item = (section: PlanItem['section'], amount: number): PlanItem => ({
  id: `${section}${amount}`,
  section,
  label: 'x',
  amount,
})

describe('planTotals', () => {
  it('reproduces the spreadsheet maths (Oct column)', () => {
    const t = planTotals([
      item('income', 120670),
      ...[16000, 19000, 2500, 2000, 800, 7000, 12000, 5000, 2500, 12000].map((a) => item('fixed', a)),
      item('invest', 5000),
      item('invest', 5000),
    ])
    expect(t.investable).toBe(41870)
    expect(t.remaining).toBe(31870)
  })

  it('handles an empty plan', () => {
    expect(planTotals([])).toEqual({ income: 0, fixed: 0, investable: 0, invested: 0, remaining: 0 })
  })

  it('goes negative when outgoings exceed income', () => {
    expect(planTotals([item('income', 100), item('fixed', 150)]).remaining).toBe(-50)
  })
})

describe('plan months', () => {
  it('maps a month to the cycle that starts in it', () => {
    const c = cycleForPlanMonth('2026-10', 25)
    expect(toISODate(c.start)).toBe('2026-10-25')
    expect(toISODate(c.end)).toBe('2026-11-24')
  })

  it('clamps the start day in short months', () => {
    expect(toISODate(cycleForPlanMonth('2027-02', 31).start)).toBe('2027-02-28')
  })

  it('shifts across year boundaries', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
  })
})

describe('cloneItems', () => {
  it('keeps fixed and investment amounts, blanks income, and issues new ids', async () => {
    const { cloneItems } = await import('./plan')
    let n = 0
    const out = cloneItems([item('income', 100), item('fixed', 50), item('invest', 20)], () => `new${++n}`)
    expect(out.map((i) => i.amount)).toEqual([0, 50, 20])
    expect(out.map((i) => i.id)).toEqual(['new1', 'new2', 'new3'])
  })
})
