import { useState } from 'react'
import { supabase, supabaseConfigured } from '../supabase'

export function AuthView() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  if (!supabaseConfigured) {
    return (
      <div className="app">
        <main className="content">
          <section className="card">
            <h2 className="card-title">Connect Supabase</h2>
            <p className="muted small">
              Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (see <code>.env.example</code>
              and the README), then rebuild.
            </p>
          </section>
        </main>
      </div>
    )
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    const { data, error } =
      mode === 'signin'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password })
    setBusy(false)
    if (error) setMessage(error.message)
    else if (mode === 'signup' && !data.session) setMessage('Check your email to confirm your account, then sign in.')
  }

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <p className="muted small">Spendwise</p>
          <h1>{mode === 'signin' ? 'Sign in' : 'Create account'}</h1>
        </div>
      </header>
      <main className="content">
        <section className="card">
          <form className="expense-form" onSubmit={submit}>
            <label className="field-label">
              Email
              <input
                className="field"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="field-label">
              Password
              <input
                className="field"
                type="password"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {message && <p className="small neg">{message}</p>}
            <button className="btn primary" type="submit" disabled={busy}>
              {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
            </button>
            <button
              className="btn ghost"
              type="button"
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin')
                setMessage(null)
              }}
            >
              {mode === 'signin' ? 'New here? Create an account' : 'Have an account? Sign in'}
            </button>
          </form>
        </section>
      </main>
    </div>
  )
}
