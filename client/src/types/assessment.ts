export interface Coordinate {
  latitude: number
  longitude: number
}

export type Risk = 'low' | 'moderate' | 'high' | 'severe' | 'no_travel'
export type CheckpointInterval = 10 | 25 | 50

export interface AssessmentRequest {
  origin: Coordinate
  destination: Coordinate
  departure_at: string
  load_weight_lb: number
  checkpoint_interval_miles: CheckpointInterval
}

export interface Place {
  title: string
  subtitle: string
  coordinate: Coordinate
}

export type PlaceType = 'address' | 'street' | 'intersection' | 'poi' | 'area'

export interface PlaceSuggestion {
  id: string
  type: PlaceType
  title: string
  subtitle: string
}

export interface WeatherSample {
  valid_at: string
  wind_mph: number | null
  rain_in_per_hour: number | null
  snow_in_per_hour: number | null
}

export interface ForecastRisk {
  sample: WeatherSample | null
  risk: {
    wind: Risk | null
    rain: Risk | null
    snow: Risk | null
    overall: Risk | null
  }
}

export interface AssessedCheckpoint {
  checkpoint: {
    distance_miles: number
    coordinate: Coordinate
    estimated_arrival_at: string
    coverage_miles: number
  }
  forecast_source: string | null
  forecast_fetched_at: string | null
  arrival_weather: ForecastRisk
  hourly_weather: ForecastRisk[]
}

export interface RouteAssessment {
  route: {
    id: string
    geometry: Coordinate[]
    distance_miles: number
    duration_seconds: number
  }
  estimated_arrival_at: string
  checkpoints: AssessedCheckpoint[]
  summary: {
    miles_by_risk: Record<Risk, number>
    unknown_miles: number
    average_risk: number | null
    complete: boolean
    avoid: boolean
  }
}

export interface AssessmentResponse {
  schema_version: number
  request: AssessmentRequest
  generated_at: string
  routes: RouteAssessment[]
  recommendation: {
    ranked_route_ids: string[]
    recommended_route_id: string | null
    reason: string
  }
  limitations: string[]
}
