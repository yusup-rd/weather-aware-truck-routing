import { create } from 'zustand'

interface WorkspaceState {
  selectedRouteId: string | null
  selectionAssessment: string | null
  selectedCheckpoint: number
  forecastHour: number
  selectRoute: (id: string, assessment: string) => void
  selectCheckpoint: (index: number, id: string, assessment: string) => void
  setForecastHour: (hour: number) => void
  reset: () => void
}

export const useWorkspace = create<WorkspaceState>((set) => ({
  selectedRouteId: null,
  selectionAssessment: null,
  selectedCheckpoint: 0,
  forecastHour: 0,
  selectRoute: (selectedRouteId, selectionAssessment) =>
    set({ selectedRouteId, selectionAssessment, selectedCheckpoint: 0 }),
  selectCheckpoint: (
    selectedCheckpoint,
    selectedRouteId,
    selectionAssessment,
  ) => set({ selectedCheckpoint, selectedRouteId, selectionAssessment }),
  setForecastHour: (forecastHour) => set({ forecastHour }),
  reset: () =>
    set({
      selectedRouteId: null,
      selectionAssessment: null,
      selectedCheckpoint: 0,
      forecastHour: 0,
    }),
}))
