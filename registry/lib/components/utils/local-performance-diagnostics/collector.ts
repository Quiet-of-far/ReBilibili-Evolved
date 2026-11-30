import {
  diagnosticsAttribute,
  diagnosticsUntilKey,
  performanceSampleEvent,
  type PerformanceSample,
} from '../../../performance-diagnostics'

const batchPrefix = 'be.performanceDiagnostics.batch.'
const sessionDuration = 3 * 24 * 60 * 60 * 1000
const maxBatches = 24
const maxSamplesPerMetric = 32
const documentId = `${Date.now()}-${Math.random().toString(36).slice(2)}`
const knownMetric =
  /^(?:navbar\.(?:messages|feeds|watchlater|favorites)\.(?:hover_wait|popup_ready\.(?:first|reopen)|request|list_update)|video\.(?:startup|resize_settled)|page\.(?:long_frame|long_task))$/

type SampleGroups = Record<string, PerformanceSample[]>
let stop: (() => void) | undefined
let flushPending: (() => void) | undefined

const batchKeys = () =>
  Object.keys(localStorage)
    .filter(key => key.startsWith(batchPrefix))
    .sort()

export const getDeadline = () => Number(localStorage.getItem(diagnosticsUntilKey))

export const stopCollector = () => {
  stop?.()
  stop = undefined
}

export const startCollector = () => {
  const until = getDeadline()
  if (stop || until <= Date.now()) {
    return
  }
  const prefix = `${batchPrefix}${until}.`
  const key = `${prefix}${documentId}`
  const controller = new AbortController()
  const { signal } = controller
  const samples: SampleGroups = {}
  let dirty = false
  let timer: number | undefined
  const flush = () => {
    window.clearTimeout(timer)
    timer = undefined
    if (!dirty || getDeadline() !== until) {
      return
    }
    const keys = batchKeys().filter(batch => batch.startsWith(prefix))
    if (!keys.includes(key)) {
      keys.push(key)
      keys.sort()
    }
    const expired = keys.slice(0, Math.max(0, keys.length - maxBatches))
    expired.forEach(batch => localStorage.removeItem(batch))
    if (!expired.includes(key)) {
      localStorage.setItem(key, JSON.stringify(samples))
    }
    dirty = false
  }
  flushPending = flush
  const record = ({ metric, duration, startedAt, items }: PerformanceSample) => {
    if (
      typeof metric !== 'string' ||
      !knownMetric.test(metric) ||
      !Number.isFinite(duration) ||
      duration < 0 ||
      !Number.isFinite(startedAt) ||
      document.hidden ||
      Date.now() >= until
    ) {
      return
    }
    samples[metric] ??= []
    const group = samples[metric]
    group.push({
      metric,
      duration: Math.round(duration * 10) / 10,
      startedAt: Math.round(startedAt),
      ...(Number.isSafeInteger(items) && items >= 0 ? { items } : {}),
    })
    if (group.length > maxSamplesPerMetric) {
      group.shift()
    }
    dirty = true
    timer ??= window.setTimeout(flush, 15_000)
  }

  document.documentElement.setAttribute(diagnosticsAttribute, '')
  window.addEventListener(
    performanceSampleEvent,
    (event: CustomEvent<PerformanceSample>) => {
      if (event.detail) {
        record(event.detail)
      }
    },
    { signal },
  )
  window.addEventListener('pagehide', flush, { signal })
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        flush()
      }
    },
    { signal },
  )

  const supported = window.PerformanceObserver?.supportedEntryTypes ?? []
  const type = supported.includes('long-animation-frame') ? 'long-animation-frame' : 'longtask'
  const metric = type === 'long-animation-frame' ? 'page.long_frame' : 'page.long_task'
  let observer: PerformanceObserver | undefined
  if (supported.includes(type)) {
    observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        record({
          metric,
          duration: entry.duration,
          startedAt: performance.timeOrigin + entry.startTime,
        })
      }
    })
    observer.observe({ type, buffered: true })
  }

  const expiry = window.setTimeout(stopCollector, until - Date.now())
  stop = () => {
    flush()
    window.clearTimeout(expiry)
    controller.abort()
    observer?.disconnect()
    document.documentElement.removeAttribute(diagnosticsAttribute)
    flushPending = undefined
  }
}

export const startSession = () => {
  stopCollector()
  batchKeys().forEach(key => localStorage.removeItem(key))
  localStorage.setItem(diagnosticsUntilKey, String(Date.now() + sessionDuration))
  startCollector()
}

export const stopSession = () => {
  stopCollector()
  const until = getDeadline()
  if (until > Date.now()) {
    localStorage.setItem(diagnosticsUntilKey, String(-until))
  }
}

export const createReport = () => {
  flushPending?.()
  const prefix = `${batchPrefix}${Math.abs(getDeadline())}.`
  const all: SampleGroups = {}
  const operationsWithLongFrames: Record<string, number> = {}
  for (const key of batchKeys().filter(batch => batch.startsWith(prefix))) {
    const batch: SampleGroups = JSON.parse(localStorage.getItem(key) ?? '{}')
    const longFrames = batch['page.long_frame'] ?? batch['page.long_task'] ?? []
    for (const [metric, samples] of Object.entries(batch)) {
      ;(all[metric] ??= []).push(...samples)
      if (!metric.startsWith('page.')) {
        const overlaps = samples.filter(sample =>
          longFrames.some(
            frame =>
              frame.startedAt < sample.startedAt + sample.duration &&
              sample.startedAt < frame.startedAt + frame.duration,
          ),
        ).length
        operationsWithLongFrames[metric] = (operationsWithLongFrames[metric] ?? 0) + overlaps
      }
    }
  }
  return {
    version: 1,
    metrics: Object.fromEntries(
      Object.entries(all).map(([metric, samples]) => {
        const sorted = samples.sort((first, second) => first.duration - second.duration)
        const percentile = (fraction: number) =>
          sorted[Math.ceil(fraction * sorted.length) - 1]?.duration
        return [
          metric,
          {
            count: sorted.length,
            medianMs: percentile(0.5),
            p95Ms: percentile(0.95),
            overlappingLongFramesOrTasks: operationsWithLongFrames[metric],
            slowest: sorted.slice(-10).reverse(),
          },
        ]
      }),
    ),
  }
}
