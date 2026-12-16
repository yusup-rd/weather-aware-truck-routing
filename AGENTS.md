# Project Agent Instructions

These instructions apply throughout this repository. The project's functional requirements and acceptance criteria define the product scope. Use [PLAN.md](PLAN.md) for scope, sequencing, and acceptance criteria and [ARCHITECTURE.md](ARCHITECTURE.md) for technical decisions and interpretation of ambiguous rules.

## Scope and product judgment

- Implement only what the project requirements call for. Do not add product features because they are common in routing apps; favor correctness and clarity over extras.
- Preserve the required React + Django architecture and the approved stack. Check existing dependencies before proposing additions; every new dependency must have a concrete requirement and a clear license/maintenance fit.
- Follow provider API contracts and project assumptions. Do not claim a route/weather result is guaranteed.
- Keep weather/risk/recommendation logic in the backend domain layer. The frontend displays the canonical API result and must not silently recalculate classification.
- Keep provider data behind adapters and normalize to stable project contracts. Do not expose server credentials in browser code or logs.
- Never fabricate alternative routes or fill forecast gaps with Low risk. Preserve source/valid timestamps, units, and missing-coverage information.

## Commits

- Use scoped Conventional Commits for every commit: `<type>(<scope>): <summary>`.
- Choose a type that describes the change, such as `feat`, `fix`, `style`, `refactor`, `perf`, `test`, `docs`, `build`, `ci`, `chore`, or `revert`.
- Keep the summary concise and imperative, and group related changes into focused commits. Examples: `feat(routing): calculate truck alternatives`, `fix(weather): retain missing forecast status`, and `docs(agents): clarify project conventions`.

## TypeScript and React

- Use strict TypeScript for `.ts` and `.tsx`. Avoid `any`, unsafe casts, and type-check suppressions. Validate runtime data at API boundaries.
- Declare React components as `const ComponentName = () => { ... }` with a block body and explicit return. Define `interface ComponentNameProps` after imports and before implementation. Follow framework-required declarations for special entry points.
- Read relevant official documentation before changing APIs, build configuration, or provider integration. Use `client/package.json` and `client/package-lock.json` as the source of truth for JavaScript package versions.
- Reuse existing components/utilities. Keep feature code cohesive and split oversized files by responsibility when it improves readability.
- Keep API/server data in TanStack Query. Do not duplicate its cache in Zustand. Zustand is for ephemeral cross-component interaction state only; keep simple local form state local.
- Pass AbortSignals to fetches. Include every response-changing input in query keys. Bound retries to transient idempotent reads; do not retry writes or provider quota/auth failures blindly.
- Lazy-load the map/WebGL feature where practical and preserve a visible loading fallback.

## Python and Django REST

- Use type hints for public functions and domain models where they improve clarity; keep provider-specific parsing separate from risk, checkpoint, and ranking logic.
- Validate all client and upstream data at boundaries. Use explicit serializers/schemas, stable API errors, finite numeric values, aware timestamps, and normalized units.
- Keep request handlers thin. Organize Django modules by feature/responsibility (routing, weather, assessment); avoid one large view/service module.
- Keep Django stateless for the assessed flow. Do not add a database or persistence without a documented requirement.
- Set explicit request timeouts, small bounded transient retries, input/response size limits, and safe error handling. Never return credentials, provider traces, or sensitive server configuration.
- Use environment variables for secrets and deployment-specific values. Keep `.env` files ignored and provide a safe `.env.example` with placeholders only.

## Frontend organization

Manage the client with npm from `client/`. Keep Python dependencies and deployment requirements under `api/`. Use a small Vite-friendly structure that reflects actual consumers, for example:

```text
client/src/
  app/                 # App shell and providers
  components/          # shared UI, map and layout
  features/            # trip form, routes, forecast
  hooks/                # feature hooks
  lib/                  # API client, query setup, formatters
  stores/               # ephemeral Zustand state only
  types/                # shared frontend contracts when useful
```

Avoid creating empty or speculative folders. Keep trip-domain behavior with the feature that owns it. Keep API client/query keys centralized and use shared contracts only when they materially reduce drift.

