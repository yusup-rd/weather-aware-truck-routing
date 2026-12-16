# Project Plan

## Product goal

Deliver a clear weather-aware truck route comparison web application. Evaluation emphasizes correct routing, ETA-aligned weather, risk/load logic, and recommendations (40%); map/heatmap quality and smooth performance (40%); code quality (15%); and documentation and walkthrough (5%).

The application accepts origin, destination, departure date/time, and load weight. It provides three truck route options, weather at 10/25/50-mile checkpoint spacing using checkpoint ETA, prescribed risk/load thresholds, a route recommendation, map display of routes/checkpoints/risks/ETAs/summaries, and a weather heatmap with a 0–48-hour slider. Deliverables are a GitHub repository, hosted app, and 5–10-minute Loom walkthrough. Prioritize correctness and clarity over extras.

## Scope decisions

- Treat 10, 25, and 50 miles as supported checkpoint interval choices; make the interval a compact control so the user can choose the density without adding a separate feature.
- Use TomTom Maps Routing API v1 for truck routing and ask for two alternatives beyond the primary route. Three is a target, not a guarantee; show fewer returned routes honestly.
- Use Open-Meteo's hourly wind, rain, and snowfall fields. Convert to the required units and explicitly show weather timestamp and missing coverage.
- Use MapLibre GL JS for rendering and its built-in heatmap layer; use OpenFreeMap as an independently sourced basemap and keep attribution visible.
- Use React + TypeScript + Vite + Tailwind CSS 4 under `client/`, managed with npm. Keep Python dependencies separate under `api/`. Use TanStack Query for API data, and Zustand only for small ephemeral UI state.
- Use Django REST Framework as a stateless API/orchestration layer. Do not introduce a database, authentication, user profiles, trip history, routing engine, tracking, turn-by-turn directions, or non-required analytics.
- Default recommendation logic conservatively treats any No Travel coverage as disqualifying from “recommended” status if another route has none. Keep the specified ranking order for routes with equal travelability status, and disclose this interpretation in the UI/methodology.

## Work sequence

### Phase 1 — Contracts and domain logic

1. Define request/response types and stable error shapes before coupling UI to provider payloads.
2. Normalize TomTom routes and Open-Meteo weather into provider-neutral internal objects. Preserve units and timestamps.
3. Implement cumulative-distance checkpoints at configurable 10/25/50-mile spacing, including endpoints, with coordinate interpolation along each route geometry.
4. Estimate ETA at each checkpoint from route travel duration. Use section timing if reliably available; otherwise distance-proportional interpolation and identify ETA as estimated.
5. Implement threshold classification and strict load modifiers server-side. Calculate coverage intervals and mile-weighted metrics, then deterministic route ranking.
6. Represent missing weather and incomplete coverage as unknown/incomplete rather than Low.

### Phase 2 — Provider orchestration API

1. Build the route-assessment endpoint and input validation.
2. Call TomTom with truck mode, route geometry, summaries, departure time, and two alternatives. Resolve locations through backend-proxied Places Search. Keep payload weight for the application's load rules; TomTom vehicleWeight requires gross vehicle weight in kilograms.
3. Fetch weather in batched coordinate requests or bounded chunks and align hourly observations to estimated checkpoint arrivals.
4. Apply short timeouts, bounded transient retries, deduplication, and useful normalization of provider throttling, authorization, timeout, malformed data, no-route, and forecast-range errors.
5. Return the complete calculation in one response so frontend and backend cannot disagree on risk or recommendation logic.

### Phase 3 — User interface and map

1. Build a single focused trip form for the four requested user values plus the interval control. Validate and explain required units/timezone.
2. Show API progress, retryable failures, no-route results, missing forecast coverage, and fewer-than-three alternatives clearly.
3. Render route choices and comparison summaries including duration/ETA, distance, severe/high miles, average risk, and recommendation explanation.
4. Render all routes, distinguish the selected route, show checkpoint locations/risk and details, and fit route bounds sensibly.
5. Add a 0–48-hour slider that updates the corridor weather heatmap from forecast fields at the selected hour. Keep the ETA-specific risk shown for each checkpoint distinct from the user-selected heatmap time.
6. Ensure map attribution, responsive layout, keyboard access, and a usable non-map route summary remain available.

