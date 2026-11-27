import { useCallback, useEffect, useState } from 'react'
import type { Expense, Settings } from './budget'
import { cloneItems, templateItems, type MonthPlan, type PlanItem, type PlanSection } from './plan'

const EXPENSES_KEY = 'spendwise.expenses.v1'
const SETTINGS_KEY = 'spendwise.settings.v1'
const PLANS_KEY = 'spendwise.plans.v1'

// Cycle defaults to the 25th: that's when the salary this app tracks against usually lands.
export const DEFAULT_SETTINGS: Settings = { monthlyBudget: 0, cycleStartDay: 25 }

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function usePersistent<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => load(key, fallback))
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // storage full or unavailable; keep working in memory
    }
  }, [key, value])
  return [value, setValue] as const
}

export const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`

export function useStore() {
  const [expenses, setExpenses] = usePersistent<Expense[]>(EXPENSES_KEY, [])
  const [settings, setSettings] = usePersistent<Settings>(SETTINGS_KEY, DEFAULT_SETTINGS)
  const [plans, setPlans] = usePersistent<MonthPlan[]>(PLANS_KEY, [])

  const editPlan = useCallback(
    (month: string, fn: (items: PlanItem[]) => PlanItem[]) =>
      setPlans((list) => list.map((p) => (p.month === month ? { ...p, items: fn(p.items) } : p))),
    [setPlans],
  )

  /** Starts a month's plan from the most recent earlier plan, or from the template if there is none */
  const createPlan = useCallback(
    (month: string, from: 'previous' | 'template') =>
      setPlans((list) => {
        if (list.some((p) => p.month === month)) return list
        const prev = [...list].filter((p) => p.month < month).sort((a, b) => (a.month < b.month ? 1 : -1))[0]
        const items = from === 'previous' && prev ? cloneItems(prev.items, newId) : templateItems(newId)
        return [...list, { month, items }]
      }),
    [setPlans],
  )

  const updatePlanItem = useCallback(
    (month: string, id: string, patch: Partial<Pick<PlanItem, 'label' | 'amount'>>) =>
      editPlan(month, (items) => items.map((i) => (i.id === id ? { ...i, ...patch } : i))),
    [editPlan],
  )

  const addPlanItem = useCallback(
    (month: string, section: PlanSection) =>
      editPlan(month, (items) => {
        // keep the section's rows together: insert after the last row of that section
        const at = items.map((i) => i.section).lastIndexOf(section)
        const next = [...items]
        next.splice(at + 1, 0, { id: newId(), section, label: '', amount: 0 })
        return next
      }),
    [editPlan],
  )

  const deletePlanItem = useCallback(
    (month: string, id: string) => editPlan(month, (items) => items.filter((i) => i.id !== id)),
    [editPlan],
  )

  /** Replaces one section of a month's plan, e.g. to re-copy fixed expenses from last month (or to undo that) */
  const replacePlanSection = useCallback(
    (month: string, section: PlanSection, rows: PlanItem[]) =>
      editPlan(month, (items) => {
        const at = items.findIndex((i) => i.section === section)
        const rest = items.filter((i) => i.section !== section)
        const next = [...rest]
        next.splice(at === -1 ? next.length : at, 0, ...rows)
        return next
      }),
    [editPlan],
  )

  const restorePlanItem = useCallback(
    (month: string, item: PlanItem, index: number) =>
      editPlan(month, (items) => {
        if (items.some((i) => i.id === item.id)) return items
        const next = [...items]
        next.splice(Math.min(index, next.length), 0, item)
        return next
      }),
    [editPlan],
  )

  const addExpense = useCallback(
    (e: Omit<Expense, 'id' | 'createdAt'>) =>
      setExpenses((list) => [...list, { ...e, id: newId(), createdAt: Date.now() }]),
    [setExpenses],
  )

  const updateExpense = useCallback(
    (id: string, patch: Partial<Omit<Expense, 'id'>>) =>
      setExpenses((list) => list.map((e) => (e.id === id ? { ...e, ...patch } : e))),
    [setExpenses],
  )

  const deleteExpense = useCallback(
    (id: string) => setExpenses((list) => list.filter((e) => e.id !== id)),
    [setExpenses],
  )

  const restoreExpense = useCallback(
    (e: Expense) => setExpenses((list) => (list.some((x) => x.id === e.id) ? list : [...list, e])),
    [setExpenses],
  )

  const exportData = useCallback(
    () => JSON.stringify({ version: 1, settings, expenses, plans }, null, 2),
    [settings, expenses, plans],
  )

  const importData = useCallback(
    (json: string) => {
      const data = JSON.parse(json)
      if (!Array.isArray(data?.expenses)) throw new Error('No expenses found in file')
      const valid = (data.expenses as Expense[]).filter(
        (e) => typeof e.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && Number.isFinite(e.amount),
      )
      setExpenses(valid)
      // Backups made before monthly plans existed have none: keep the plans already on this device.
      if (Array.isArray(data.plans)) {
        setPlans(
          (data.plans as MonthPlan[])
            .filter((p) => /^\d{4}-\d{2}$/.test(p?.month) && Array.isArray(p.items))
            .map((p) => ({
              month: p.month,
              items: p.items.filter(
                (i) => typeof i.id === 'string' && ['income', 'fixed', 'invest'].includes(i.section) && Number.isFinite(i.amount),
              ),
            })),
        )
      }
      if (data.settings) {
        const merged = { ...DEFAULT_SETTINGS, ...data.settings }
        merged.cycleStartDay = Math.min(31, Math.max(1, Math.round(merged.cycleStartDay) || 1))
        setSettings(merged)
      }
      return valid.length
    },
    [setExpenses, setSettings, setPlans],
  )

  return {
    expenses,
    settings,
    setSettings,
    addExpense,
    updateExpense,
    deleteExpense,
    restoreExpense,
    plans,
    createPlan,
    updatePlanItem,
    addPlanItem,
    deletePlanItem,
    restorePlanItem,
    replacePlanSection,
    exportData,
    importData,
  }
}

export type Store = ReturnType<typeof useStore>
