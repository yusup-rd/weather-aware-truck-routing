const App = () => {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col px-5 py-8 sm:px-8">
      <header className="border-b border-slate-200 pb-6">
        <p className="text-sm font-semibold tracking-wide text-teal-800">
          ROUTE WEATHER ASSESSMENT
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
          Weather-aware truck routing
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-7 text-slate-600">
          Compare truck routes using forecast conditions at estimated arrival times.
        </p>
      </header>

      <section
        aria-labelledby="workspace-title"
        className="mt-8 flex min-h-80 flex-1 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"
      >
        <div>
          <h2 id="workspace-title" className="text-lg font-semibold text-slate-900">
            Route assessment workspace
          </h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-slate-600">
            The trip form and route map will be added in the next implementation step.
          </p>
        </div>
      </section>
    </main>
  )
}

export default App
