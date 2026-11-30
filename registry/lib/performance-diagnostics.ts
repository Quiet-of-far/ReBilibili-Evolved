export const performanceSampleEvent = 'be:performance-sample'
export const diagnosticsAttribute = 'data-be-performance-diagnostics'
export const diagnosticsUntilKey = 'be.performanceDiagnostics.until'

export interface PerformanceSample {
  metric: string
  duration: number
  startedAt: number
  items?: number
}

export const beginPerformanceSample = () =>
  document.documentElement.hasAttribute(diagnosticsAttribute) ? performance.now() : undefined

export const finishPerformanceSample = (
  metric: string,
  start: number | undefined,
  items?: number,
) => {
  if (start === undefined) {
    return
  }
  const detail: PerformanceSample = {
    metric,
    duration: performance.now() - start,
    startedAt: performance.timeOrigin + start,
    items,
  }
  window.dispatchEvent(new CustomEvent(performanceSampleEvent, { detail }))
}
