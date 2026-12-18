import type { Risk } from '../types/assessment'

export const routeColors = ['#435c74', '#bd573e', '#397d80']

export const riskColors: Record<Risk, string> = {
  low: '#397d80',
  moderate: '#567d9e',
  high: '#b87923',
  severe: '#bd573e',
  no_travel: '#982e42',
}
