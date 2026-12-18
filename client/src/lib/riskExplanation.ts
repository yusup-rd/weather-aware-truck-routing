import type { ForecastRisk, Risk, RouteAssessment } from '../types/assessment'
import { miles, riskLabel } from './format'
import type { TooltipDetails, TooltipSection } from '../types/tooltip'

export const riskScale: readonly Risk[] = [
  'low',
  'moderate',
  'high',
  'severe',
  'no_travel',
]

export const explainWeather = (
  forecast: ForecastRisk | undefined,
  loadLb: number,
): TooltipSection => {
  if (!forecast?.sample)
    return { note: 'No forecast is available for this time.' }
  const { sample, risk } = forecast
  const conditions = [
    { name: 'Wind', value: sample.wind_mph, unit: 'mph', risk: risk.wind },
    {
      name: 'Rain',
      value: sample.rain_in_per_hour,
      unit: 'in/h',
      risk: risk.rain,
    },
    {
      name: 'Snow',
      value: sample.snow_in_per_hour,
      unit: 'in/h',
      risk: risk.snow,
    },
  ]
  const drivers = conditions.filter(
    (condition) => risk.overall && condition.risk === risk.overall,
  )
  const incomplete = conditions.some((condition) => condition.risk === null)
  const reason = !risk.overall
    ? 'Missing measurements prevent an overall rating.'
    : risk.overall === 'low'
      ? 'All three conditions fall in the Low range.'
      : `${riskLabel(risk.overall)} is the highest recorded risk, driven by ${new Intl.ListFormat('en').format(drivers.map(({ name }) => name.toLowerCase()))}.`
  const load = loadLb.toLocaleString('en-US')
  let loadRule = ''
  if (
    sample.wind_mph !== null &&
    sample.wind_mph >= 45 &&
    sample.wind_mph < 55 &&
    loadLb > 30_000 &&
    risk.wind === 'no_travel'
  ) {
    loadRule = ` With a ${load} lb load, wind at 45 mph or higher triggers No Travel.`
  } else if (
    sample.wind_mph !== null &&
    sample.wind_mph >= 35 &&
    sample.wind_mph < 45 &&
    loadLb > 40_000 &&
    risk.wind === 'severe'
  ) {
    loadRule = ` With a ${load} lb load, wind from 35 to under 45 mph is Severe.`
  }
  return {
    rows: conditions.map(({ name, value, unit, risk: level }) => ({
      label: name,
      value: value === null ? 'Unavailable' : `${value} ${unit}`,
      status: level ? riskLabel(level) : undefined,
    })),
    note: `${reason}${loadRule}${incomplete && risk.overall ? ' Coverage is incomplete.' : ''}`,
  }
}

export const explainRiskMiles = (
  route: RouteAssessment,
  risk: 'severe' | 'high' | 'no_travel',
  loadLb: number,
): TooltipDetails => {
  const total = route.summary.miles_by_risk[risk]
  const label = riskLabel(risk)
  const title = `${miles(total)} rated ${label}`
  if (!total)
    return {
      title,
      subtitle: 'Forecast at estimated arrival',
      sections: [
        {
          note: `No assessed miles fell in the ${label} category. Risk categories are counted separately.`,
        },
      ],
    }
  const matching = route.checkpoints.filter(
    ({ arrival_weather }) => arrival_weather.risk.overall === risk,
  )
  const first = matching[0]
  return {
    title,
    subtitle: `Estimated coverage from ${matching.length} ${matching.length === 1 ? 'checkpoint' : 'checkpoints'}`,
    sections: first
      ? [
          {
            title: `Example at ${miles(first.checkpoint.distance_miles)}`,
            ...explainWeather(first.arrival_weather, loadLb),
          },
        ]
      : [],
  }
}

export const explainAverage = (route: RouteAssessment): TooltipDetails => {
  const { average_risk, miles_by_risk } = route.summary
  if (average_risk === null)
    return {
      title: 'Average risk unavailable',
      sections: [{ note: 'Some arrival forecasts are incomplete.' }],
    }
  return {
    title: `Average risk · ${average_risk.toFixed(1)} out of 4`,
    subtitle: 'Weighted by route distance',
    sections:
      average_risk === 0
        ? [
            {
              note: 'All assessed miles were rated Low at estimated arrival. Low contributes 0 points.',
            },
          ]
        : [
            {
              title: 'Score breakdown',
              rows: riskScale.flatMap((risk, score) =>
                miles_by_risk[risk] > 0
                  ? [
                      {
                        label: riskLabel(risk),
                        value: `${miles(miles_by_risk[risk])} × ${score}`,
                      },
                    ]
                  : [],
              ),
              note: `Add the contributions and divide by ${miles(route.route.distance_miles)}, using unrounded distances. A short hazardous stretch can still trigger No Travel.`,
            },
          ],
  }
}
