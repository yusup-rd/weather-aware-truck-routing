# Weather-Aware Truck Routing

Compare truck routes by the weather a driver is expected to encounter along the trip. Enter an origin, destination, departure time, and load weight to see route risks, estimated arrival times, and a recommendation.

## Run locally

You’ll need Python 3.12+, Node.js 22.12+ (or Node.js 20.19+ on the 20.x line), npm, and a TomTom API key with **Routing API** and **Places Search API** access. Open-Meteo and OpenFreeMap require no keys for this setup.

### Start the Django API

From the repository root, create a virtual environment and activate it.

```sh
python -m venv api/.venv
```

- macOS and Linux use `source api/.venv/bin/activate`.
- Windows PowerShell uses `.\api\.venv\Scripts\Activate.ps1`.

Copy [api/.env.example](api/.env.example) to `api/.env` and set `TOMTOM_API_KEY`. The template enables local debug mode.

```sh
python -m pip install -r api/requirements.txt
python api/manage.py runserver
```

The API health endpoint is at [localhost:8000/api/v1/health/](http://localhost:8000/api/v1/health/).

### Start the React client

In a second terminal at the repository root, copy [client/.env.example](client/.env.example) to `client/.env.local`.

```sh
npm --prefix client ci
npm --prefix client run dev
```

Open [localhost:5173](http://localhost:5173). If you run Django on a different port, set `VITE_API_BASE_URL` to match and restart Vite. Keep the TomTom key in the API environment.

## Try a trip

Select **Denver, CO, USA** and **Salt Lake City, UT, USA** from the place suggestions. Use an upcoming departure time, **35,000 lb** and **25 mi** spacing. Click **Assess routes**, select a route, and use **Inspect** on the map or select a row in the checkpoint table. Route counts and risks depend on the providers' results.

## How it works

1. **Find truck routes.** Django resolves places and asks TomTom for a primary route and up to two alternatives. The app shows the routes TomTom returns.
2. **Estimate weather at arrival.** The API places checkpoints every 10, 25, or 50 miles, including both endpoints. It estimates arrival times from distance and looks up the nearest hourly wind, rain, and snowfall forecast. Missing coverage is shown as **Unknown**.
3. **Compare risk.** The API applies the weather thresholds and load-based wind rules. It ranks routes with complete weather and no **No Travel** segments by fewest Severe miles, fewest High-risk miles, lowest distance-weighted average risk, then shortest travel time.

Map **dots** show risk at each checkpoint's estimated arrival time on the selected route. The **heatmap** uses one shared forecast hour across all routes, from departure through `+48h`. Moving the slider updates the heatmap while the arrival-risk dots stay tied to their ETAs.

## Project structure

| Directory | Role |
| --- | --- |
| [`client/`](client/) | React, TypeScript, Vite, Tailwind CSS, and MapLibre GL JS with OpenFreeMap tiles |
| [`api/`](api/) | Django REST Framework, TomTom and Open-Meteo adapters, checkpoint calculations, and route ranking |

The assessment API is stateless and needs no database setup.

## Deployment

Deploy `client/` to Vercel as a Vite app and set `VITE_API_BASE_URL` to the Render API URL. Deploy `api/` as a Python web service on Render with these commands.

| Setting | Value |
| --- | --- |
| Build command | `python -m pip install -r requirements-render.txt` |
| Start command | `gunicorn config.wsgi:application --bind 0.0.0.0:$PORT --timeout 60` |

Set `DJANGO_DEBUG=false`, generate a `DJANGO_SECRET_KEY`, and add `TOMTOM_API_KEY` on Render. Set `DJANGO_ALLOWED_HOSTS` to the API hostname and `CORS_ALLOWED_ORIGINS` to the full frontend origin, including `https://`. The first request after a Render Free idle period may take longer while the API starts.

See [Architecture](ARCHITECTURE.md) for the API contract, risk thresholds, and implementation details.
