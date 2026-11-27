import { useCallback, useEffect, useRef, useState } from 'react'
import type { Expense, Settings } from './budget'
import { cloneItems, templateItems, type MonthPlan, type PlanItem, type PlanSection } from './plan'
import { supabase } from './supabase'

// Keys the app used when everything lived in localStorage; only read now, to offer a one-time upload.
const LEGACY_EXPENSES_KEY = 'spendwise.expenses.v1'
const LEGACY_SETTINGS_KEY = 'spendwise.settings.v1'
const LEGACY_PLANS_KEY = 'spendwise.plans.v1'

// Cycle defaults to the 25th: that's when the salary this app tracks against usually lands.
export const DEFAULT_SETTINGS: Settings = { monthlyBudget: 0, cycleStartDay: 25 }

const PLAN_SAVE_DELAY_MS = 600
const CHUNK = 500

export const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`

interface ExpenseRow {
  id: string
  date: string
  amount: number | string
  category: string
  note: string
  created_at: number | string
}

const fromRow = (r: ExpenseRow): Expense => ({
  id: r.id,
  date: r.date,
  amount: Number(r.amount),
  category: r.category,
  note: r.note,
  createdAt: Number(r.created_at),
})

const toRow = (userId: string, e: Expense) => ({
  user_id: userId,
  id: e.id,
  date: e.date,
  amount: e.amount,
  category: e.category,
  note: e.note,
  created_at: e.createdAt,
})

function readLegacy<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

/** Backup-format JSON of data still sitting in this browser from before the Supabase move, or null if none */
export function legacyBackupJson(): string | null {
  const expenses = readLegacy<Expense[]>(LEGACY_EXPENSES_KEY) ?? []
  const plans = readLegacy<MonthPlan[]>(LEGACY_PLANS_KEY) ?? []
  if (expenses.length === 0 && plans.length === 0) return null
  const settings = readLegacy<Settings>(LEGACY_SETTINGS_KEY)
  return JSON.stringify({ version: 1, settings, expenses, plans })
}

export function clearLegacyData() {
  try {
    for (const k of [LEGACY_EXPENSES_KEY, LEGACY_SETTINGS_KEY, LEGACY_PLANS_KEY]) localStorage.removeItem(k)
  } catch {
    // ignore
  }
}

export function useStore(userId: string) {
  const [expenses, setExpensesState] = useState<Expense[]>([])
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS)
  const [plans, setPlansState] = useState<MonthPlan[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Latest values, so handlers can compute the next state synchronously and then write it to the database
  const expensesRef = useRef(expenses)
  const settingsRef = useRef(settings)
  const plansRef = useRef(plans)
  const planTimers = useRef(new Map<string, number>())

  const setExpenses = useCallback((next: Expense[]) => {
    expensesRef.current = next
    setExpensesState(next)
  }, [])
  const setPlans = useCallback((next: MonthPlan[]) => {
    plansRef.current = next
    setPlansState(next)
  }, [])

  const load = useCallback(async () => {
    const [e, s, p] = await Promise.all([
      supabase.from('expenses').select('id,date,amount,category,note,created_at').order('date').limit(100_000),
      supabase.from('settings').select('monthly_budget,cycle_start_day').maybeSingle(),
      supabase.from('plan_months').select('month,items').order('month'),
    ])
    const failure = e.error ?? s.error ?? p.error
    if (failure) {
      setError(failure.message)
      return
    }
    setExpenses((e.data as ExpenseRow[]).map(fromRow))
    if (s.data) {
      settingsRef.current = { monthlyBudget: Number(s.data.monthly_budget), cycleStartDay: s.data.cycle_start_day }
      setSettingsState(settingsRef.current)
    }
    setPlans((p.data ?? []).map((r) => ({ month: r.month as string, items: r.items as PlanItem[] })))
  }, [setExpenses, setPlans])

  useEffect(() => {
    let cancelled = false
    load().then(() => !cancelled && setReady(true))
    return () => {
      cancelled = true
    }
  }, [load, userId])

  /** Awaits a write; on failure surfaces the error and re-syncs from the database so the screen isn't lying */
  const write = useCallback(
    async (op: PromiseLike<{ error: { message: string } | null }>) => {
      const { error: err } = await op
      if (err) {
        setError(err.message)
        load()
      }
    },
    [load],
  )

  // ---- expenses ----

  const addExpense = useCallback(
    (e: Omit<Expense, 'id' | 'createdAt'>) => {
      const full: Expense = { ...e, id: newId(), createdAt: Date.now() }
      setExpenses([...expensesRef.current, full])
      write(supabase.from('expenses').insert(toRow(userId, full)))
    },
    [setExpenses, write, userId],
  )

  const updateExpense = useCallback(
    (id: string, patch: Partial<Omit<Expense, 'id'>>) => {
      setExpenses(expensesRef.current.map((e) => (e.id === id ? { ...e, ...patch } : e)))
      const { createdAt, ...rest } = patch
      write(
        supabase
          .from('expenses')
          .update(createdAt === undefined ? rest : { ...rest, created_at: createdAt })
          .eq('id', id),
      )
    },
    [setExpenses, write],
  )

  const deleteExpense = useCallback(
    (id: string) => {
      setExpenses(expensesRef.current.filter((e) => e.id !== id))
      write(supabase.from('expenses').delete().eq('id', id))
    },
    [setExpenses, write],
  )

  const restoreExpense = useCallback(
    (e: Expense) => {
      if (expensesRef.current.some((x) => x.id === e.id)) return
      setExpenses([...expensesRef.current, e])
      write(supabase.from('expenses').upsert(toRow(userId, e), { onConflict: 'user_id,id' }))
    },
    [setExpenses, write, userId],
  )

  // ---- settings ----

  const setSettings = useCallback(
    (next: Settings) => {
      settingsRef.current = next
      setSettingsState(next)
      write(
        supabase.from('settings').upsert({
          user_id: userId,
          monthly_budget: next.monthlyBudget,
          cycle_start_day: next.cycleStartDay,
          updated_at: new Date().toISOString(),
        }),
      )
    },
    [write, userId],
  )

  // ---- monthly plans (saved a moment after the last edit, so typing doesn't write on every keystroke) ----

  const savePlan = useCallback(
    (month: string) => {
      const timer = planTimers.current.get(month)
      if (timer !== undefined) window.clearTimeout(timer)
      planTimers.current.delete(month)
      const plan = plansRef.current.find((p) => p.month === month)
      if (!plan) return
      write(
        supabase
          .from('plan_months')
          .upsert({ user_id: userId, month, items: plan.items, updated_at: new Date().toISOString() }),
      )
    },
    [write, userId],
  )

  const flushPlans = useCallback(() => {
    for (const month of [...planTimers.current.keys()]) savePlan(month)
  }, [savePlan])

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flushPlans()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flushPlans)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flushPlans)
      flushPlans()
    }
  }, [flushPlans])

  const editPlan = useCallback(
    (month: string, fn: (items: PlanItem[]) => PlanItem[]) => {
      setPlans(plansRef.current.map((p) => (p.month === month ? { ...p, items: fn(p.items) } : p)))
      window.clearTimeout(planTimers.current.get(month))
      planTimers.current.set(month, window.setTimeout(() => savePlan(month), PLAN_SAVE_DELAY_MS))
    },
    [setPlans, savePlan],
  )

  /** Starts a month's plan from the most recent earlier plan, or from the template if there is none */
  const createPlan = useCallback(
    (month: string, from: 'previous' | 'template') => {
      const list = plansRef.current
      if (list.some((p) => p.month === month)) return
      const prev = [...list].filter((p) => p.month < month).sort((a, b) => (a.month < b.month ? 1 : -1))[0]
      const items = from === 'previous' && prev ? cloneItems(prev.items, newId) : templateItems(newId)
      setPlans([...list, { month, items }])
      write(
        supabase.from('plan_months').upsert({ user_id: userId, month, items, updated_at: new Date().toISOString() }),
      )
    },
    [setPlans, write, userId],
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
        const next = items.filter((i) => i.section !== section)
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

  // ---- backup ----

  const exportData = useCallback(
    () => JSON.stringify({ version: 1, settings, expenses, plans }, null, 2),
    [settings, expenses, plans],
  )

  /** Replaces everything in the database with the contents of a backup file. Resolves to the expense count. */
  const importData = useCallback(
    async (json: string) => {
      const data = JSON.parse(json)
      if (!Array.isArray(data?.expenses)) throw new Error('No expenses found in file')
      const valid = (data.expenses as Expense[]).filter(
        (e) => typeof e.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && Number.isFinite(e.amount),
      )
      const validPlans: MonthPlan[] = Array.isArray(data.plans)
        ? (data.plans as MonthPlan[])
            .filter((p) => /^\d{4}-\d{2}$/.test(p?.month) && Array.isArray(p.items))
            .map((p) => ({
              month: p.month,
              items: p.items.filter(
                (i) => typeof i.id === 'string' && ['income', 'fixed', 'invest'].includes(i.section) && Number.isFinite(i.amount),
              ),
            }))
        : []

      const check = (r: { error: { message: string } | null }) => {
        if (r.error) throw new Error(r.error.message)
      }
      check(await supabase.from('expenses').delete().eq('user_id', userId))
      for (let i = 0; i < valid.length; i += CHUNK) {
        check(
          await supabase
            .from('expenses')
            .upsert(valid.slice(i, i + CHUNK).map((e) => toRow(userId, { ...e, note: e.note ?? '', category: e.category ?? 'other', createdAt: e.createdAt ?? Date.now() })), {
              onConflict: 'user_id,id',
            }),
        )
      }
      // Backups made before monthly plans existed have none: keep the plans already stored.
      if (Array.isArray(data.plans)) {
        check(await supabase.from('plan_months').delete().eq('user_id', userId))
        if (validPlans.length)
          check(await supabase.from('plan_months').upsert(validPlans.map((p) => ({ user_id: userId, ...p }))))
      }
      if (data.settings) {
        const merged = { ...DEFAULT_SETTINGS, ...data.settings }
        merged.cycleStartDay = Math.min(31, Math.max(1, Math.round(merged.cycleStartDay) || 1))
        check(
          await supabase.from('settings').upsert({
            user_id: userId,
            monthly_budget: merged.monthlyBudget,
            cycle_start_day: merged.cycleStartDay,
          }),
        )
      }
      await load()
      return valid.length
    },
    [userId, load],
  )

  return {
    ready,
    error,
    clearError: useCallback(() => setError(null), []),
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
