# Architecture

## Application boundaries

| Area | Responsibility |
| --- | --- |
| `client/src/features/trip/` | Place search and selection, local departure input, payload, and checkpoint spacing |
| `client/src/features/map/` and `client/src/features/results/` | Map interaction, route comparison, checkpoint details, and explanations of the API results |
| `api/routing/` and `api/weather/` | TomTom and Open-Meteo requests and normalization |
| `api/assessment/` | Request validation, checkpoint geometry and ETA, risk classification, aggregation, and recommendation |
| `api/core/` and `api/config/` | HTTP limits, errors, Django configuration, and URL routing |

TanStack Query manages API state, and Zustand holds the current route, checkpoint, and forecast-hour selections. MapLibre renders OpenFreeMap tiles and updates its route, checkpoint, and weather sources as inputs change. The backend owns risk classifications and ranking. The API uses no persistent trip storage.

## API contract

| Endpoint | Contract |
| --- | --- |
| `GET /api/v1/health/` | API liveness |
| `POST /api/v1/places/search/` | Accepts `query`, UUID `session_id`, and optional `mode` (`suggest` or `discover`). Returns place IDs, types, and labels. |
| `POST /api/v1/places/resolve/` | Accepts `identifier`, `place_type`, and the same `session_id`. Returns the place's display name and coordinates. |
| `POST /api/v1/route-assessments/` | Accepts `origin` and `destination` as WGS84 latitude/longitude objects, offset-aware ISO 8601 `departure_at`, `load_weight_lb`, and `checkpoint_interval_miles` (10, 25, or 50). |

The assessment response includes normalized inputs, a schema version and generation timestamp, route geometry and summaries, a ranked recommendation, and limitations. Each checkpoint includes its location, ETA, represented route miles, forecast provenance, arrival weather, and 49 hourly forecast entries for the heatmap. Weather entries contain a nullable sample, individual risk levels, and overall risk. Timestamps serialize in UTC. Errors use `error.code`, `error.message`, and optional `error.details`.

## Routing and weather

1. TomTom Maps Routing API v1 receives `travelMode=truck`, `maxAlternatives=2`, `routeRepresentation=encodedPolyline`, and the requested departure time. The adapter returns up to three provider routes with normalized geometry, distance, and duration. Payload is reserved for risk rules. TomTom's `vehicleWeight` represents vehicle weight in kilograms.
2. Checkpoints include both endpoints and the selected intervals along the route. The backend maps each distance fraction onto cumulative geometry length and estimates elapsed time using the same fraction of the route duration.
3. Open-Meteo provides `wind_speed_10m`, `rain`, and `snowfall` in UTC. Wind is normalized to mph. Rain and snow represent amounts over the preceding hour and are normalized to inches per hour. The API uses the nearest forecast hour within 30 minutes and chooses the earlier hour on a tie.
4. The forecast request covers checkpoint ETAs and the departure-relative slider range. The adapter limits requests to the 16-day window starting at the current UTC day. Forecasts fetched more than six hours earlier or with a future fetch timestamp are unavailable. This check uses retrieval time.

[TomTom Routing](https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route) · [Open-Meteo Forecast API](https://open-meteo.com/en/docs) · [OpenFreeMap](https://openfreemap.org/)

## Risk and recommendation

| Condition | Low | Moderate | High | Severe | No Travel |
| --- | --- | --- | --- | --- | --- |
| Wind (mph) | <25 | 25 to <35 | 35 to <45 | 45 to <55 | ≥55 |
| Rain (in/h) | <0.10 | 0.10 to <0.25 | 0.25 to <0.50 | 0.50 to 1.00 | >1.00 |
| Snow (in/h) | <0.5 | 0.5 to <1.0 | 1.0 to <2.0 | 2.0 to 3.0 | >3.0 |

A payload **over 30,000 lb** raises wind risk from Severe to No Travel at 45 to under 55 mph. A payload **over 40,000 lb** raises wind risk from High to Severe at 35 to under 45 mph. Wind of at least 55 mph is No Travel for any payload.

Overall checkpoint risk is the highest condition after applying the load rules. Missing weather yields unknown overall risk, except that a known No Travel condition is preserved. The route still has incomplete coverage in that case.

Each checkpoint represents the distance to the midpoints between neighboring checkpoints, with the route endpoints closing the first and last intervals. Severe and High-risk miles sum those intervals by category. Average risk weights scores 0–4 from Low through No Travel by the distance each checkpoint represents.

Recommendation requires complete weather coverage and zero No Travel miles. Among eligible routes, the order is fewest Severe miles, fewest High-risk miles, lowest weighted average risk, then shortest duration. If none qualify, the UI explains why alongside the route comparisons.

## Map semantics

The heatmap uses one slider-selected hour across all returned routes. Arrival-risk dots and the checkpoint table use each point's ETA on the selected route. The map marks gaps in the selected forecast hour and keeps source attribution visible. Inspect mode uses the assessment, route, and hour associated with rendered features so stale map tiles cannot resolve against newer data.

## Operational limits

- Provider reads share a 40-second assessment deadline. Only transient GET failures are eligible for a bounded retry. The Places search POST is sent once.
- Each assessment supports up to 400 unique checkpoint coordinates. The weather adapter deduplicates coordinates and requests forecasts in batches of 25, with four outstanding batches per Django process. A batch that outlives its request deadline holds its slot until it exits.
- TomTom geometry is limited to 200,000 decoded points across the returned routes. The limit includes adjacent duplicates before deduplication.
- Public API throttles are process-local. Place requests share 60 requests per minute and assessments allow six per minute per client.
- Configure production secrets, allowed hosts, and CORS in the host environment. See the [README](README.md#deployment) for deployment settings.
