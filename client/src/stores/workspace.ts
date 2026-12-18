import { create } from 'zustand'

interface WorkspaceState {
  selectedRouteId: string | null
  selectedCheckpoint: number
  forecastHour: number
  selectRoute: (id: string) => void
  selectCheckpoint: (index: number) => void
  setForecastHour: (hour: number) => void
  reset: () => void
}

export const useWorkspace = create<WorkspaceState>((set) => ({
  selectedRouteId: null,
  selectedCheckpoint: 0,
  forecastHour: 0,
  selectRoute: (selectedRouteId) =>
    set({ selectedRouteId, selectedCheckpoint: 0 }),
  selectCheckpoint: (selectedCheckpoint) => set({ selectedCheckpoint }),
  setForecastHour: (forecastHour) => set({ forecastHour }),
  reset: () =>
    set({ selectedRouteId: null, selectedCheckpoint: 0, forecastHour: 0 }),
}))
