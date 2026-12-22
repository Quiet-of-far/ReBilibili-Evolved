<template>
  <div
    class="be-floating-chat-trigger"
    title="浮窗私信"
    :class="{ open: state.open }"
    @click="toggle"
  >
    <VIcon icon="mdi-chat-outline" :size="26" />
    <span v-if="state.unread > 0" class="trigger-unread-dot"></span>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import { VIcon } from '@/ui'
import { floatingChatState } from './state'

export default defineComponent({
  name: 'ChatTrigger',
  components: {
    VIcon,
  },
  computed: {
    state() {
      return floatingChatState
    },
  },
  methods: {
    toggle() {
      floatingChatState.open = !floatingChatState.open
    },
  },
})
</script>
