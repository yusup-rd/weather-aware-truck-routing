import type { Risk } from '../types/assessment'

export const riskLabels: Record<Risk, string> = {
  low: 'Low',
  moderate: 'Moderate',
  high: 'High',
  severe: 'Severe',
  no_travel: 'No travel',
}

export const riskLabel = (risk: Risk | null): string =>
  risk ? riskLabels[risk] : 'Unknown'

export const miles = (value: number): string =>
  `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value)} mi`

export const duration = (seconds: number): string => {
  const minutes = Math.round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return hours ? `${hours}h ${remainder}m` : `${minutes}m`
}

export const dateTime = (value: string): string => {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Unavailable'
    : new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short',
      }).format(date)
}

export const localDateInput = (date: Date): string => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}
