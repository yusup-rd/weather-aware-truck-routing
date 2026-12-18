import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Icon } from './components/Icon'
import { TripForm } from './features/trip/TripForm'
import { RouteResults } from './features/results/RouteResults'
import { fetchAssessment } from './lib/api'
import { dateTime } from './lib/format'
import { useWorkspace } from './stores/workspace'
import type { AssessmentRequest } from './types/assessment'

const RouteMap = lazy(() =>
  import('./features/map/RouteMap').then((module) => ({
    default: module.RouteMap,
  })),
)

const App = () => {
  const [submitted, setSubmitted] = useState<AssessmentRequest | null>(null)
  const {
    selectedRouteId,
    selectedCheckpoint,
    forecastHour,
    selectRoute,
    selectCheckpoint,
    setForecastHour,
    reset,
  } = useWorkspace()
  const assessment = useQuery({
    queryKey: ['assessment', submitted],
    queryFn: ({ signal }) => {
      if (!submitted) throw new Error('Enter trip details first.')
      return fetchAssessment(submitted, signal)
    },
    enabled: submitted !== null,
    retry: false,
    staleTime: 60_000,
  })
  const result = assessment.data
  const selectedId =
    selectedRouteId ??
    result?.recommendation.recommended_route_id ??
    result?.recommendation.ranked_route_ids[0] ??
    null
  const selected = result?.routes.find((item) => item.route.id === selectedId)
  const pending = submitted !== null && assessment.isFetching
  const forecastTime = submitted
    ? new Date(
        new Date(submitted.departure_at).getTime() + forecastHour * 3_600_000,
      ).toISOString()
    : null

  const submit = (request: AssessmentRequest) => {
    reset()
    if (JSON.stringify(request) === JSON.stringify(submitted))
      void assessment.refetch()
    else setSubmitted(request)
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand" aria-label="WATR, Weather Aware Truck Routing">
            <span className="brand-mark">
              <svg
                width="30"
                height="30"
                viewBox="0 0 32 32"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4 8l5.5 16 6.5-12 6.5 12L28 8"
                  stroke="currentColor"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M16 5v3"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span className="brand-name">WATR</span>
            <span className="brand-divider" />
            <span className="brand-description">
              Weather Aware Truck Routing
            </span>
          </div>
          <div className="workspace-pill">
            <Icon name="route" size={16} /> Route planner
          </div>
        </div>
      </header>

      <main className="main-content">
        <h1 className="sr-only">Weather-aware truck routing</h1>
        <div className="workspace-grid">
          <aside>
            <TripForm onSubmit={submit} pending={pending} />
          </aside>
          <div className="workspace-main">
            <section className="panel map-panel" aria-labelledby="map-title">
              <div className="map-heading">
                <div className="panel-heading">
                  <div className="heading-icon">
                    <Icon name="layers" size={21} />
                  </div>
                  <div>
                    <p className="eyebrow">Geographic view</p>
                    <h2 id="map-title">Route map</h2>
                  </div>
                </div>
                <span className="count-pill">
                  {result ? `${result.routes.length} routes` : 'Map overview'}
                </span>
              </div>
              <div className="map-frame">
                <Suspense
                  fallback={
                    <div className="map-canvas map-status">Loading map…</div>
                  }
                >
                  <RouteMap
                    routes={result?.routes ?? []}
                    selectedId={selectedId}
                    checkpointIndex={selectedCheckpoint}
                    hour={forecastHour}
                    onSelectRoute={selectRoute}
                    onSelectCheckpoint={selectCheckpoint}
                  />
                </Suspense>
                {!result && (
                  <div className="map-intro">
                    <span className="map-intro-icon">
                      <Icon name="compass" size={21} />
                    </span>
                    <div>
                      <strong>Plan a trip to see routes</strong>
                      <p>
                        Enter your trip details to assess weather along the way.
                      </p>
                    </div>
                  </div>
                )}
              </div>
              <div className="forecast-controls">
                <div className="forecast-heading">
                  <div className="flex items-center gap-2">
                    <Icon name="layers" size={19} className="text-steel" />
                    <h3>Weather heatmap</h3>
                  </div>
                  <span className="count-pill">
                    {result ? `+ ${forecastHour}h` : '0–48h'}
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="48"
                  step="1"
                  value={forecastHour}
                  disabled={!result}
                  aria-label="Forecast hour after departure"
                  aria-valuetext={
                    forecastTime ? dateTime(forecastTime) : 'No trip selected'
                  }
                  onChange={(event) =>
                    setForecastHour(Number(event.target.value))
                  }
                  className="forecast-slider"
                />
                <div className="slider-ticks">
                  <span>Departure</span>
                  <span>+24h</span>
                  <span>+48h</span>
                </div>
                <div className="heat-legend">
                  <span>Lower risk</span>
                  <span className="heat-gradient" />
                  <span>Higher risk</span>
                </div>
                <p className="field-hint">
                  {forecastTime && result
                    ? `Selected route · ${dateTime(forecastTime)}`
                    : 'Available after a route assessment.'}
                </p>
              </div>
            </section>
          </div>
        </div>
        <div className="assessment-section">
          {assessment.isError && submitted && (
            <div className="error-notice" role="alert">
              <Icon name="alert" size={21} className="shrink-0" />
              <div>
                <strong>Assessment unavailable</strong>
                <p>{assessment.error.message}</p>
              </div>
              <button type="button" onClick={() => void assessment.refetch()}>
                Retry
              </button>
            </div>
          )}
          {result && (
            <RouteResults
              result={result}
              selected={selected}
              checkpointIndex={selectedCheckpoint}
              onSelectRoute={selectRoute}
              onSelectCheckpoint={selectCheckpoint}
            />
          )}
        </div>
      </main>
    </div>
  )
}

export default App
