import type {
  AssessedCheckpoint,
  AssessmentRequest,
  AssessmentResponse,
  CheckpointInterval,
  Coordinate,
  ForecastRisk,
  Place,
  PlaceSuggestion,
  PlaceType,
  Risk,
  RouteAssessment,
  WeatherSample,
} from '../types/assessment'

const baseUrl = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'
).replace(/\/$/, '')

const record = (value: unknown): Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('The API returned an unexpected response.')
  }
  return Object.fromEntries(Object.entries(value))
}

const list = (value: unknown): unknown[] => {
  if (!Array.isArray(value))
    throw new Error('The API returned an unexpected response.')
  return value
}

const string = (value: unknown): string => {
  if (typeof value !== 'string')
    throw new Error('The API returned an unexpected response.')
  return value
}

const number = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('The API returned an unexpected response.')
  }
  return value
}

const nullable = <T>(value: unknown, parse: (value: unknown) => T): T | null =>
  value === null ? null : parse(value)

const boolean = (value: unknown): boolean => {
  if (typeof value !== 'boolean')
    throw new Error('The API returned an unexpected response.')
  return value
}

const coordinate = (value: unknown): Coordinate => {
  const data = record(value)
  const latitude = number(data.latitude)
  const longitude = number(data.longitude)
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    throw new Error('The API returned invalid coordinates.')
  }
  return { latitude, longitude }
}

const risk = (value: unknown): Risk => {
  if (
    value === 'low' ||
    value === 'moderate' ||
    value === 'high' ||
    value === 'severe' ||
    value === 'no_travel'
  )
    return value
  throw new Error('The API returned an unknown risk level.')
}

const sample = (value: unknown): WeatherSample => {
  const data = record(value)
  return {
    valid_at: string(data.valid_at),
    wind_mph: nullable(data.wind_mph, number),
    rain_in_per_hour: nullable(data.rain_in_per_hour, number),
    snow_in_per_hour: nullable(data.snow_in_per_hour, number),
  }
}

const forecastRisk = (value: unknown): ForecastRisk => {
  const data = record(value)
  const levels = record(data.risk)
  return {
    sample: nullable(data.sample, sample),
    risk: {
      wind: nullable(levels.wind, risk),
      rain: nullable(levels.rain, risk),
      snow: nullable(levels.snow, risk),
      overall: nullable(levels.overall, risk),
    },
  }
}

const checkpoint = (value: unknown): AssessedCheckpoint => {
  const data = record(value)
  const point = record(data.checkpoint)
  return {
    checkpoint: {
      distance_miles: number(point.distance_miles),
      coordinate: coordinate(point.coordinate),
      estimated_arrival_at: string(point.estimated_arrival_at),
      coverage_miles: number(point.coverage_miles),
    },
    forecast_source: nullable(data.forecast_source, string),
    forecast_fetched_at: nullable(data.forecast_fetched_at, string),
    arrival_weather: forecastRisk(data.arrival_weather),
    hourly_weather: list(data.hourly_weather).map(forecastRisk),
  }
}

const routeAssessment = (value: unknown): RouteAssessment => {
  const data = record(value)
  const route = record(data.route)
  const summary = record(data.summary)
  const miles = record(summary.miles_by_risk)
  return {
    route: {
      id: string(route.id),
      geometry: list(route.geometry).map(coordinate),
      distance_miles: number(route.distance_miles),
      duration_seconds: number(route.duration_seconds),
    },
    estimated_arrival_at: string(data.estimated_arrival_at),
    checkpoints: list(data.checkpoints).map(checkpoint),
    summary: {
      miles_by_risk: {
        low: number(miles.low),
        moderate: number(miles.moderate),
        high: number(miles.high),
        severe: number(miles.severe),
        no_travel: number(miles.no_travel),
      },
      unknown_miles: number(summary.unknown_miles),
      average_risk: nullable(summary.average_risk, number),
      complete: boolean(summary.complete),
      avoid: boolean(summary.avoid),
    },
  }
}

const requestValues = (value: unknown): AssessmentRequest => {
  const data = record(value)
  const interval = number(data.checkpoint_interval_miles)
  if (interval !== 10 && interval !== 25 && interval !== 50) {
    throw new Error('The API returned an invalid checkpoint interval.')
  }
  return {
    origin: coordinate(data.origin),
    destination: coordinate(data.destination),
    departure_at: string(data.departure_at),
    load_weight_lb: number(data.load_weight_lb),
    checkpoint_interval_miles: interval satisfies CheckpointInterval,
  }
}

const post = async (
  path: string,
  body: object,
  signal: AbortSignal,
): Promise<unknown> => {
  let response: Response
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (signal.aborted) throw error
    throw new Error(
      'Could not reach the API. Check your connection and try again.',
    )
  }
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error =
      payload && typeof payload === 'object' && 'error' in payload
        ? payload.error
        : null
    const message =
      error && typeof error === 'object' && 'message' in error
        ? error.message
        : null
    throw new Error(
      typeof message === 'string'
        ? message
        : 'The request failed. Please try again.',
    )
  }
  return payload
}

export const fetchAssessment = async (
  input: AssessmentRequest,
  signal: AbortSignal,
): Promise<AssessmentResponse> => {
  const data = record(await post('/api/v1/route-assessments/', input, signal))
  if (data.schema_version !== 1)
    throw new Error('The API response version is unsupported.')
  const recommendation = record(data.recommendation)
  return {
    schema_version: 1,
    request: requestValues(data.request),
    generated_at: string(data.generated_at),
    routes: list(data.routes).map(routeAssessment),
    recommendation: {
      ranked_route_ids: list(recommendation.ranked_route_ids).map(string),
      recommended_route_id: nullable(
        recommendation.recommended_route_id,
        string,
      ),
      reason: string(recommendation.reason),
    },
    limitations: list(data.limitations).map(string),
  }
}

export const fetchPlaces = async (
  query: string,
  sessionId: string,
  mode: 'suggest' | 'discover',
  signal: AbortSignal,
): Promise<PlaceSuggestion[]> => {
  const data = record(
    await post(
      '/api/v1/places/search/',
      {
        query,
        session_id: sessionId,
        mode,
      },
      signal,
    ),
  )
  return list(data.results).map((value) => {
    const place = record(value)
    return {
      id: string(place.id),
      type: placeType(place.type),
      title: string(place.title),
      subtitle: string(place.subtitle),
    }
  })
}

const placeType = (value: unknown): PlaceType => {
  if (
    value === 'address' ||
    value === 'street' ||
    value === 'intersection' ||
    value === 'poi' ||
    value === 'area'
  )
    return value
  throw new Error('The API returned an unknown place type.')
}

export const resolvePlace = async (
  suggestion: PlaceSuggestion,
  sessionId: string,
  signal: AbortSignal,
): Promise<Place> => {
  const place = record(
    await post(
      '/api/v1/places/resolve/',
      {
        identifier: suggestion.id,
        place_type: suggestion.type,
        session_id: sessionId,
      },
      signal,
    ),
  )
  return {
    title: string(place.title),
    subtitle: string(place.subtitle),
    coordinate: coordinate(place.coordinate),
  }
}