## Tailwind and UI

- Use Tailwind CSS 4 with Vite integration and CSS theme tokens in the global stylesheet. Use the Prettier Tailwind plugin for class ordering when formatter configuration is present.
- Prefer parent `gap-*` for sibling spacing and `size-*` for equal dimensions. Prefer built-in utilities, dynamic numeric spacing, standard typography scale, and preset breakpoints. Use arbitrary values only for dimensions that need them.
- Keep interface copy concise and focused on user actions, outcomes, limits, and recovery. Weather units, timestamps, load units, ETA uncertainty, provider delays, and missing coverage should be understandable to a driver.
- Use semantic HTML and keyboard-accessible controls for form inputs, route selection, slider, disclosure, and map-adjacent actions. Preserve visible focus and announce meaningful loading/error/result states.
- Use the fewest UI dependencies that meet the project requirements. Do not add shadcn/Radix, charting, icon, or animation libraries unless an actual requirement benefits from them.
- Keep motion restrained and responsive. Respect `prefers-reduced-motion`; do not delay typing, route actions, or slider interaction to finish an animation. Avoid an animation framework for ordinary transitions.
- Avoid relying on color alone for route identity or risk level. Keep route labels, textual severity, and a visible legend.

## Map and visualization

- MapLibre GL JS is a client-side rendering library, not a basemap provider. Keep tile style configuration independent and attribution visible.
- Use MapLibre source/layer updates for route lines, checkpoint symbols, and weather heat layer. Avoid destroying/recreating the map or source on ordinary state changes.
- Keep the categorical checkpoint layer legible above the heat surface. Heat intensity must describe the selected forecast hour; ETA-aligned checkpoint assessments remain tied to each route's estimated arrival time.
- Render all returned routes and clearly distinguish the selected/recommended route. Fit bounds without obscuring controls or attribution.
- Never use OpenStreetMap's standard tile server as an unlimited production basemap. Follow the selected provider's usage and attribution terms.

## Weather, risk, and routing correctness

- Keep canonical calculations in the backend and document all threshold comparisons in normalized units. Test exact boundaries and strict `>` load modifiers when implementation/testing is requested.
- Use payload weight only for the project's load rules unless the routing provider parameter semantics are verified to match it. Do not describe the route as fully truck-compliant based on an ambiguous weight value.
- Checkpoint coordinates are interpolated by cumulative route distance and ETAs by route duration. Mark proportional ETA as estimated if segment timing is unavailable.
- Use route-mile coverage weights for Severe/High miles and average risk, not checkpoint counts. Make endpoint and interval behavior explicit.
- Treat missing, stale, or out-of-coverage weather as unknown. Do not classify unknown as Low or recommend an incompletely assessed route as the safest fully covered option.
- Apply the conservative No Travel rule and ranking interpretation documented in ARCHITECTURE.md unless the user or a project requirement clarification changes it.
- Ask upstream providers for three real routes but gracefully show fewer if alternatives are unavailable.

## Privacy, licenses, and deployment

- Do not add user accounts, saved routes, trip history, or persistence. Avoid logging submitted origins, destinations, and payload weight.
- Keep TomTom credentials server-side. Restrict CORS, set production Django settings correctly, and use HTTPS.
- Keep provider attribution and license notices required by TomTom, weather, map tiles, and project dependencies. Show basemap attribution in the map control.
- Render Free services can sleep and have ephemeral local files; the application must not depend on local persistent storage. Do not add keep-alive pingers.
- Surface upstream provider errors clearly and keep credentials out of client code, logs, and committed files.

## Formatting and verification

- Keep raw values in models and format at the display boundary. Centralize conversions/formatters for dates, times, distances, rates, risk labels, and durations.
- Do not add or run tests unless the user asks to test or verify implementation. When verification is requested, run the focused formatter, lint, type-check, tests, and build scripts already present; do not invent heavyweight tooling.
- For visual changes, inspect at desktop and mobile widths and verify route, checkpoint, heatmap, keyboard, and reduced-motion behavior where applicable.
- Keep temporary scripts, screenshots, and generated artifacts outside the repository unless they are deliberate deliverables.
