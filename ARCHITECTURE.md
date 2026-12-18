# Architecture

## Purpose and constraints

Build the smallest complete application for the defined product scope: a driver supplies origin, destination, departure date/time, and load weight; the app obtains three truck-route choices, evaluates weather at route checkpoints at their estimated arrival times, ranks routes using the defined rules, and presents the routes, risks, ETAs, summaries, and a forecast heatmap on an interactive map.

Correctness and clarity take priority over extra features. Do not add accounts, saved trips, live vehicle tracking, turn-by-turn navigation, fleet management, a routing engine, or unrelated dashboards. No database is required for this flow.

## System overview

```mermaid
flowchart LR
  Driver[Driver] --> Web[React + TypeScript SPA\nVite + Tailwind CSS 4]
  Web --> API[Django REST API]
  Web --> Map[MapLibre GL JS]
  Map --> Tiles[OpenFreeMap vector tiles]
  API --> Search[TomTom Places Search]
  API --> TomTom[TomTom Routing API v1\ntruck + alternatives]
  API --> Meteo[Open-Meteo Forecast API]
  API --> Logic[Checkpoint, risk, ranking]
  TomTom --> Logic
  Meteo --> Logic
  Logic --> API
```

### Frontend

- React, strict TypeScript, Vite, Tailwind CSS 4. Manage the single JavaScript application with npm in `client/`; manage Python dependencies separately in `api/requirements.txt`.
- MapLibre GL JS renders the base map and route/checkpoint/heat layers. MapLibre is the rendering library, not the source of map tiles. Use OpenFreeMap's public vector style and retain the built-in attribution control.
- TanStack Query owns API/server state, request lifecycle, and cache. Use a single calculation query keyed by normalized origin/destination coordinates, departure timestamp, load weight, and checkpoint interval. Abort superseded requests. Do not mirror query data into Zustand.
- Zustand is only for ephemeral client interaction state that is not derived from API data: selected route, heatmap hour, map/route display toggles, and possibly form draft state if it is shared across distant components. Keep simple form fields local when practical.
- Keep map rendering behind a lazily loaded map component so the form and route summary can render while WebGL initializes. Build accessible pending, error, empty, and no-route states. Preserve map attribution and provide keyboard-operable controls.
- Avoid introducing a component library, animation engine, charting library, or form/state abstraction unless a concrete requirement needs it. Prefer native semantic inputs, Tailwind, and a few small accessible components.

### Backend

- Python and Django REST Framework. Django is a stateless adapter/orchestrator; no user or trip records are needed.
- Keep provider clients, domain calculations, serializers/validation, and API views separated by responsibility. Suggested app layout:

```text
api/
  config/                 # settings, urls, WSGI
  routing/                # request validation, TomTom client, route normalization
  weather/                # Open-Meteo client, normalization
  assessment/             # checkpointing, risk, aggregation, recommendation
```

- One endpoint, e.g. `POST /api/v1/route-assessments`, accepts coordinates for both endpoints, departure time with timezone, load weight in pounds, and checkpoint interval (10, 25, or 50 miles). The frontend uses a backend-proxied place search for origin and destination selection; provider credentials and routing/weather calls stay on the backend.
- Return a versioned, provider-neutral JSON response: normalized inputs; generated timestamp; forecast/source metadata; route IDs, geometry, distance, duration and ETA; checkpoints with along-route distance, coordinate, estimated arrival time, weather values, units, per-condition levels, final level, and covered distance; per-route risk aggregates; ranked recommendation and any limitations.
- Validate finite coordinate ranges, timezone-aware departure, positive sensible load weight, and allowed intervals. Reject malformed requests with actionable 4xx responses. Normalize upstream timeout, throttling, no-route, malformed-response, and forecast-coverage failures into stable API errors; do not return provider secrets or raw exception traces.
- Use short bounded HTTP timeouts, small retry policy only for safe transient provider reads (not repeated blindly on quota/auth errors), and request-scoped caching/deduplication where it materially cuts repeated weather calls. Do not add persistent cache infrastructure. Never log credentials.
- Secrets (`TOMTOM_API_KEY`) live in Render environment configuration and local ignored `.env`; never in Vite variables or browser bundles. Configure CORS for the deployed Vercel origin and local development. Use Django `DEBUG=False`, explicit `ALLOWED_HOSTS`, and HTTPS production settings.

