<template>
  <div v-if="onMainSite">
    <p v-if="!enabled">请先开启「本地性能诊断」。</p>
    <p v-else-if="active">采集中，将于 {{ endsAt }} 自动停止。</p>
    <p v-else>采集已停止。</p>
    <VButton v-if="enabled && active" @click="stop">停止</VButton>
    <VButton v-else-if="enabled" @click="start">开始三天采集</VButton>
    <VButton v-if="hasSession" @click="exportReport">导出 JSON</VButton>
  </div>
  <p v-else>请在 B 站主站打开诊断选项。</p>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { DownloadPackage } from '@/core/download'
import {
  addComponentListener,
  getComponentSettings,
  removeComponentListener,
} from '@/core/settings'
import { VButton } from '@/ui'
import { diagnosticsUntilKey } from '../../../performance-diagnostics'
import { createReport, getDeadline, startSession, stopSession } from './collector'

const componentName = 'localPerformanceDiagnostics'
const onMainSite = location.hostname === 'www.bilibili.com'
const enabled = ref(getComponentSettings(componentName).enabled)
const deadline = ref(0)
const hasSession = computed(() => deadline.value !== 0)
const active = computed(() => deadline.value > 0)
const endsAt = computed(() => new Date(deadline.value).toLocaleString())
let expiry: number | undefined

const updateDeadline = () => {
  if (!onMainSite) {
    return
  }
  window.clearTimeout(expiry)
  const until = getDeadline()
  const remaining = until - Date.now()
  deadline.value = remaining > 0 ? until : -Math.abs(until)
  if (remaining > 0) {
    expiry = window.setTimeout(updateDeadline, remaining)
  }
}
const updateEnabled = (value: boolean) => {
  enabled.value = value
}
const onStorage = (event: StorageEvent) => {
  if (event.key === diagnosticsUntilKey) {
    updateDeadline()
  }
}
const start = () => {
  startSession()
  updateDeadline()
}
const stop = () => {
  stopSession()
  updateDeadline()
}
const exportReport = () =>
  DownloadPackage.single(
    'bilibili-evolved-performance.json',
    JSON.stringify(createReport(), null, 2),
  )

updateDeadline()
addComponentListener(componentName, updateEnabled)
window.addEventListener('storage', onStorage)
onBeforeUnmount(() => {
  window.clearTimeout(expiry)
  removeComponentListener(componentName, updateEnabled)
  window.removeEventListener('storage', onStorage)
})
</script>
