export function SetupView() {
  return (
    <div className="app">
      <main className="content">
        <section className="card">
          <h2 className="card-title">Connect Supabase</h2>
          <p className="muted small">
            Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (see <code>.env.example</code>{' '}
            and the README), then rebuild.
          </p>
        </section>
      </main>
    </div>
  )
}
