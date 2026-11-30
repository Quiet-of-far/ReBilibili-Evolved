<template>
  <div>当前页面宽高比 {{ aspectRatio.toFixed(3) }}</div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { getAspectRatio } from './viewport'

const aspectRatio = ref(getAspectRatio())
const updateAspectRatio = () => {
  aspectRatio.value = getAspectRatio()
}

onMounted(() => {
  window.addEventListener('resize', updateAspectRatio)
  updateAspectRatio()
})
onBeforeUnmount(() => window.removeEventListener('resize', updateAspectRatio))
</script>
