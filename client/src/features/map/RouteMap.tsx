import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl'
import type { GeoJSONSource } from 'maplibre-gl'
import type { FeatureCollection, LineString, Point } from 'geojson'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Risk, RouteAssessment } from '../../types/assessment'
import { routeColors, riskColors } from '../../lib/visuals'

setWorkerUrl(workerUrl)

const fitRoutes = (map: MapLibreMap, routes: RouteAssessment[]) => {
  const geometry = routes.flatMap((route) => route.route.geometry)
  if (!geometry.length) return
  const bounds: [[number, number], [number, number]] = [
    [geometry[0].longitude, geometry[0].latitude],
    [geometry[0].longitude, geometry[0].latitude],
  ]
  for (const point of geometry) {
    bounds[0][0] = Math.min(bounds[0][0], point.longitude)
    bounds[0][1] = Math.min(bounds[0][1], point.latitude)
    bounds[1][0] = Math.max(bounds[1][0], point.longitude)
    bounds[1][1] = Math.max(bounds[1][1], point.latitude)
  }
  map.fitBounds(bounds, { padding: 40, maxZoom: 12, duration: 0 })
}

const riskWeights: Record<Risk, number> = {
  low: 0.08,
  moderate: 0.25,
  high: 0.5,
  severe: 0.75,
  no_travel: 1,
}

interface RouteMapProps {
  routes: RouteAssessment[]
  selectedId: string | null
  checkpointIndex: number
  hour: number
  onSelectRoute: (id: string) => void
  onSelectCheckpoint: (index: number) => void
}

