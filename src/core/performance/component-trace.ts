import type { ComponentMetadata } from '@/components/component'

export const componentLoadTime = new Map<ComponentMetadata, number>()
export const componentResolveTime = new Map<ComponentMetadata, number>()
export const componentLoadTrace = async (context: Parameters<ComponentMetadata['entry']>[0]) => {
  const { metadata } = context
  const start = performance.now()
  const entry = metadata.entry(context)
  const end = performance.now()
  const result = entry instanceof Promise ? await entry : entry
  componentLoadTime.set(metadata, end - start)
  componentResolveTime.set(metadata, performance.now() - start)
  return result
}