## Provider decisions

### Routing and search: TomTom

Use the TomTom Maps Routing API v1 Calculate Route endpoint with `travelMode=truck`, `maxAlternatives=2`, `routeRepresentation=polyline`, and the requested departure time. Normalize route points, summary distance, and travel duration. Alternatives are not guaranteed: return the actual count and never fabricate routes. Use the v1 endpoint for truck mode; verify any future API migration preserves truck support.

Keep routing behind a small provider adapter. TomTom's `vehicleWeight` is vehicle weight in kilograms, while the form supplies payload in pounds. Do not send payload as gross vehicle weight. Use payload for the application's load rules and do not claim full vehicle clearance or regulatory compliance without vehicle dimensions and gross weight.

Use TomTom Places Search for location suggestions and resolve the selected result to coordinates through a backend endpoint. Geocoding API can be used for explicit address lookup if needed; reverse geocoding is only needed if map-click selection is introduced within scope. Keep credentials on the server.

References: [Calculate Route](https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route), [search API selection](https://docs.tomtom.com/search-api/documentation/product-information/choosing-a-search-api), [pricing](https://docs.tomtom.com/pricing).

### Weather: Open-Meteo Forecast API

Use the Open-Meteo Forecast API for hourly `wind_speed_10m`, `rain`, and `snowfall`; request explicit units and timestamps.

Weather thresholds are rates per hour. Open-Meteo hourly rain is an amount over the preceding hour in mm; convert mm to inches and interpret as the preceding-hour hourly rate for risk classification. Hourly snowfall is in cm over the preceding hour; convert to inches/hour. Request `wind_speed_unit=mph`, `precipitation_unit=inch`, and document the temporal meaning in the UI/methodology. Batch coordinates by route where supported, split large requests to respect URL/response limits, and deduplicate identical coordinate/time requests during one calculation.

The forecast slider covers departure-relative hours 0 through 48. Open-Meteo hourly forecasts support a 48-hour request window. A route whose checkpoint ETA falls outside available forecast coverage must report that fact as unavailable, not silently use the last forecast value. The slider changes the displayed forecast slice/heat layer; checkpoint risks remain calculated at each checkpoint's route ETA as required.

Reference: [forecast API docs and variable units](https://open-meteo.com/en/docs).

### Map and heat layer

MapLibre has a native WebGL `heatmap` style layer. Use it for a weather-risk intensity surface generated from checkpoint features, with each point weighted by normalized risk and a modest radius. Also render checkpoint symbols with categorical color and a legend; a smooth heat surface must not obscure exact checkpoint severity. Heatmap time selection should derive from forecast values at the selected hour, while route checkpoint cards/details use ETA-aligned conditions. Include selected-route emphasis and all route lines with visually distinct but accessible colors.

The map style/tile source is separate from MapLibre. Use OpenFreeMap for the basemap and keep attribution visible. The product calls for a weather heatmap along the trip corridor. Implement it from sampled forecast data rather than adding a separate weather-map tiles product.

References: [MapLibre heatmap layer example](https://maplibre.org/maplibre-gl-js/docs/examples/create-a-heatmap-layer/), [OpenFreeMap](https://openfreemap.org/), [OpenStreetMap attribution](https://www.openstreetmap.org/copyright).

## Data flow

1. Driver enters the four requested values. Resolve origin and destination to coordinates using the backend-proxied TomTom Places Search results.
2. Frontend submits normalized coordinates, ISO-8601 timezone-aware departure, payload pounds, and selected 10/25/50-mile checkpoint spacing.
3. Django validates inputs and calls TomTom once for the primary truck route plus two alternatives. Normalize each route geometry to WGS84 coordinates and duration/distance. If upstream returns fewer than three alternatives, retain the available routes and disclose the count.
4. For each route, create checkpoints at the chosen cumulative route-distance interval, always including origin/destination endpoints. Interpolate each checkpoint coordinate along the route shape by cumulative distance (great-circle segment length). Estimate checkpoint arrival as departure plus route elapsed-time interpolation. Use TomTom route duration; absent per-segment timing, interpolate cumulative duration by cumulative distance and mark the estimate as an estimate.
5. Fetch weather for checkpoint coordinates and relevant ETA hours. Match each ETA to the nearest available hourly value (maximum tolerance one half-hour); if coverage or matching fails, mark unknown and do not classify missing data as Low. Retain the weather timestamp used.
6. Apply per-condition threshold levels, then load modifiers. Checkpoints receive the worst level across wind, rain, and snow after load adjustment. Calculate distance-weighted route aggregates using checkpoint coverage intervals (Voronoi/midpoint boundaries along route), so checkpoint severity represents miles rather than being counted as a point.
7. Rank route results deterministically on the server and return normalized geometry, checkpoints, aggregates, provenance, coverage, and recommendation explanation. Frontend renders the exact response and selected forecast hour without reimplementing risk logic.

## Risk and recommendation contract

### Domain and API contract

The domain implementation lives in `api/assessment/`. `AssessmentRequestSerializer`
validates the request and produces an `AssessmentRequest` through `to_request`.
The planned endpoint accepts the following shape:

```json
{
  "origin": {"latitude": 40.7128, "longitude": -74.006},
  "destination": {"latitude": 41.8781, "longitude": -87.6298},
  "departure_at": "2026-12-18T08:00:00-05:00",
  "load_weight_lb": 35000,
  "checkpoint_interval_miles": 25
}
```

Coordinates use WGS84 latitude and longitude. Departure must include an offset.
`assessment.engine.assess` accepts normalized routes and forecasts keyed by the
requested checkpoint coordinates. `routing.tomtom` and `weather.open_meteo`
normalize provider responses without making HTTP requests. The assessment endpoint
at `POST /api/v1/route-assessments/` orchestrates routing and forecast requests.
`POST /api/v1/places/search/` accepts a query, UUID session ID and suggest or
discover mode, returning normalized place labels and identifiers. The client
passes the selected identifier, type and session ID to
`POST /api/v1/places/resolve/` to retrieve coordinates. Suggestions are
debounced by 450 ms.

Provider reads use bounded timeouts and a shared 40-second request deadline.
Transient GET failures may be retried once. Search uses POST and is not retried.
Forecast coordinates are deduplicated and requested in batches of 25, with up
to four concurrent requests. Assessments are limited to 400 unique checkpoints.
The public endpoints use process-local rate limits of 60 searches and 6
assessments per minute per client. These limits can reset when the process
restarts. Forecasts outside the available 16-day window remain unknown.

`assessment.contracts.to_wire` converts the response to JSON compatible values.
The response contains `schema_version`, `request`, `generated_at`, `routes`,
`recommendation`, and `limitations`. Each route assessment contains `route`
with its geometry, distance and duration, `estimated_arrival_at`, `checkpoints`,
and `summary`. Each checkpoint contains its position, distance, estimated
arrival and coverage miles, forecast provenance, `arrival_weather`, and
`hourly_weather` for departure-relative hours 0 through 48. Each weather entry
contains a nullable sample and per-condition and overall risk. Timestamps
serialize in UTC. Error responses use `ApiError` with a code, message, and
optional details.

Weather is matched to the nearest valid hour within 30 minutes, with ties
using the earlier hour. A forecast fetched more than six hours before the
assessment, or with a future fetch time, is treated as unavailable. This
freshness rule measures time since retrieval, since Open-Meteo does not provide
a model issue timestamp in the standard response.

All comparisons operate on the normalized units below. Boundary values follow the specified risk bands: wind 25/35/45/55 mph; rain 0.10/0.25/0.50/1.00 in/hr; snow 0.5/1.0/2.0/3.0 in/hr. The highest applicable risk across simultaneous conditions is the base checkpoint level.

| Condition | Low | Moderate | High | Severe | No Travel |
|---|---:|---:|---:|---:|---:|
| Wind (mph) | <25 | 25 to <35 | 35 to <45 | 45 to <55 | >=55 |
| Rain (in/hr) | <0.10 | 0.10 to <0.25 | 0.25 to <0.50 | 0.50 to 1.00 | >1.00 |
| Snow (in/hr) | <0.5 | 0.5 to <1.0 | 1.0 to <2.0 | 2.0 to 3.0 | >3.0 |

Apply these load modifiers:

- Wind >=55 mph is No Travel for every payload.
- Wind 45-<55 mph and payload >30,000 lb becomes No Travel.
- Wind 35-<45 mph and payload >40,000 lb becomes at least Severe.
- At exact 30,000 or 40,000 lb, the corresponding strict `>` modifier does not apply.
- Load modifiers raise risk only; they never lower the base level.

The requirements do not define whether any No Travel checkpoint disqualifies a route or how No Travel miles participate in ranking. Adopt an explicit conservative rule: a route with any estimated No Travel coverage is marked “Avoid / No Travel” and cannot be the recommended route when at least one route has zero No Travel miles. Among routes with the same travelability status, preserve the specified lexicographic order: fewest Severe miles, fewest High miles, lowest distance-weighted average risk, then shortest travel time. For deterministic average risk, use Low=0, Moderate=1, High=2, Severe=3, No Travel=4 weighted by represented miles. Document this as a project interpretation, not a direct quotation of a requirement. If all routes contain No Travel risk, report that none is recommendable; show their ordered risks for comparison without presenting one as safe.

Unknown weather must be visible and excluded from Low classification. A route with incomplete forecast coverage is marked incomplete and is not eligible to be presented as the safest fully assessed route. If no route is fully covered, explain the missing time/coverage and do not claim a best safe route.
If a measured condition reaches No Travel, preserve that warning even when another condition is missing. The affected route remains incomplete. The heatmap marks gaps for the selected forecast hour separately from the checkpoint colors for estimated arrival times.

## Deployment

- Frontend: deploy the static Vite app from `client/` to Vercel and set `VITE_API_BASE_URL` to the deployed API URL.
- Backend: deploy the Django WSGI app from `api/` to Render with the pinned Python dependencies and Gunicorn. The free instance sleeps after idle periods, so show a clear loading state while the service starts.
- External services: TomTom Freemium for truck routing and place search, Open-Meteo Forecast API for weather, and OpenFreeMap for basemap tiles.
- Persistence: no database is needed. Keep the API stateless and do not rely on local files between requests or deploys.

Hosting references: [Render free services and limitations](https://render.com/docs/free), [Vercel Hobby plan](https://vercel.com/docs/plans/hobby).

## Security, privacy, and resilience

- Keep TomTom credentials server-side. Restrict CORS to known origins; configure HTTPS, allowed hosts, and production secrets. Do not commit credentials or include them in logs, screenshots, example files, or API responses.
- The application does not need accounts or storage. Avoid retaining submitted places/weight after the request; do not log full request payloads.
- Enforce upstream and incoming request timeouts, input size/point-count caps, provider response validation, and graceful failure states.
- Keep the UI honest about forecast issue time, route ETA estimation, unavailable hours, and provider limitations. Do not imply weather is real-time or that routing guarantees legal/physical clearance beyond the actual parameters sent.

## Verification priorities

Implementation verification should focus on acceptance requirements, not additional features:

1. Risk threshold exact edges, load modifier edges and strict greater-than behavior, combined weather conditions, and No Travel policy.
2. Checkpoint spacing, endpoint inclusion, geometry interpolation, route-mile weighting, and arrival-time calculation across short/long and multi-section routes.
3. Provider response normalization, fewer-than-three alternatives, timeout/quota/no-route errors, and weather coverage gaps.
4. Route ordering tie-breaks and recommendation explanation.
5. Map rendering of three route lines, selected route, checkpoint severity, attribution, forecast-hour slider (0–48), and risk heatmap at desktop/mobile sizes.
6. Frontend loading/error recovery and Render cold start; responsive, keyboard, and reduced-motion behavior.

The defined product requirements are the acceptance authority. When a rule is underspecified, record the interpretation in implementation/docs and keep the output transparent.
