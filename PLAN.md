# Project Plan

## Scope

Build and maintain a React and Django application for comparing weather risk across truck routes. A trip consists of an origin, a destination, a departure timestamp, a payload weight in pounds, and a checkpoint interval of 10, 25, or 50 miles.

The assessment combines real truck route alternatives, checkpoint weather at estimated arrival, load-adjusted risk, and an explainable recommendation. The map shows returned routes, arrival-risk dots for the selected route, and a departure-relative 0–48-hour corridor heatmap. Route summaries and checkpoint details are also available outside the map.

Keep assessments stateless. Accounts, trip history, live tracking, turn-by-turn navigation, fleet tools, and additional forecast products are out of scope.

## Delivery

The deliverables are the GitHub repository, the hosted application, and a 5–10-minute Loom walkthrough. Deploy the Vite client to Vercel and the Django API to Render using the [README deployment settings](README.md#deployment).

For release verification, use a trip that returns three routes and confirm that changing the heatmap hour updates the forecast overlay independently of arrival risk. Verify the exact risk and load boundaries, handling of missing forecasts and unavailable alternatives, and the hosted API's first response after idle. In the walkthrough, show a trip from input through recommendation and explain the map's two time references.

[Architecture](ARCHITECTURE.md) defines the technical contracts and documents the handling of forecast gaps, route limits, and No Travel coverage. [Agent instructions](AGENTS.md) record repository conventions.