export const RouteMap = ({
  routes,
  selectedId,
  checkpointIndex,
  hour,
  onSelectRoute,
  onSelectCheckpoint,
}: RouteMapProps) => {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibreMap | null>(null)
  const routesRef = useRef<RouteAssessment[]>([])
  const callbacks = useRef({ onSelectRoute, onSelectCheckpoint })
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    callbacks.current = { onSelectRoute, onSelectCheckpoint }
  }, [onSelectRoute, onSelectCheckpoint])

  const selected = routes.find((item) => item.route.id === selectedId)
  useEffect(() => {
    routesRef.current = routes
  }, [routes])
  const lines = useMemo<
    FeatureCollection<
      LineString,
      { id: string; color: string; selected: boolean }
    >
  >(
    () => ({
      type: 'FeatureCollection',
      features: routes
        .map(({ route }, index) => ({
          type: 'Feature' as const,
          properties: {
            id: route.id,
            color: routeColors[index % routeColors.length],
            selected: route.id === selectedId,
          },
          geometry: {
            type: 'LineString' as const,
            coordinates: route.geometry.map((p) => [p.longitude, p.latitude]),
          },
        }))
        .sort(
          (a, b) =>
            Number(a.properties.selected) - Number(b.properties.selected),
        ),
    }),
    [routes, selectedId],
  )

  const points = useMemo<FeatureCollection<Point>>(
    () => ({
      type: 'FeatureCollection',
      features: (selected?.checkpoints ?? []).map(
        ({ checkpoint, arrival_weather }, index) => ({
          type: 'Feature',
          properties: {
            index,
            color: arrival_weather.risk.overall
              ? riskColors[arrival_weather.risk.overall]
              : '#76838c',
          },
          geometry: {
            type: 'Point',
            coordinates: [
              checkpoint.coordinate.longitude,
              checkpoint.coordinate.latitude,
            ],
          },
        }),
      ),
    }),
    [selected],
  )

  const heat = useMemo<FeatureCollection<Point>>(
    () => ({
      type: 'FeatureCollection',
      features: (selected?.checkpoints ?? []).map(
        ({ checkpoint, hourly_weather }) => {
          const risk = hourly_weather[hour]?.risk
          const overall = risk?.overall
          return {
            type: 'Feature' as const,
            properties: {
              weight: overall ? riskWeights[overall] : 0,
              missing:
                !risk || [risk.wind, risk.rain, risk.snow].includes(null),
            },
            geometry: {
              type: 'Point' as const,
              coordinates: [
                checkpoint.coordinate.longitude,
                checkpoint.coordinate.latitude,
              ],
            },
          }
        },
      ),
    }),
    [selected, hour],
  )

  useEffect(() => {
    if (!container.current) return
    let instance: MapLibreMap
    try {
      instance = new MapLibreMap({
        container: container.current,
        style: 'https://tiles.openfreemap.org/styles/positron',
        center: [-96, 38],
        zoom: 3.2,
      })
    } catch {
      setFailed(true)
      return
    }
    map.current = instance
    const observer = new ResizeObserver(() => {
      instance.resize()
      if (instance.getLayer('route-line') && routesRef.current.length) {
        fitRoutes(instance, routesRef.current)
      }
    })
    observer.observe(container.current)
    instance.addControl(
      new NavigationControl({ showCompass: false }),
      'top-right',
    )
    const timeout = window.setTimeout(() => {
      if (!instance.getLayer('route-line')) setFailed(true)
    }, 20000)
    instance.on('load', () => {
      window.clearTimeout(timeout)
      const empty: FeatureCollection = {
        type: 'FeatureCollection',
        features: [],
      }
      instance.addSource('routes', { type: 'geojson', data: empty })
      instance.addSource('checkpoints', { type: 'geojson', data: empty })
      instance.addSource('weather', { type: 'geojson', data: empty })
      instance.addLayer({
        id: 'weather-heat',
        type: 'heatmap',
        source: 'weather',
        filter: ['>', ['get', 'weight'], 0],
        paint: {
          'heatmap-weight': ['get', 'weight'],
          'heatmap-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            3,
            22,
            10,
            55,
          ],
          'heatmap-opacity': 0.58,
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(234,240,241,0)',
            0.15,
            '#83a8ad',
            0.35,
            '#e7c878',
            0.55,
            '#d9944c',
            0.75,
            '#bd573e',
            1,
            '#982e42',
          ],
        },
      })
      instance.addLayer({
        id: 'route-outline',
        type: 'line',
        source: 'routes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-width': ['case', ['get', 'selected'], 8, 6],
          'line-opacity': 0.9,
        },
      })
      instance.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'routes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['get', 'selected'], 5, 3],
          'line-opacity': ['case', ['get', 'selected'], 1, 0.7],
        },
      })
      instance.addLayer({
        id: 'weather-missing',
        type: 'circle',
        source: 'weather',
        filter: ['==', ['get', 'missing'], true],
        paint: {
          'circle-radius': 11,
          'circle-color': 'transparent',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#435c74',
        },
      })
      instance.addLayer({
        id: 'checkpoint-dot',
        type: 'circle',
        source: 'checkpoints',
        paint: {
          'circle-radius': 5,
          'circle-color': ['get', 'color'],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
        },
      })
      instance.addLayer({
        id: 'checkpoint-selected',
        type: 'circle',
        source: 'checkpoints',
        filter: ['==', ['get', 'index'], -1],
        paint: {
          'circle-radius': 9,
          'circle-color': 'rgba(255,255,255,0)',
          'circle-stroke-color': '#1e2c38',
          'circle-stroke-width': 2,
        },
      })
      instance.on('click', (event) => {
        const features = instance.queryRenderedFeatures(event.point, {
          layers: ['checkpoint-dot', 'route-line'],
        })
        const point = features.find(
          (feature) => feature.layer.id === 'checkpoint-dot',
        )
        if (point && typeof point.properties?.index === 'number') {
          callbacks.current.onSelectCheckpoint(point.properties.index)
          return
        }
        const route = features.find(
          (feature) => feature.layer.id === 'route-line',
        )
        if (route && typeof route.properties?.id === 'string')
          callbacks.current.onSelectRoute(route.properties.id)
      })
      setFailed(false)
      setReady(true)
    })
    return () => {
      observer.disconnect()
      window.clearTimeout(timeout)
      instance.remove()
      map.current = null
      setReady(false)
    }
  }, [attempt])

  useEffect(() => {
    const instance = map.current
    if (!instance || !ready) return
    instance.getSource<GeoJSONSource>('routes')?.setData(lines)
    instance.getSource<GeoJSONSource>('checkpoints')?.setData(points)
    instance.getSource<GeoJSONSource>('weather')?.setData(heat)
    instance.setFilter('checkpoint-selected', [
      '==',
      ['get', 'index'],
      checkpointIndex,
    ])
  }, [ready, lines, points, heat, checkpointIndex])

  useEffect(() => {
    const instance = map.current
    if (!instance || !ready || !routes.length) return
    fitRoutes(instance, routes)
  }, [ready, routes])

  return (
    <div className="map-canvas">
      <div
        ref={container}
        className="route-map-container"
        aria-label="Interactive route map"
      />
      {!ready && (
        <div className="map-status">
          {failed ? (
            <>
              <span>Map could not load.</span>
              <button
                type="button"
                onClick={() => {
                  setFailed(false)
                  setAttempt((n) => n + 1)
                }}
              >
                Retry map
              </button>
            </>
          ) : (
            <span>Loading map…</span>
          )}
        </div>
      )}
    </div>
  )
}