### Phase 4 — Quality, deploy, and walkthrough

1. Verify threshold boundaries, load boundaries, route ordering, checkpoint geometry/intervals, ETA alignment, forecast holes, and unavailable alternatives against documented examples.
2. Check map responsiveness and visual performance with three route lines, representative checkpoint counts, and changing the heatmap slider. Avoid unnecessary React/map source re-creation.
3. Deploy the static frontend to Vercel and Django API to Render. Configure production environment variables and CORS for the deployed origins.
4. Test cold-start behavior and provider errors on the deployed application.
5. Prepare a 5–10-minute Loom walkthrough showing trip input, returned routes, checkpoint weather at ETA, risk/recommendation explanation, map heatmap slider, and known limitations.
6. Document local setup, environment variables, API contract, required provider attribution, deployment, and project assumptions in README/docs as they become concrete.

## Acceptance checklist

- [ ] User can enter origin, destination, timezone-aware departure date/time, and load weight.
- [ ] Three truck routes are requested; each returned route is a genuine provider route and any shortfall is explicit.
- [ ] Each route has weather checkpoints at selected 10/25/50-mile intervals, plus endpoints.
- [ ] Weather values are associated with checkpoint ETA and include units, valid time, and coverage status.
- [ ] Wind, rain, snow, and load thresholds match the defined project rules, including exact edges and strict `>` load comparisons.
- [ ] Checkpoint risk reflects the worst condition after load rules.
- [ ] Severe/high miles and average risk are distance-weighted, not raw checkpoint counts.
- [ ] Recommendation follows the specified ordering and clearly explains the conservative No Travel interpretation.
- [ ] UI displays all route geometry, checkpoints, risks, ETAs, summaries, selected recommendation, and a usable 0–48-hour forecast heatmap slider.
- [ ] Heatmap updates on the selected time and does not change ETA-aligned checkpoint risk.
- [ ] Provider/API failures and incomplete forecast data are clear and recoverable; no missing data is treated as Low.
- [ ] Demo is usable on a fresh page load after Render sleeps; cold start does not look like a broken app.
- [ ] Client and API are deployed on the selected hosting plans, with provider credentials kept server-side.
- [ ] Repository documentation and 5–10-minute walkthrough are delivered.

## Risks and open decisions

| Risk/ambiguity | Plan |
|---|---|
| Alternatives are not guaranteed | Ask for two alternatives; return actual count without fabricating routes. |
| User provides payload, while TomTom vehicleWeight requires vehicle weight, not payload alone | Send only values whose semantic match is verified; keep payload for the explicit load modifiers. Avoid claiming regulatory compliance from payload alone. |
| No Travel treatment in ranking is unspecified | Adopt a hard conservative avoid rule and state it; compare travelable routes using the exact given tie-break order. |
| “Severe miles” and “High miles” require spatial attribution from point samples | Assign each checkpoint the distance interval nearest it (midpoint boundaries); use those coverage miles in route aggregates. |
| Hourly forecast values have interval semantics | Record valid time and treat rain/snow as prior-hour amount/rate; convert units explicitly. |
| Route ETA can land between hourly samples | Use nearest hourly observation within 30 minutes; otherwise mark weather unavailable. |
| Route ETA exceeds 48-hour request window or forecast product coverage | Report unassessed checkpoints; do not extrapolate or repeat last value. |
| Render free API sleeps after idle | Keep frontend pending state; clearly accommodate roughly one-minute cold starts. Do not build uptime pingers. |

## Out of scope

Persistent trips, user accounts, live tracking, automatic rerouting, navigation instructions, traffic incident dashboards, truck profiles beyond the required load input, administrative systems, billing, and extra weather types/analytics outside the defined requirements.
