export interface TooltipSection {
  title?: string
  time?: string
  rows?: { label: string; value: string; status?: string }[]
  note?: string
}

export interface TooltipDetails {
  title: string
  subtitle?: string
  sections?: TooltipSection[]
}
