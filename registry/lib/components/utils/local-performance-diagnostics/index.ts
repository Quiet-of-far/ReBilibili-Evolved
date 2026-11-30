import { defineComponentMetadata } from '@/components/define'
import { isIframe } from '@/core/utils'
import { diagnosticsUntilKey } from '../../../performance-diagnostics'
import { startCollector, stopCollector } from './collector'

let controller: AbortController | undefined

const start = () => {
  if (isIframe() || controller) {
    return
  }
  controller = new AbortController()
  window.addEventListener(
    'storage',
    event => {
      if (event.key === diagnosticsUntilKey) {
        stopCollector()
        startCollector()
      }
    },
    { signal: controller.signal },
  )
  startCollector()
}

export const component = defineComponentMetadata({
  name: 'localPerformanceDiagnostics',
  displayName: '本地性能诊断',
  enabledByDefault: false,
  urlInclude: ['//www.bilibili.com/'],
  entry: start,
  reload: start,
  unload: () => {
    controller?.abort()
    controller = undefined
    stopCollector()
  },
  extraOptions: () => import('./DiagnosticsOptions.vue').then(module => module.default),
  tags: [componentsTags.utils],
  author: {
    name: 'Quiet-of-far',
    link: 'https://github.com/Quiet-of-far',
  },
})
