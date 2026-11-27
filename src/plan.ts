import { cycleFor, round2, type Cycle } from './budget'

export type PlanSection = 'income' | 'fixed' | 'invest'

export const PLAN_SECTIONS: { id: PlanSection; title: string; hint: string }[] = [
  { id: 'income', title: 'Income', hint: 'Salary and anything else that comes in this month' },
  { id: 'fixed', title: 'Fixed expenses', hint: 'Rent, bills, allowances and other regular outgoings' },
  { id: 'invest', title: 'Investments & savings', hint: 'What you set aside from the investable amount' },
]

export interface PlanItem {
  id: string
  section: PlanSection
  label: string
  amount: number
}

export interface MonthPlan {
  /** Month the cycle starts in, YYYY-MM (e.g. salary landing on 25 Oct -> "2026-10") */
  month: string
  items: PlanItem[]
}

/** Line items a fresh plan starts with, mirroring the spreadsheet this replaces */
export const TEMPLATE: { section: PlanSection; label: string }[] = [
  { section: 'income', label: 'Salary' },
  { section: 'income', label: 'Interest income' },
  ...['Rent 1', 'Rent 2', 'Service charge', 'Maid', 'Internet bill', 'Abbu', 'Ammu', 'Musarrat', 'Claude', 'Weekends', 'Credit card'].map(
    (label) => ({ section: 'fixed' as const, label }),
  ),
  ...['Denmohor', 'iFarmer', 'Stock market', 'Fixed deposit', 'Bank', 'GoldKinen', 'bKash DPS'].map((label) => ({
    section: 'invest' as const,
    label,
  })),
]

export interface PlanTotals {
  income: number
  fixed: number
  /** Income minus fixed expenses */
  investable: number
  invested: number
  /** Investable minus investments: what is left to spend freely this cycle */
  remaining: number
}

export function planTotals(items: PlanItem[]): PlanTotals {
  const total = (s: PlanSection) => round2(items.filter((i) => i.section === s).reduce((t, i) => t + i.amount, 0))
  const income = total('income')
  const fixed = total('fixed')
  const invested = total('invest')
  const investable = round2(income - fixed)
  return { income, fixed, investable, invested, remaining: round2(investable - invested) }
}

const pad = (n: number) => String(n).padStart(2, '0')

export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

/** The plan month a budget cycle belongs to: the month it starts in */
export function planMonthOf(cycle: Cycle): string {
  return cycle.key.slice(0, 7)
}

/** The budget cycle a plan month refers to, under the configured start day */
export function cycleForPlanMonth(month: string, startDay: number): Cycle {
  const [y, m] = month.split('-').map(Number)
  const lastDay = new Date(y, m, 0).getDate()
  return cycleFor(new Date(y, m - 1, Math.min(startDay, lastDay)), startDay)
}

/** Previous (-1) or next (+1) plan month */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  return monthKey(new Date(y, m - 1 + delta, 1))
}

/** Copies a plan's line items (with fresh ids) so a new month starts from the last one: fixed expenses and
 * investments keep their amounts, income rows are kept blank. */
export function cloneItems(items: PlanItem[], newId: () => string): PlanItem[] {
  // Income varies month to month (salary, bonuses), so keep its rows but not its amounts
  return items.map((i) => ({ ...i, id: newId(), amount: i.section === 'income' ? 0 : i.amount }))
}

export function templateItems(newId: () => string): PlanItem[] {
  return TEMPLATE.map((t) => ({ ...t, id: newId(), amount: 0 }))
}
