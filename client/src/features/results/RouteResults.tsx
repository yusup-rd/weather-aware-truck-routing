import { Icon } from '../../components/Icon'
import { dateTime, duration, miles, riskLabel } from '../../lib/format'
import { routeColors } from '../../lib/visuals'
import type {
  AssessmentResponse,
  Risk,
  RouteAssessment,
} from '../../types/assessment'

interface RiskBadgeProps {
  risk: Risk | null
}

const RiskBadge = ({ risk }: RiskBadgeProps) => {
  return (
    <span className={`risk-badge risk-${risk ?? 'unknown'}`}>
      {riskLabel(risk)}
    </span>
  )
}

interface RouteResultsProps {
  result: AssessmentResponse
  selected: RouteAssessment | undefined
  checkpointIndex: number
  refreshFailed: boolean
  onSelectRoute: (id: string) => void
  onSelectCheckpoint: (index: number) => void
}

export const RouteResults = ({
  result,
  selected,
  checkpointIndex,
  refreshFailed,
  onSelectRoute,
  onSelectCheckpoint,
}: RouteResultsProps) => {
  const ordered = result.recommendation.ranked_route_ids.flatMap((id) => {
    const route = result.routes.find((item) => item.route.id === id)
    return route ? [route] : []
  })
  const activeCheckpoint = selected?.checkpoints[checkpointIndex]
  return (
    <section className="flex flex-col gap-4" aria-labelledby="results-title">
      <div className="section-title">
        <div>
          <p className="eyebrow">Assessment</p>
          <h2 id="results-title">Route comparison</h2>
        </div>
        <span className="count-pill">
          {ordered.length} {ordered.length === 1 ? 'route' : 'routes'}
        </span>
      </div>
      <div className="route-card-grid">
        {ordered.map((item, rank) => {
          const index = result.routes.findIndex(
            (route) => route.route.id === item.route.id,
          )
          const recommended =
            result.recommendation.recommended_route_id === item.route.id
          const active = selected?.route.id === item.route.id
          return (
            <button
              key={item.route.id}
              type="button"
              onClick={() => onSelectRoute(item.route.id)}
              aria-pressed={active}
              className={`route-card ${active ? 'route-card-active' : ''}`}
            >
              <span className="route-card-header">
                <span
                  className="route-card-icon"
                  style={{ color: routeColors[index % routeColors.length] }}
                >
                  <Icon name="route" size={18} />
                </span>
                <span className="font-semibold">Route {rank + 1}</span>
                <span className="route-card-selection" aria-hidden="true">
                  {active && <Icon name="check" size={14} />}
                </span>
              </span>
              <span className="route-card-trip">
                <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <strong className="route-card-duration">
                    {duration(item.route.duration_seconds)}
                  </strong>
                  <span className="text-sm text-muted">
                    {miles(item.route.distance_miles)}
                  </span>
                </span>
                <span className="flex items-center gap-1.5 text-sm text-muted">
                  <Icon name="clock" size={15} className="shrink-0" />
                  <span>ETA {dateTime(item.estimated_arrival_at)}</span>
                </span>
              </span>
              <span className="route-metrics">
                <span>
                  <small>Severe</small>
                  <strong>{miles(item.summary.miles_by_risk.severe)}</strong>
                </span>
                <span>
                  <small>High</small>
                  <strong>{miles(item.summary.miles_by_risk.high)}</strong>
                </span>
                <span>
                  <small>Avg. risk</small>
                  <strong>
                    {item.summary.average_risk?.toFixed(1) ?? 'Unknown'}
                  </strong>
                </span>
              </span>
              {(recommended ||
                item.summary.avoid ||
                !item.summary.complete) && (
                <span className="route-card-status">
                  {item.summary.avoid && (
                    <span className="route-status-warning">
                      <Icon name="alert" size={15} /> No Travel coverage
                    </span>
                  )}
                  {!item.summary.complete && (
                    <span className="route-status-incomplete">
                      <Icon name="cloud" size={15} /> Forecast incomplete
                    </span>
                  )}
                  {recommended && (
                    <span className="recommended-label">
                      {refreshFailed ? 'Previously recommended' : 'Recommended'}
                    </span>
                  )}
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div className="notice">
        <Icon name="compass" size={21} className="shrink-0" />
        <div>
          <strong>
            {refreshFailed ? 'Previous recommendation' : 'Recommendation'}
          </strong>
          <p>{result.recommendation.reason}</p>
        </div>
      </div>
      {result.limitations.length > 0 && (
        <details className="limitations">
          <summary>Assessment notes</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {result.limitations.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </details>
      )}
      {selected && (
        <section
          className="panel checkpoint-panel"
          aria-labelledby="checkpoint-title"
        >
          <div className="section-title">
            <div>
              <p className="eyebrow">Arrival forecast</p>
              <h2 id="checkpoint-title">Route checkpoints</h2>
            </div>
            <span className="count-pill">
              {selected.checkpoints.length} points
            </span>
          </div>
          <p className="mt-2 text-sm text-muted">
            Weather at each estimated arrival time. Select a row to highlight it
            on the map.
          </p>
          <div className="checkpoint-table">
            <table>
              <thead>
                <tr>
                  <th>Distance</th>
                  <th>Est. arrival</th>
                  <th>Wind</th>
                  <th>Rain</th>
                  <th>Snow</th>
                  <th>Risk</th>
                </tr>
              </thead>
              <tbody>
                {selected.checkpoints.map(
                  ({ checkpoint, arrival_weather }, index) => {
                    const sample = arrival_weather.sample
                    return (
                      <tr
                        key={index}
                        className={
                          checkpointIndex === index ? 'checkpoint-active' : ''
                        }
                      >
                        <td>
                          <button
                            type="button"
                            aria-pressed={checkpointIndex === index}
                            onClick={() => onSelectCheckpoint(index)}
                            className="checkpoint-button"
                          >
                            {miles(checkpoint.distance_miles)}
                          </button>
                        </td>
                        <td>{dateTime(checkpoint.estimated_arrival_at)}</td>
                        <td>
                          {sample?.wind_mph == null
                            ? '—'
                            : `${sample.wind_mph.toFixed(1)} mph`}
                        </td>
                        <td>
                          {sample?.rain_in_per_hour == null
                            ? '—'
                            : `${sample.rain_in_per_hour.toFixed(2)} in/h`}
                        </td>
                        <td>
                          {sample?.snow_in_per_hour == null
                            ? '—'
                            : `${sample.snow_in_per_hour.toFixed(2)} in/h`}
                        </td>
                        <td>
                          <RiskBadge risk={arrival_weather.risk.overall} />
                        </td>
                      </tr>
                    )
                  },
                )}
              </tbody>
            </table>
          </div>
          {activeCheckpoint && (
            <div className="checkpoint-detail">
              <strong>Selected checkpoint</strong>
              <p className="field-hint">
                {activeCheckpoint.arrival_weather.sample
                  ? `Forecast valid ${dateTime(activeCheckpoint.arrival_weather.sample.valid_at)}`
                  : 'Forecast unavailable for this checkpoint.'}
                {activeCheckpoint.forecast_source &&
                  ` · ${activeCheckpoint.forecast_source}`}
              </p>
              <div className="flex flex-wrap gap-3">
                {(['wind', 'rain', 'snow'] as const).map((condition) => (
                  <span
                    key={condition}
                    className="flex items-center gap-1 text-sm capitalize"
                  >
                    {condition}{' '}
                    <RiskBadge
                      risk={activeCheckpoint.arrival_weather.risk[condition]}
                    />
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </section>
  )
}
