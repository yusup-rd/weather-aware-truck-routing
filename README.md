# Weather-Aware Truck Routing

Weather-aware truck routing monorepo. The React client lives in `client/`; the Django REST API lives in `api/`.

## Requirements

- Node.js 20.19+ or 22.12+ (Node 24 is also suitable for current Vite).
- npm, included with Node.js.
- Python 3.12+.

## Client

From the repository root:

```powershell
npm --prefix client install
npm --prefix client run dev
```

The Vite client is available at `http://localhost:5173`.

For local configuration, copy `client/.env.example` to `client/.env.local`. The client only needs `VITE_API_BASE_URL`; Vite loads this file automatically. Do not add TomTom or other provider credentials to the client environment.

To format the client with Prettier and Tailwind class sorting, run `npm --prefix client run format`. Use `npm --prefix client run format:check` to check formatting.

## API

Create a Python virtual environment and install the API requirements:

```powershell
python -m venv api/.venv
api/.venv/Scripts/Activate.ps1
python -m pip install -r api/requirements.txt
Copy-Item api/.env.example api/.env
```

Fill `TOMTOM_API_KEY` in `api/.env` for TomTom Routing and Places Search. `python-dotenv` loads `api/.env` for local development; environment variables set by Render take precedence in deployment. Open-Meteo's public forecast endpoint and OpenFreeMap tiles do not require keys. Keep `DJANGO_DEBUG=true` locally (the local-only development key is used when no secret is supplied), then start Django:

```powershell
python api/manage.py runserver
```

If Windows reserves port 8000, use an available port such as 8088. Start the
API and client in separate PowerShell terminals with matching URLs.

```powershell
python api/manage.py runserver 127.0.0.1:8088
```

```powershell
$env:VITE_API_BASE_URL = "http://127.0.0.1:8088"
npm --prefix client run dev -- --host 127.0.0.1
```

Open `http://127.0.0.1:5173`. If you change the API URL, restart Vite.

The initial API scaffold exposes `GET http://localhost:8000/api/v1/health/`. Keep actual secrets in the ignored `.env` files; commit only the example templates.

The API also exposes `POST /api/v1/places/search/` and
`POST /api/v1/route-assessments/`. Both accept JSON. Place search requires a
UUID `session_id` reused for the same input interaction, a `query`, and an
optional `mode` of `suggest` or `discover` (the default). Results contain
identifiers, types, titles and subtitles. Send the selected identifier, type
and session ID to `POST /api/v1/places/resolve/` as `identifier`,
`place_type` and `session_id` to obtain coordinates.

An assessment request from PowerShell can be made with

```powershell
$body = @{
  origin = @{ latitude = 40.7128; longitude = -74.006 }
  destination = @{ latitude = 41.8781; longitude = -87.6298 }
  departure_at = (Get-Date).ToUniversalTime().ToString("o")
  load_weight_lb = 35000
  checkpoint_interval_miles = 25
} | ConvertTo-Json -Depth 4
Invoke-RestMethod -Method Post -Uri http://localhost:8000/api/v1/route-assessments/ -ContentType application/json -Body $body
```

The response includes route geometry, checkpoint arrival weather, hourly
weather for the heatmap, risk summaries, and a recommendation. Errors use an
`error` object with `code`, `message`, and optional `details`. Provider
coverage gaps remain unknown. The API limits each assessment to 400 unique
checkpoints and requests a larger interval or shorter trip when needed.

For Render, install `api/requirements-render.txt`, set `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, and `TOMTOM_API_KEY`, leave `DJANGO_DEBUG=false`, and run `gunicorn config.wsgi:application --timeout 60` with the service root set to `api/`. For Vercel, set `VITE_API_BASE_URL` to the deployed Render API URL.

See [PLAN.md](PLAN.md) and [ARCHITECTURE.md](ARCHITECTURE.md) for product scope and system design.
