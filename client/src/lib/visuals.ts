import type { Risk } from '../types/assessment'

export const routeColors = ['#42318a', '#00636e', '#343947']

export const riskColors: Record<Risk, string> = {
  low: '#586b26',
  moderate: '#9b7a24',
  high: '#b87923',
  severe: '#bd573e',
  no_travel: '#982e42',
}
