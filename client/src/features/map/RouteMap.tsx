import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl'
import type { GeoJSONSource, MapMouseEvent } from 'maplibre-gl'
import type { FeatureCollection, LineString, Point } from 'geojson'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Risk, RouteAssessment } from '../../types/assessment'
import { routeColors, riskColors } from '../../lib/visuals'
import { dateTime, duration, miles, riskLabel } from '../../lib/format'
import type { TooltipDetails, TooltipSection } from '../../types/tooltip'
import { explainWeather } from '../../lib/riskExplanation'
import { Icon } from '../../components/Icon'
import { MapInspectionTip } from './MapInspectionTip'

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
  assessmentId: string | null
  routes: RouteAssessment[]
  selectedId: string | null
  checkpointIndex: number
  hour: number
  rankedIds?: string[]
  loadLb: number
  onSelectRoute: (id: string) => void
  onSelectCheckpoint: (index: number) => void
}

export const RouteMap = ({
  assessmentId,
  routes,
  selectedId,
  checkpointIndex,
  hour,
  rankedIds,
  loadLb,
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
  const [mode, setMode] = useState<'pan' | 'inspect'>('pan')
  const inspection = useRef(false)
  const tipContent = useRef<HTMLDivElement>(null)
  const [mapTip, setMapTip] = useState<{
    assessmentId: string
    anchor: HTMLCanvasElement
    x: number
    y: number
    key: string
    details: TooltipDetails
    route: RouteAssessment | undefined
    hour: number
    pinned: boolean
  } | null>(null)

  const selected = routes.find((item) => item.route.id === selectedId)
  const detail = useRef({ assessmentId, selected, hour, loadLb, rankedIds })
  useLayoutEffect(() => {
    callbacks.current = { onSelectRoute, onSelectCheckpoint }
    detail.current = { assessmentId, selected, hour, loadLb, rankedIds }
    routesRef.current = routes
  }, [
    assessmentId,
    selected,
    hour,
    loadLb,
    rankedIds,
    routes,
    onSelectRoute,
    onSelectCheckpoint,
  ])
  const lines = useMemo<
    FeatureCollection<
      LineString,
      {
        assessmentId: string | null
        id: string
        color: string
        selected: boolean
        detail: string
        label: string
      }
    >
  >(
    () => ({
      type: 'FeatureCollection',
      features: routes
        .map(({ route }, index) => ({
          type: 'Feature' as const,
          properties: {
            assessmentId,
            id: route.id,
            color: routeColors[index % routeColors.length],
            selected: route.id === selectedId,
            label: `Route ${(rankedIds?.indexOf(route.id) ?? index) + 1}`,
            detail: `${miles(route.distance_miles)} · ${duration(route.duration_seconds)}`,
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
    [assessmentId, routes, selectedId, rankedIds],
  )

  const points = useMemo<FeatureCollection<Point>>(
    () => ({
      type: 'FeatureCollection',
      features: (selected?.checkpoints ?? []).map(
        ({ checkpoint, arrival_weather }, index) => ({
          type: 'Feature',
          properties: {
            assessmentId,
            routeId: selectedId,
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
    [assessmentId, selected, selectedId],
  )

  const heat = useMemo<FeatureCollection<Point>>(() => {
    const seen = new Set<string>()
    const features: FeatureCollection<Point>['features'] = []
    for (const { route, checkpoints } of routes) {
      checkpoints.forEach(({ checkpoint, hourly_weather }, index) => {
        const { longitude, latitude } = checkpoint.coordinate
        const location = `${longitude},${latitude}`
        if (seen.has(location)) return
        seen.add(location)
        const risk = hourly_weather[hour]?.risk
        features.push({
          type: 'Feature',
          properties: {
            assessmentId,
            hour,
            routeId: route.id,
            index,
            weight: risk?.overall ? riskWeights[risk.overall] : 0,
            missing: !risk || [risk.wind, risk.rain, risk.snow].includes(null),
          },
          geometry: { type: 'Point', coordinates: [longitude, latitude] },
        })
      })
    }
    return { type: 'FeatureCollection', features }
  }, [assessmentId, routes, hour])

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
      const failureFrame = window.requestAnimationFrame(() => setFailed(true))
      return () => window.cancelAnimationFrame(failureFrame)
    }
    map.current = instance
    const observer = new ResizeObserver(() => {
      instance.resize()
      if (instance.getLayer('route-line') && routesRef.current.length) {
        fitRoutes(instance, routesRef.current)
      }
    })
    observer.observe(container.current)
    let hoverFrame = 0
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
            '#efdca0',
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
        id: 'weather-inspect',
        type: 'circle',
        source: 'weather',
        paint: { 'circle-radius': 24, 'circle-opacity': 0 },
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
      const inspect = (event: MapMouseEvent, clicked: boolean) => {
        if (!inspection.current) return

        const {
          assessmentId: inspectedAssessment,
          selected: inspectedRoute,
          hour: inspectedHour,
          loadLb: inspectedLoad,
          rankedIds: inspectedRankedIds,
        } = detail.current
        if (!inspectedAssessment) return

        // A rendered tile can still contain features from the previous source update.
        const features = instance
          .queryRenderedFeatures(event.point, {
            layers: ['checkpoint-dot', 'weather-inspect', 'route-line'],
          })
          .filter(
            (feature) =>
              feature.properties?.assessmentId === inspectedAssessment,
          )
        const point = features.find(
          (feature) =>
            feature.layer.id === 'checkpoint-dot' &&
            feature.properties?.routeId === inspectedRoute?.route.id,
        )
        let nearest: { route: RouteAssessment; index: number } | undefined
        let nearestDistance = Infinity
        for (const feature of features) {
          if (
            feature.layer.id !== 'weather-inspect' ||
            feature.properties?.hour !== inspectedHour
          )
            continue
          const index = feature.properties?.index
          const routeId = feature.properties?.routeId
          if (typeof index !== 'number' || typeof routeId !== 'string') continue
          const weatherRoute = routesRef.current.find(
            ({ route }) => route.id === routeId,
          )
          const coordinate =
            weatherRoute?.checkpoints[index]?.checkpoint.coordinate
          if (!weatherRoute || !coordinate) continue
          const distance = instance
            .project([coordinate.longitude, coordinate.latitude])
            .dist(event.point)
          if (distance < nearestDistance) {
            nearestDistance = distance
            nearest = { route: weatherRoute, index }
          }
        }
        const route =
          features.find((feature) => feature.layer.id === 'route-line') ??
          instance
            .queryRenderedFeatures(
              [
                [event.point.x - 6, event.point.y - 6],
                [event.point.x + 6, event.point.y + 6],
              ],
              { layers: ['route-line'] },
            )
            .find(
              (feature) =>
                feature.properties?.assessmentId === inspectedAssessment,
            )
        const pointIndex = point?.properties?.index
        const routeId = route?.properties?.id
        const clickedRoute =
          clicked && !point && typeof routeId === 'string'
            ? routesRef.current.find(({ route }) => route.id === routeId)
            : undefined
        if (clicked && typeof pointIndex === 'number')
          callbacks.current.onSelectCheckpoint(pointIndex)
        if (clickedRoute && clickedRoute !== inspectedRoute)
          callbacks.current.onSelectRoute(clickedRoute.route.id)

        const tooltipRoute = clickedRoute ?? inspectedRoute
        const index = pointIndex ?? nearest?.index
        const sampleRoute = point ? inspectedRoute : nearest?.route
        const inspected =
          typeof index === 'number'
            ? sampleRoute?.checkpoints[index]
            : undefined
        const pinned = clicked && !!inspected && !clickedRoute
        let details: TooltipDetails | undefined
        let key = ''
        if (inspected && !clickedRoute) {
          const hourly = inspected.hourly_weather[inspectedHour]
          const sections: TooltipSection[] = []
          if (point)
            sections.push({
              title: `Arrival risk · ${riskLabel(inspected.arrival_weather.risk.overall)}`,
              time: dateTime(inspected.checkpoint.estimated_arrival_at),
              ...explainWeather(inspected.arrival_weather, inspectedLoad),
            })
          sections.push({
            title: `Forecast +${inspectedHour}h · ${riskLabel(hourly?.risk.overall ?? null)}`,
            time: hourly?.sample
              ? `Valid ${dateTime(hourly.sample.valid_at)}`
              : undefined,
            ...explainWeather(hourly, inspectedLoad),
          })
          const routeRank =
            inspectedRankedIds?.indexOf(sampleRoute?.route.id ?? '') ?? -1
          const routeLabel =
            routeRank < 0 ? 'the route' : `Route ${routeRank + 1}`
          key = `${point ? 'checkpoint' : 'forecast'}-${sampleRoute?.route.id}-${index}`
          details = {
            title: point ? 'Route checkpoint' : 'Nearby forecast sample',
            subtitle: `${miles(inspected.checkpoint.distance_miles)} along ${routeLabel}`,
            sections,
          }
        } else if (
          typeof route?.properties?.label === 'string' &&
          typeof route.properties.detail === 'string'
        ) {
          key = `route-${route.properties.label}`
          details = {
            title: route.properties.label,
            subtitle: route.properties.detail,
          }
        }
        setMapTip((current) => {
          const sameContext =
            current?.assessmentId === inspectedAssessment &&
            current.route === tooltipRoute &&
            current.hour === inspectedHour
          if (!clicked && sameContext && current.pinned) return current
          if (!details) return null
          if (sameContext && current.key === key && current.pinned === pinned)
            return current
          return {
            assessmentId: inspectedAssessment,
            anchor: instance.getCanvas(),
            x: event.point.x,
            y: event.point.y,
            key,
            details,
            route: tooltipRoute,
            hour: inspectedHour,
            pinned,
          }
        })
      }
      instance.on('click', (event) => {
        window.cancelAnimationFrame(hoverFrame)
        inspect(event, true)
      })
      instance.on('mousemove', (event) => {
        if (!inspection.current) return
        window.cancelAnimationFrame(hoverFrame)
        hoverFrame = window.requestAnimationFrame(() => {
          inspect(event, false)
        })
      })
      instance.on('mouseout', (event) => {
        window.cancelAnimationFrame(hoverFrame)
        const nextTarget = event.originalEvent.relatedTarget
        if (
          nextTarget instanceof Node &&
          tipContent.current?.contains(nextTarget)
        )
          return
        setMapTip((current) => (current?.pinned ? current : null))
      })
      instance.on('movestart', () => setMapTip(null))
      setFailed(false)
      setReady(true)
    })
    return () => {
      observer.disconnect()
      window.cancelAnimationFrame(hoverFrame)
      window.clearTimeout(timeout)
      instance.remove()
      map.current = null
      setReady(false)
    }
  }, [attempt])

  useEffect(() => {
    inspection.current = mode === 'inspect'
    const instance = map.current
    if (!instance || !ready) return
    if (inspection.current) instance.dragPan.disable()
    else instance.dragPan.enable()
    instance.getCanvas().style.cursor = inspection.current ? 'crosshair' : ''
  }, [mode, ready])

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
      {ready && (
        <div className="map-tools">
          <div
            className="map-tool-group map-zoom"
            role="group"
            aria-label="Map zoom"
          >
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => map.current?.zoomIn({ duration: 0 })}
            >
              <Icon name="plus" size={16} />
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => map.current?.zoomOut({ duration: 0 })}
            >
              <Icon name="minus" size={16} />
            </button>
          </div>
          <div
            className="map-tool-group"
            role="group"
            aria-label="Map interaction mode"
          >
            <button
              type="button"
              aria-pressed={mode === 'pan'}
              onClick={() => {
                setMapTip(null)
                setMode('pan')
              }}
            >
              <Icon name="pan" size={16} /> Pan
            </button>
            <button
              type="button"
              aria-pressed={mode === 'inspect'}
              onClick={() => setMode('inspect')}
            >
              <Icon name="pointer" size={16} /> Inspect
            </button>
          </div>
        </div>
      )}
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
      {ready &&
        mode === 'inspect' &&
        mapTip &&
        mapTip.assessmentId === assessmentId &&
        mapTip.route === selected &&
        mapTip.hour === hour && (
          <MapInspectionTip
            anchor={mapTip.anchor}
            x={mapTip.x}
            y={mapTip.y}
            details={mapTip.details}
            contentRef={tipContent}
            onPointerLeave={() =>
              setMapTip((current) => (current?.pinned ? current : null))
            }
          />
        )}
    </div>
  )
}
