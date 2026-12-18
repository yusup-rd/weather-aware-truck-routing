import { useState } from 'react'
import type { FormEvent } from 'react'
import { Icon } from '../../components/Icon'
import { localDateInput } from '../../lib/format'
import type {
  AssessmentRequest,
  CheckpointInterval,
  Place,
} from '../../types/assessment'
import { PlaceField } from './PlaceField'

interface TripFormProps {
  onSubmit: (request: AssessmentRequest) => void
  pending: boolean
}

export const TripForm = ({ onSubmit, pending }: TripFormProps) => {
  const [origin, setOrigin] = useState<Place | null>(null)
  const [destination, setDestination] = useState<Place | null>(null)
  const [departure, setDeparture] = useState(() => localDateInput(new Date()))
  const [weight, setWeight] = useState('35000')
  const [interval, setInterval] = useState<CheckpointInterval>(25)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [originResolving, setOriginResolving] = useState(false)
  const [destinationResolving, setDestinationResolving] = useState(false)
  const resolving = originResolving || destinationResolving
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending || resolving) return
    const next: Record<string, string> = {}
    const date = new Date(departure)
    const load = Number(weight)
    if (!origin) next.origin = 'Select an origin from the search results.'
    if (!destination)
      next.destination = 'Select a destination from the search results.'
    if (
      origin &&
      destination &&
      origin.coordinate.latitude === destination.coordinate.latitude &&
      origin.coordinate.longitude === destination.coordinate.longitude
    ) {
      next.destination = 'Choose a different destination.'
    }
    if (!departure || Number.isNaN(date.getTime()))
      next.departure = 'Enter a valid departure time.'
    if (!Number.isFinite(load) || load <= 0)
      next.weight = 'Enter a positive load weight.'
    setErrors(next)
    if (Object.keys(next).length || !origin || !destination) return
    onSubmit({
      origin: origin.coordinate,
      destination: destination.coordinate,
      departure_at: date.toISOString(),
      load_weight_lb: load,
      checkpoint_interval_miles: interval,
    })
  }

  return (
    <section className="panel trip-panel" aria-labelledby="trip-title">
      <div className="panel-heading">
        <div className="heading-icon">
          <Icon name="wind" size={21} />
        </div>
        <div>
          <p className="eyebrow">Route weather assessment</p>
          <h2 id="trip-title">Trip details</h2>
        </div>
      </div>
      <form onSubmit={submit} noValidate className="trip-form">
        <PlaceField
          id="origin"
          label="Origin"
          placeholder="City or address"
          icon="target"
          value={origin}
          onResolvingChange={setOriginResolving}
          onChange={(place) => {
            setOrigin(place)
            setErrors((e) => ({ ...e, origin: '' }))
          }}
          error={errors.origin}
        />
        <PlaceField
          id="destination"
          label="Destination"
          placeholder="City or address"
          icon="pin"
          value={destination}
          onResolvingChange={setDestinationResolving}
          onChange={(place) => {
            setDestination(place)
            setErrors((e) => ({ ...e, destination: '' }))
          }}
          error={errors.destination}
        />
        <div>
          <label className="field-label" htmlFor="departure">
            Departure
          </label>
          <div
            className={`field-shell ${errors.departure ? 'field-error' : ''}`}
          >
            <Icon name="calendar" size={19} className="shrink-0 text-steel" />
            <input
              id="departure"
              type="datetime-local"
              value={departure}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              onChange={(event) => {
                setDeparture(event.target.value)
                setErrors((e) => ({ ...e, departure: '' }))
              }}
              aria-invalid={Boolean(errors.departure)}
              aria-describedby={
                errors.departure ? 'departure-error' : undefined
              }
            />
          </div>
          <p className="field-hint">Local time · {timezone}</p>
          {errors.departure && (
            <p id="departure-error" className="text-xs text-red-800">
              {errors.departure}
            </p>
          )}
        </div>
        <div>
          <label className="field-label" htmlFor="weight">
            Load weight
          </label>
          <div className={`field-shell ${errors.weight ? 'field-error' : ''}`}>
            <Icon name="weight" size={19} className="shrink-0 text-steel" />
            <input
              id="weight"
              type="number"
              min="0"
              step="any"
              value={weight}
              className="min-w-0 flex-1 bg-transparent outline-none"
              onChange={(event) => {
                setWeight(event.target.value)
                setErrors((e) => ({ ...e, weight: '' }))
              }}
              aria-invalid={Boolean(errors.weight)}
              aria-describedby={errors.weight ? 'weight-error' : undefined}
            />
            <span className="text-sm text-muted">lb</span>
          </div>
          {errors.weight && (
            <p id="weight-error" className="text-xs text-red-800">
              {errors.weight}
            </p>
          )}
        </div>
        <fieldset aria-describedby="checkpoint-spacing-hint">
          <legend className="field-label">Checkpoint spacing</legend>
          <div className="segmented">
            {([10, 25, 50] as const).map((option) => (
              <label
                key={option}
                className={interval === option ? 'segment-active' : ''}
              >
                <input
                  type="radio"
                  name="interval"
                  value={option}
                  checked={interval === option}
                  onChange={() => setInterval(option)}
                  className="sr-only"
                />
                {option} mi
              </label>
            ))}
          </div>
          <p id="checkpoint-spacing-hint" className="field-hint">
            Sets how often we check the forecast along each route.
          </p>
        </fieldset>
        <div className="trip-actions">
          <p role="status" aria-live="polite" className="sr-only">
            {pending ? 'Assessing routes…' : ''}
          </p>
          <button
            type="submit"
            className="primary-button"
            disabled={pending || resolving}
          >
            {pending
              ? 'Assessing routes…'
              : resolving
                ? 'Selecting location…'
                : 'Assess routes'}{' '}
            <span className="grid size-5 place-items-center" aria-hidden="true">
              {pending ? (
                <span className="loading-spinner" />
              ) : (
                <Icon name="arrow" size={19} />
              )}
            </span>
          </button>
        </div>
      </form>
    </section>
  )
}
